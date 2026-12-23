import { formatEuro, formatGrams } from "@/lib/boutique/format";
import { SIZE_PHOTO, sizeById } from "@/lib/coffrets/rules";
import type { BoxSizeId, CoffretLine } from "@/lib/coffrets/types";

export function FicheCoffret({
  sizeId,
  lines,
  weightG,
  jarCount,
  totalCents,
  dogLabel,
  excludeNuts,
  note,
}: {
  sizeId: BoxSizeId;
  lines: CoffretLine[];
  weightG: number;
  jarCount: number;
  totalCents: number;
  dogLabel?: string;
  excludeNuts?: boolean;
  note?: string;
}) {
  const size = sizeById(sizeId);
  const photo = lines[0] ? undefined : SIZE_PHOTO[sizeId];
  const image = lines.find((line) => line.pack === "bocal")?.productId
    ? catalogImage(lines)
    : (lines[0] ? catalogImage(lines) : photo);

  return (
    <article className="bg-parchment p-5">
      <p className="text-xs tracking-widest text-copper uppercase">Fiche de coffret</p>
      <h2 className="mt-1 font-display text-4xl leading-none">{size.name}</h2>
      <div className="rule-double mt-4" />
      <img
        src={image ?? SIZE_PHOTO[sizeId]}
        alt=""
        className="mt-4 aspect-[4/5] w-full object-cover"
      />
      <p className="mt-4 text-sm text-muted">{size.blurb}</p>
      {dogLabel ? <p className="mt-2 text-sm">Pour {dogLabel}</p> : null}
      {excludeNuts ? <p className="mt-1 text-sm">Sans fruits à coque.</p> : null}
      <ul className="mt-4 divide-y divide-sage/40">
        {lines.length === 0 ? (
          <li className="py-3 text-muted">Rien dans le coffret pour l'instant.</li>
        ) : (
          lines.map((line) => (
            <li key={line.productId} className="flex items-baseline justify-between gap-3 py-2">
              <span>
                {line.name}
                <span className="mt-0.5 block text-sm text-muted tabular-nums">
                  {formatGrams(line.weightG)} · {line.qty > 1 ? `× ${line.qty}` : "× 1"}
                </span>
              </span>
              <span className="tabular-nums">{formatEuro(line.unitCents * line.qty)}</span>
            </li>
          ))
        )}
      </ul>
      <div className="rule-double mt-2" />
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <div>
          <dt className="text-muted">Poids</dt>
          <dd className="tabular-nums">{formatGrams(weightG)}</dd>
        </div>
        <div>
          <dt className="text-muted">Bocaux</dt>
          <dd className="tabular-nums">{jarCount}</dd>
        </div>
      </dl>
      {note ? <p className="mt-3 text-sm text-berry">{note}</p> : null}
      <p className="mt-4 text-right font-display text-4xl tabular-nums">{formatEuro(totalCents)}</p>
    </article>
  );
}

function catalogImage(lines: CoffretLine[]): string {
  const first = lines[0];
  if (!first) return SIZE_PHOTO.gouter;
  if (first.universe === "chien") return "/photos/biscuits-chien.jpg";
  if (first.pack === "bocal") return "/photos/bocaux.jpg";
  if (first.categoryId === "herbes") return "/photos/herbes.jpg";
  if (first.productId === "granola-cacao") return "/photos/granola-cacao.jpg";
  if (first.productId === "confiture-fraise") return "/photos/botanique-fraise.jpg";
  return "/photos/patisseries.jpg";
}
