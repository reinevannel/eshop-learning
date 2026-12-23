import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useState } from "react";

import { ParcelList } from "@/components/parcels";
import { Shell } from "@/components/shell";
import { getOrder, placeOrder } from "@/lib/boutique/api";
import { formatDateTime, formatEuro } from "@/lib/boutique/format";

type ReceiptSearch = { reprise?: "1" };

export const Route = createFileRoute("/commande/$code")({
  validateSearch: (search): ReceiptSearch => {
    const raw = search as { reprise?: unknown };
    return raw.reprise === "1" ? { reprise: "1" } : {};
  },
  loader: async ({ params }) => {
    const order = await getOrder({ data: { slug: params.code } });
    if (!order) throw notFound();
    return order;
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `${loaderData.code} — Double Univers` : "Commande — Double Univers" }],
  }),
  notFoundComponent: () => (
    <Shell>
      <div className="mx-auto max-w-3xl px-4 py-16">
        <h1 className="font-display text-4xl">Aucune commande sous ce numéro.</h1>
        <Link to="/boutique" className="btn btn-moss mt-6">Retour à la boutique</Link>
      </div>
    </Shell>
  ),
  component: ReceiptPage,
});

const LAST_KEY = "double-univers-derniere-commande";

function ReceiptPage() {
  const order = Route.useLoaderData();
  const search = Route.useSearch();
  const [message, setMessage] = useState<string | null>(
    search.reprise === "1" ? "Cette demande avait déjà été enregistrée. Aucun lot supplémentaire n'a été pris." : null,
  );
  const [pending, setPending] = useState(false);

  async function replay() {
    const raw = sessionStorage.getItem(LAST_KEY);
    if (!raw) {
      setMessage("Cette page ne retrouve pas la clé d'origine. Ouvre-la depuis le navigateur qui a commandé.");
      return;
    }
    const stored = JSON.parse(raw) as { key?: string; lines?: { productId: string; qty: number }[]; code?: string };
    if (!stored.key || !stored.lines || stored.code !== order.code) {
      setMessage("La clé gardée ne correspond pas à ce numéro.");
      return;
    }
    setPending(true);
    try {
      const result = await placeOrder({ data: { idempotencyKey: stored.key, lines: stored.lines } });
      if (!result.ok) setMessage(result.message);
      else if (result.data.replayed) setMessage(`Même clé, même numéro ${result.data.code}. Les lots n'ont pas été repris.`);
      else setMessage("Une nouvelle commande a été créée, ce qui ne devrait pas arriver avec la même clé.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Rejeu impossible.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Shell>
      <div className="mx-auto max-w-3xl px-4 py-8">
        <p className="text-sm tracking-widest text-moss uppercase">Registre des sorties</p>
        <h1 className="mt-2 font-display text-5xl tabular-nums">{order.code}</h1>
        <p className="mt-2 text-muted">{formatDateTime(order.createdAt)}</p>
        {message ? <p className="mt-4 bg-parchment p-4" role="status">{message}</p> : null}

        <h2 className="mt-8 font-display text-3xl">Pièces et lots</h2>
        <ul className="mt-3 divide-y divide-sage/40">
          {order.lines.map((line) => (
            <li key={`${line.lotCode}-${line.productId}-${line.qty}`} className="flex flex-wrap justify-between gap-2 py-3">
              <span>
                {line.name}
                <span className="block text-sm text-muted tabular-nums">Lot {line.lotCode}</span>
              </span>
              <span className="tabular-nums">× {line.qty} · {formatEuro(line.unitCents * line.qty)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-right font-display text-4xl tabular-nums">{formatEuro(order.totalCents)}</p>

        <h2 className="mt-8 font-display text-3xl">Colis figés à la commande</h2>
        <div className="mt-4">
          <ParcelList parcels={order.parcels} />
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <button type="button" className="btn btn-ghost" disabled={pending} onClick={() => void replay()}>
            {pending ? "Rejeu…" : "Renvoyer la même clé"}
          </button>
          <Link to="/atelier" className="btn btn-moss">Voir le stock bouger</Link>
          <Link to="/boutique" className="btn btn-ghost">Continuer</Link>
        </div>
      </div>
    </Shell>
  );
}
