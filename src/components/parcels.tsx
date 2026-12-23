import { Dog, Leaf, Package, Snowflake } from "lucide-react";

import { formatGrams } from "@/lib/boutique/format";
import type { Parcel } from "@/lib/boutique/types";

export function ParcelList({ parcels }: { parcels: Parcel[] }) {
  if (parcels.length === 0) {
    return <p className="text-muted">Le panier ne demande encore aucun colis.</p>;
  }
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {parcels.map((parcel) => (
        <article
          key={parcel.key}
          className={parcel.universe === "humain" ? "border-l-4 border-moss bg-parchment p-4" : "border-l-4 border-copper bg-parchment p-4"}
        >
          <h3 className="flex items-center gap-2 font-display text-2xl">
            {parcel.climate === "frais" ? <Snowflake className="size-5" aria-hidden /> : <Package className="size-5" aria-hidden />}
            {parcel.universe === "chien" ? <Dog className="size-5" aria-hidden /> : <Leaf className="size-5" aria-hidden />}
            {parcel.title}
          </h3>
          <p className="mt-1 tabular-nums text-sm text-muted">{formatGrams(parcel.weightG)} nets</p>
          <ul className="mt-3 space-y-1">
            {parcel.lines.map((line) => (
              <li key={line.name} className="flex justify-between gap-3 tabular-nums">
                <span>{line.name}</span>
                <span>× {line.qty}</span>
              </li>
            ))}
          </ul>
          <ul className="mt-3 space-y-1 text-sm text-muted">
            {parcel.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </article>
      ))}
    </div>
  );
}
