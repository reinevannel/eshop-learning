import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useState } from "react";

import { FicheCoffret } from "@/components/fiche-coffret";
import { JaugeFournee } from "@/components/jauge-fournee";
import { Shell } from "@/components/shell";
import { formatDate, formatDateTime } from "@/lib/boutique/format";
import { getCoffret, reserveCoffret } from "@/lib/coffrets/api";
import { sizeById } from "@/lib/coffrets/rules";

type ReceiptSearch = { reprise?: "1" };

const LAST_KEY = "double-univers-dernier-coffret";

export const Route = createFileRoute("/coffrets/$code")({
  validateSearch: (search): ReceiptSearch => {
    const raw = search as { reprise?: unknown };
    return raw.reprise === "1" ? { reprise: "1" } : {};
  },
  loader: async ({ params }) => {
    const result = await getCoffret({ data: { code: params.code } });
    if (!result) throw notFound();
    return result;
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `${loaderData.order.code} — Double Univers` : "Coffret — Double Univers" }],
  }),
  notFoundComponent: () => (
    <Shell>
      <div className="mx-auto max-w-3xl px-4 py-16">
        <h1 className="font-display text-4xl">Aucun coffret sous ce numéro.</h1>
        <Link to="/coffrets" className="btn btn-moss mt-6">Retour au configurateur</Link>
      </div>
    </Shell>
  ),
  component: CoffretReceipt,
});

function CoffretReceipt() {
  const { order, slot } = Route.useLoaderData();
  const search = Route.useSearch();
  const [message, setMessage] = useState<string | null>(
    search.reprise === "1" ? "Cette demande avait déjà été enregistrée. Aucune place supplémentaire n'a été prise." : null,
  );
  const [pending, setPending] = useState(false);
  const size = sizeById(order.sizeId);

  async function replay() {
    const raw = sessionStorage.getItem(LAST_KEY);
    if (!raw) {
      setMessage("Cette page ne retrouve pas la clé d'origine.");
      return;
    }
    const stored = JSON.parse(raw) as {
      key?: string;
      idempotencyKey?: string;
      code?: string;
      slotId?: string;
      sizeId?: "gouter" | "decouverte" | "duo";
      mode?: "unique" | "mensuelle" | "bimensuelle";
      excludeNuts?: boolean;
      blockHoney?: boolean;
      dogLabel?: string;
      lines?: { productId: string; qty: number }[];
    };
    const key = stored.idempotencyKey ?? stored.key;
    if (!key || !stored.lines || stored.code !== order.code || !stored.slotId || !stored.sizeId || !stored.mode) {
      setMessage("La clé gardée ne correspond pas à ce coffret.");
      return;
    }
    setPending(true);
    try {
      const result = await reserveCoffret({
        data: {
          idempotencyKey: key,
          slotId: stored.slotId,
          sizeId: stored.sizeId,
          mode: stored.mode,
          excludeNuts: stored.excludeNuts ?? false,
          blockHoney: stored.blockHoney ?? false,
          dogLabel: stored.dogLabel ?? "",
          lines: stored.lines,
        },
      });
      if (!result.ok) setMessage(result.message);
      else if (result.data.replayed) setMessage(`Même clé, même numéro ${result.data.code}. La jauge n'a pas bougé.`);
      else setMessage("Une nouvelle réservation a été créée, ce qui ne devrait pas arriver avec la même clé.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Rejeu impossible.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Shell>
      <div className="mx-auto grid max-w-6xl items-start gap-8 px-4 py-8 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <p className="text-sm tracking-widest text-moss uppercase">Réservé</p>
          <h1 className="mt-2 font-display text-5xl">Merci.</h1>
          <p className="mt-3 max-w-xl text-lg text-muted">
            {size.name} noté sur la {slot.label.toLowerCase()}, semaine du {formatDate(slot.weekStart)}.
            {order.subscriptionCode ? ` Abonnement ${order.subscriptionCode}.` : " Commande unique."}
          </p>
          <p className="mt-2 font-display text-4xl tabular-nums">{order.code}</p>
          <p className="text-sm text-muted">{formatDateTime(order.createdAt)}</p>
          {order.dogLabel ? <p className="mt-3">Préparé avec la fiche de {order.dogLabel}.</p> : null}
          {order.excludeNuts ? <p className="mt-1">Sans fruits à coque.</p> : null}
          {order.status === "pause" ? <p className="mt-2 text-copper">Cet envoi est en pause : il ne prend plus de place.</p> : null}
          {message ? <p className="mt-4 bg-parchment p-4" role="status">{message}</p> : null}

          <h2 className="mt-8 font-display text-3xl">Dans le coffret</h2>
          <ul className="mt-3 divide-y divide-sage/40">
            {order.lines.map((line) => (
              <li key={line.productId} className="flex justify-between gap-3 py-3">
                <span>
                  {line.name}
                  <span className="block text-sm text-muted tabular-nums">{line.qty} × {line.weightG} g</span>
                </span>
                <span className="tabular-nums">{line.places * line.qty} place{(line.places * line.qty) > 1 ? "s" : ""}</span>
              </li>
            ))}
          </ul>

          <div className="mt-8 flex flex-wrap gap-3">
            <button type="button" className="btn btn-ghost" disabled={pending} onClick={() => void replay()}>
              {pending ? "Rejeu…" : "Renvoyer la même clé"}
            </button>
            <Link to="/cuisine" className="btn btn-moss">Voir la cuisine</Link>
            <Link to="/coffrets" className="btn btn-ghost">Composer un autre</Link>
          </div>
        </div>
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <FicheCoffret
            sizeId={order.sizeId}
            lines={order.lines}
            weightG={order.weightG}
            jarCount={order.jarCount}
            totalCents={order.totalCents}
            dogLabel={order.dogLabel}
            excludeNuts={order.excludeNuts}
          />
          <div className="mt-4 border border-sage/50 p-4">
            <JaugeFournee used={slot.used} capacity={slot.capacity} title={slot.label} />
            <p className="mt-3 text-sm text-muted">
              {slot.closed
                ? "La date limite de cette fournée est passée."
                : `Encore modifiable jusqu'au ${formatDateTime(slot.prepDeadline)}.`}
            </p>
          </div>
        </aside>
      </div>
    </Shell>
  );
}
