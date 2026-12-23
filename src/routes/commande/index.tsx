import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { ParcelList } from "@/components/parcels";
import { Shell } from "@/components/shell";
import { listCatalog, placeOrder } from "@/lib/boutique/api";
import { useCart } from "@/lib/boutique/cart";
import { formatEuro } from "@/lib/boutique/format";
import { planParcels } from "@/lib/boutique/packaging";

export const Route = createFileRoute("/commande/")({
  loader: () => listCatalog(),
  head: () => ({ meta: [{ title: "Commande — Double Univers" }] }),
  component: CheckoutPage,
});

const LAST_KEY = "double-univers-derniere-commande";

function CheckoutPage() {
  const { products } = Route.useLoaderData();
  const lines = useCart((state) => state.lines);
  const ready = useCart((state) => state.ready);
  const clear = useCart((state) => state.clear);
  const navigate = useNavigate();
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signature = lines.map((line) => `${line.productId}:${line.qty}`).sort().join("|");

  useEffect(() => {
    if (!ready) return;
    const storedSig = sessionStorage.getItem("du-idem-sig");
    let key = sessionStorage.getItem("du-idem");
    if (!key || storedSig !== signature) {
      key = crypto.randomUUID();
      sessionStorage.setItem("du-idem", key);
      sessionStorage.setItem("du-idem-sig", signature);
    }
    setIdempotencyKey(key);
  }, [ready, signature]);

  const byId = new Map(products.map((product) => [product.id, product]));
  const known = lines.flatMap((line) => {
    const product = byId.get(line.productId);
    return product ? [{ line, product }] : [];
  });
  const missing = lines.some((line) => !byId.has(line.productId));
  const over = known.some((entry) => entry.line.qty > entry.product.qtyLeft);
  const total = known.reduce((sum, entry) => sum + entry.product.priceCents * entry.line.qty, 0);
  const parcels = planParcels(
    known.map((entry) => ({
      name: entry.product.name,
      qty: entry.line.qty,
      universe: entry.product.universe,
      pack: entry.product.pack,
      weightG: entry.product.weightG,
    })),
  );

  async function submit() {
    if (!idempotencyKey || pending) return;
    setPending(true);
    setError(null);
    const payload = lines.map((line) => ({ productId: line.productId, qty: line.qty }));
    try {
      const result = await placeOrder({ data: { idempotencyKey, lines: payload } });
      if (!result.ok) {
        setError(result.message);
        setPending(false);
        return;
      }
      sessionStorage.setItem(
        LAST_KEY,
        JSON.stringify({ key: idempotencyKey, lines: payload, code: result.data.code }),
      );
      sessionStorage.removeItem("du-idem");
      sessionStorage.removeItem("du-idem-sig");
      clear();
      await navigate({
        to: "/commande/$code",
        params: { code: result.data.code },
        search: { reprise: result.data.replayed ? "1" : undefined },
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "La commande n'a pas abouti.");
      setPending(false);
    }
  }

  return (
    <Shell>
      <div className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="font-display text-5xl">Enregistrer la commande</h1>
        <p className="mt-3 text-muted">
          Aucune adresse n'est demandée. Le paiement n'est pas branché : ce bouton réserve les lots comme le ferait un webhook, avec une clé qui empêche le double débit.
        </p>

        {ready && lines.length === 0 ? (
          <div className="mt-8 bg-parchment p-6">
            <p>Rien à enregistrer.</p>
            <Link to="/panier" className="btn btn-ghost mt-4">Retour au panier</Link>
          </div>
        ) : null}

        {ready && lines.length > 0 ? (
          <>
            <ul className="mt-6 divide-y divide-sage/40">
              {known.map(({ line, product }) => (
                <li key={product.id} className="flex justify-between gap-3 py-3 tabular-nums">
                  <span>{product.name} × {line.qty}</span>
                  <span>{formatEuro(product.priceCents * line.qty)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-right font-display text-4xl tabular-nums">{formatEuro(total)}</p>
            <h2 className="mt-8 font-display text-3xl">Colis prévus</h2>
            <div className="mt-4">
              <ParcelList parcels={parcels} />
            </div>
            {error ? <p className="mt-4 text-berry" role="alert">{error}</p> : null}
            <button
              type="button"
              className="btn btn-moss mt-6"
              disabled={pending || !idempotencyKey || missing || over}
              onClick={() => void submit()}
            >
              {pending ? "Réservation des lots…" : "Réserver les lots"}
            </button>
            {over ? <p className="mt-2 text-sm text-berry">Une quantité dépasse la fournée. Ajuste le panier.</p> : null}
            <p className="mt-4 text-sm text-muted">
              La clé de cette tentative reste la même si tu réessaies sans changer le panier. Le détail est dans <Link to="/apprendre" className="underline decoration-sage underline-offset-4">Lire le code</Link>.
            </p>
          </>
        ) : null}
      </div>
    </Shell>
  );
}
