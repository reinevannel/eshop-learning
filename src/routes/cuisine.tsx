import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";

import { JaugeFournee } from "@/components/jauge-fournee";
import { Shell } from "@/components/shell";
import { formatDate, formatDateTime, formatEuro, formatGrams } from "@/lib/boutique/format";
import { getCoffretDesk, getProduction } from "@/lib/coffrets/api";
import { sizeById } from "@/lib/coffrets/rules";
import type { ProductionSheet } from "@/lib/coffrets/types";
import { cn } from "@/lib/cn";

export const Route = createFileRoute("/cuisine")({
  loader: async () => {
    const desk = await getCoffretDesk();
    const sheets: Record<string, ProductionSheet> = {};
    for (const slot of desk.slots) {
      sheets[slot.id] = await getProduction({ data: { slotId: slot.id } });
    }
    return { desk, sheets };
  },
  head: () => ({ meta: [{ title: "Cuisine — Double Univers" }] }),
  component: CuisinePage,
});

function CuisinePage() {
  const { desk, sheets } = Route.useLoaderData();
  const firstOpen = desk.slots.find((slot) => !slot.closed)?.id ?? desk.slots[0]?.id ?? "";
  const [slotId, setSlotId] = useState(firstOpen);
  const slot = desk.slots.find((item) => item.id === slotId) ?? desk.slots[0];
  const sheet = slot ? sheets[slot.id] : undefined;
  const orders = desk.orders.filter((order) => order.slotId === slot?.id);

  return (
    <Shell>
      <div className="mx-auto max-w-6xl px-4 py-8">
        <p className="text-sm tracking-widest text-copper uppercase">Production</p>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h1 className="mt-2 font-display text-5xl">Cuisine</h1>
          <button type="button" className="btn btn-ghost no-print" onClick={() => window.print()}>
            Imprimer la fiche
          </button>
        </div>
        <p className="mt-3 max-w-2xl text-muted">
          Une liste de production par fournée : pâte à pétrir, bocaux à stériliser, sachets à étiqueter.
          Deux réservations en même temps ne peuvent pas dépasser la jauge — la fournée est verrouillée le temps d'écrire.
        </p>

        <div className="no-print mt-6 flex flex-wrap gap-2">
          {desk.slots.map((item) => (
            <button
              key={item.id}
              type="button"
              className="chip"
              aria-pressed={item.id === slot?.id}
              onClick={() => setSlotId(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        {slot && sheet ? (
          <div className="print-sheet mt-6">
            <div className="grid items-start gap-6 lg:grid-cols-3">
              <div className="border border-sage/50 p-4 lg:col-span-2">
                <p className="text-sm text-muted">Semaine du {formatDate(slot.weekStart)}</p>
                <h2 className="font-display text-4xl">{slot.label}</h2>
                <p className="mt-1 text-sm text-muted">
                  {slot.closed ? "Date limite passée." : `Préparations figées le ${formatDateTime(slot.prepDeadline)}.`}
                </p>
                <div className="mt-4">
                  <JaugeFournee used={slot.used} capacity={slot.capacity} title="Occupation" />
                </div>
              </div>
              <div className="grid gap-3">
                <Stat label="Pâte à pétrir" value={formatGrams(sheet.doughG)} hint={`${formatGrams(sheet.doughPlainG)} sans noix · ${formatGrams(sheet.doughNutG)} avec noix`} />
                <Stat label="Bocaux à stériliser" value={String(sheet.jars)} hint="Verre, ligne confitures et compotes" />
                <Stat label="Sachets à étiqueter" value={String(sheet.sachets)} hint={`${sheet.freshPieces} pièce${sheet.freshPieces > 1 ? "s" : ""} au frais en plus`} />
              </div>
            </div>

            <h2 className="mt-10 font-display text-3xl">À fabriquer</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="table-wide w-full text-left">
                <thead className="text-sm text-muted">
                  <tr>
                    <th className="py-2 font-semibold">Pièce</th>
                    <th className="py-2 font-semibold">Univers</th>
                    <th className="py-2 font-semibold">Noix</th>
                    <th className="py-2 text-right font-semibold">Quantité</th>
                  </tr>
                </thead>
                <tbody>
                  {sheet.products.map((product) => (
                    <tr key={product.id} className="border-t border-sage/40">
                      <td className="py-3 pr-3">{product.name}</td>
                      <td className="py-3 pr-3">{product.universe === "chien" ? "Chien" : "Humain"}</td>
                      <td className="py-3 pr-3">{product.containsNuts ? "Avec" : "Sans"}</td>
                      <td className="py-3 text-right tabular-nums">{product.qty}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <h2 className="mt-10 font-display text-3xl">Ingrédients à peser</h2>
            <p className="mt-2 text-sm text-muted">Grammes de cru pour les pièces réservées de cette fournée, avant cuisson.</p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left">
                <thead className="text-sm text-muted">
                  <tr>
                    <th className="py-2 font-semibold">Ingrédient</th>
                    <th className="py-2 text-right font-semibold">Poids</th>
                  </tr>
                </thead>
                <tbody>
                  {sheet.ingredients.map((item) => (
                    <tr key={item.name} className="border-t border-sage/40">
                      <td className="py-3">{item.name}</td>
                      <td className="py-3 text-right tabular-nums">{formatGrams(item.grams)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <h2 className="mt-10 font-display text-3xl">Coffrets de la fournée</h2>
            <div className="mt-4 grid gap-4">
              {orders.map((order) => (
                <article key={order.code} className={cn("border border-sage/50 p-4", order.status === "pause" ? "opacity-70" : "")}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-display text-2xl">
                      <Link to="/coffrets/$code" params={{ code: order.code }} className="underline decoration-sage underline-offset-4">
                        {order.code}
                      </Link>
                    </h3>
                    <p className="text-sm text-muted">
                      {sizeById(order.sizeId).name}
                      {order.status === "pause" ? " · en pause" : ""}
                      {order.subscriptionCode ? ` · ${order.subscriptionCode}` : ""}
                    </p>
                  </div>
                  <ul className="mt-2 text-sm">
                    {order.lines.map((line) => (
                      <li key={line.productId}>
                        {line.name} <span className="tabular-nums text-muted">× {line.qty}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-sm tabular-nums text-muted">
                    {order.units} places · {formatGrams(order.weightG)} · {order.jarCount} bocal{order.jarCount > 1 ? "x" : ""} · {formatEuro(order.totalCents)}
                    {order.dogLabel ? ` · ${order.dogLabel}` : ""}
                    {order.excludeNuts ? " · sans noix" : ""}
                  </p>
                </article>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </Shell>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="bg-parchment p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="font-display text-4xl tabular-nums">{value}</p>
      <p className="mt-1 text-sm text-muted">{hint}</p>
    </div>
  );
}
