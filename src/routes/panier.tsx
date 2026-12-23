import { createFileRoute, Link } from "@tanstack/react-router";
import { Dog, Leaf, Minus, Plus } from "lucide-react";

import { ParcelList } from "@/components/parcels";
import { Shell } from "@/components/shell";
import { listCatalog } from "@/lib/boutique/api";
import { useCart } from "@/lib/boutique/cart";
import { formatEuro } from "@/lib/boutique/format";
import { planParcels } from "@/lib/boutique/packaging";
import type { CatalogProduct, Universe } from "@/lib/boutique/types";

export const Route = createFileRoute("/panier")({
  loader: () => listCatalog(),
  head: () => ({ meta: [{ title: "Panier — Double Univers" }] }),
  component: CartPage,
});

function CartPage() {
  const { products } = Route.useLoaderData();
  const lines = useCart((state) => state.lines);
  const ready = useCart((state) => state.ready);
  const setQty = useCart((state) => state.setQty);
  const remove = useCart((state) => state.remove);
  const byId = new Map(products.map((product) => [product.id, product]));

  const resolved = lines.map((line) => ({ line, product: byId.get(line.productId) ?? null }));
  const known = resolved.filter((entry): entry is { line: typeof entry.line; product: CatalogProduct } => entry.product != null);
  const blocked = known.some((entry) => entry.line.qty > entry.product.qtyLeft) || resolved.some((entry) => !entry.product);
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

  return (
    <Shell>
      <div className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="font-display text-5xl">Panier double</h1>
        <p className="mt-3 max-w-2xl text-muted">
          L'épicerie et les friandises restent visuellement séparées. L'aperçu de colisage ci-dessous est recalculé au moment de la commande, côté serveur.
        </p>

        {!ready ? <p className="mt-8 text-muted">Ouverture du panier…</p> : null}

        {ready && lines.length === 0 ? (
          <div className="mt-8 bg-parchment p-6">
            <p>Le panier est vide.</p>
            <Link to="/boutique" className="btn btn-moss mt-4">Aller au registre</Link>
          </div>
        ) : null}

        {ready && lines.length > 0 ? (
          <>
            <div className="mt-8 grid gap-6 lg:grid-cols-2">
              <UniverseBlock
                universe="humain"
                title="Épicerie & pâtisseries"
                entries={known.filter((entry) => entry.product.universe === "humain")}
                setQty={setQty}
                remove={remove}
              />
              <UniverseBlock
                universe="chien"
                title="Friandises pour chien"
                entries={known.filter((entry) => entry.product.universe === "chien")}
                setQty={setQty}
                remove={remove}
              />
            </div>
            {resolved.some((entry) => !entry.product) ? (
              <p className="mt-4 text-berry">Une ligne ne correspond plus à une fiche. Retire-la pour continuer.</p>
            ) : null}
            <div className="mt-8 flex items-end justify-between gap-4">
              <p className="font-display text-4xl tabular-nums">{formatEuro(total)}</p>
              {blocked ? (
                <span className="text-sm text-berry">Une quantité dépasse la fournée restante.</span>
              ) : (
                <Link to="/commande" className="btn btn-moss">Voir les colis</Link>
              )}
            </div>
            <h2 className="mt-10 font-display text-3xl">Aperçu du colisage</h2>
            <div className="mt-4">
              <ParcelList parcels={parcels} />
            </div>
          </>
        ) : null}
      </div>
    </Shell>
  );
}

function UniverseBlock({
  universe,
  title,
  entries,
  setQty,
  remove,
}: {
  universe: Universe;
  title: string;
  entries: { line: { productId: string; qty: number }; product: CatalogProduct }[];
  setQty: (productId: string, qty: number, max: number) => void;
  remove: (productId: string) => void;
}) {
  const border = universe === "humain" ? "border-moss" : "border-copper";
  return (
    <section className={`border-l-4 ${border} bg-parchment p-4`}>
      <h2 className="flex items-center gap-2 font-display text-3xl">
        {universe === "chien" ? <Dog className="size-5" aria-hidden /> : <Leaf className="size-5" aria-hidden />}
        {title}
      </h2>
      {entries.length === 0 ? <p className="mt-3 text-muted">Rien de ce côté.</p> : null}
      <ul className="mt-4 space-y-4">
        {entries.map(({ line, product }) => {
          const over = line.qty > product.qtyLeft;
          return (
            <li key={product.id} className="flex gap-3">
              <img src={product.image} alt="" className="size-20 object-cover" />
              <div className="min-w-0 flex-1">
                <Link to="/boutique/$slug" params={{ slug: product.id }} className="font-display text-2xl leading-none">
                  {product.name}
                </Link>
                <p className="mt-1 tabular-nums text-sm">{formatEuro(product.priceCents)}</p>
                {over ? <p className="text-sm text-berry">Plus que {product.qtyLeft} en fournée.</p> : null}
                <div className="mt-2 flex items-center gap-2">
                  <button type="button" className="btn btn-ghost min-w-11 px-0" aria-label="Diminuer" onClick={() => setQty(product.id, line.qty - 1, product.qtyLeft)}>
                    <Minus className="size-4" />
                  </button>
                  <span className="tabular-nums">{line.qty}</span>
                  <button type="button" className="btn btn-ghost min-w-11 px-0" aria-label="Augmenter" onClick={() => setQty(product.id, line.qty + 1, Math.max(product.qtyLeft, line.qty))}>
                    <Plus className="size-4" />
                  </button>
                  <button type="button" className="ml-auto text-sm underline" onClick={() => remove(product.id)}>
                    Retirer
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
