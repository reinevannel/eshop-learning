import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useState } from "react";

import { ExtraBadges, LineBadge, NutBadge } from "@/components/badges";
import { Shell } from "@/components/shell";
import { getProduct } from "@/lib/boutique/api";
import { useCart } from "@/lib/boutique/cart";
import { formatDate, formatEuro, formatGrams } from "@/lib/boutique/format";
import { DATE_KIND_LABEL, dateKindHint, LINE_LABEL, PACK_LABEL } from "@/lib/boutique/labels";
import type { Crop } from "@/lib/boutique/types";
import { cn } from "@/lib/cn";

const CROP: Record<Crop, string> = {
  center: "object-center",
  left: "object-left",
  right: "object-right",
  top: "object-top",
  bottom: "object-bottom",
};

export const Route = createFileRoute("/boutique/$slug")({
  loader: async ({ params }) => {
    const product = await getProduct({ data: { slug: params.slug } });
    if (!product) throw notFound();
    return product;
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `${loaderData.name} — Double Univers` : "Fiche — Double Univers" }],
  }),
  notFoundComponent: () => (
    <Shell>
      <div className="mx-auto max-w-3xl px-4 py-16">
        <h1 className="font-display text-4xl">Cette fiche n'est pas au registre.</h1>
        <Link to="/boutique" className="btn btn-moss mt-6">Retour à la boutique</Link>
      </div>
    </Shell>
  ),
  component: ProductPage,
});

function ProductPage() {
  const product = Route.useLoaderData();
  const add = useCart((state) => state.add);
  const ready = useCart((state) => state.ready);
  const [qty, setQty] = useState(1);
  const nextLot = product.lots.find((lot) => lot.qtyLeft > 0);
  const soldOut = product.qtyLeft <= 0;
  const capped = Math.min(qty, Math.max(product.qtyLeft, 1));

  return (
    <Shell>
      <article className="mx-auto max-w-6xl px-4 py-8">
        <p className="text-sm text-muted">
          <Link to="/boutique" className="underline decoration-sage underline-offset-4">Boutique</Link>
          {" · "}
          {product.categoryName}
        </p>
        <div className="mt-4 grid gap-8 md:grid-cols-2">
          <div className="jar-frame overflow-hidden">
            <img
              src={product.image}
              alt={product.name}
              className={cn("sheet-photo", CROP[product.crop])}
            />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <NutBadge nuts={product.containsNuts} />
              <LineBadge line={product.line} />
              <ExtraBadges product={product} />
              {product.limited ? <span className="seal">N</span> : null}
            </div>
            <h1 className="mt-4 font-display text-5xl">{product.name}</h1>
            <p className="mt-3 text-lg text-muted">{product.summary}</p>
            <p className="mt-4 font-display text-4xl tabular-nums">{formatEuro(product.priceCents)}</p>
            <p className="text-sm text-muted tabular-nums">
              {product.weightG} g · {PACK_LABEL[product.pack]}
            </p>
            <p className="mt-4 max-w-xl text-lg">{product.story}</p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <div className="flex items-center border border-sage/70">
                <button type="button" className="min-h-11 min-w-11" onClick={() => setQty((value) => Math.max(1, value - 1))} aria-label="Moins">−</button>
                <span className="min-w-8 text-center tabular-nums">{soldOut ? 0 : capped}</span>
                <button
                  type="button"
                  className="min-h-11 min-w-11"
                  onClick={() => setQty((value) => Math.min(product.qtyLeft, value + 1))}
                  aria-label="Plus"
                  disabled={soldOut}
                >
                  +
                </button>
              </div>
              <button
                type="button"
                className="btn btn-moss"
                disabled={!ready || soldOut}
                onClick={() => add(product.id, capped, product.qtyLeft)}
              >
                {soldOut ? "Rupture de fournée" : "Ajouter au panier"}
              </button>
            </div>
            <p className="mt-3 text-sm tabular-nums text-muted">
              {soldOut ? "Aucune pièce restante. L'atelier peut relancer si les ingrédients suivent." : `${product.qtyLeft} pièce${product.qtyLeft > 1 ? "s" : ""} au registre.`}
            </p>
          </div>
        </div>

        <section className="mt-10 border border-sage/60 bg-parchment p-5">
          <h2 className="font-display text-3xl">Filtre allergènes</h2>
          <dl className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <dt className="text-sm text-muted">Recette</dt>
              <dd className="text-lg">{product.containsNuts ? "Contient des fruits à coque." : "Sans fruit à coque."}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Atelier</dt>
              <dd className="text-lg">
                {LINE_LABEL[product.line]}
                {product.line === "partagee" && !product.containsNuts
                  ? " — traces possibles, la recette elle-même n'en contient pas."
                  : "."}
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-sm text-muted">
            {product.containsCoconut
              ? "La noix de coco est signalée à part : ce n'est pas un fruit à coque, et elle n'est pas cachée."
              : "Pas de noix de coco dans cette recette."}
          </p>
        </section>

        <section className="mt-8">
          <h2 className="font-display text-4xl">Fiche de lot</h2>
          <p className="mt-2 max-w-2xl text-muted">
            La vente prélève d'abord la date la plus proche. {nextLot ? `Prochain départ : ${nextLot.code}.` : "Aucun lot ouvert."}
          </p>
          <div className="mt-4 grid gap-4">
            {product.lots.map((lot) => {
              const shipping = lot.code === nextLot?.code;
              return (
                <article key={lot.code} className={shipping ? "bg-parchment p-4 ring-1 ring-moss" : "bg-parchment/70 p-4"}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-display text-2xl tabular-nums">{lot.code}</h3>
                    <p className="text-sm tabular-nums">
                      {lot.qtyLeft} / {lot.qtyInitial} restantes
                      {shipping ? " · prochain départ" : ""}
                      {lot.qtyLeft === 0 ? " · épuisé" : ""}
                    </p>
                  </div>
                  <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
                    <div>
                      <dt className="text-muted">Fabrication</dt>
                      <dd className="tabular-nums">{formatDate(lot.madeOn)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted">{DATE_KIND_LABEL[lot.dateKind]}</dt>
                      <dd className="tabular-nums">{formatDate(lot.bestBefore)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted">Lecture</dt>
                      <dd>{dateKindHint(lot.dateKind)}</dd>
                    </div>
                  </dl>
                  {lot.note ? <p className="mt-3 text-sm">{lot.note}</p> : null}
                </article>
              );
            })}
          </div>
        </section>

        <section className="mt-8">
          <h2 className="font-display text-4xl">Ingrédients de la recette</h2>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            Grammes retirés du stock cru pour fabriquer une pièce. Ce n'est pas le poids net du sachet : la cuisson change la masse.
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="table-wide w-full text-left">
              <thead className="text-sm text-muted">
                <tr>
                  <th className="py-2 font-semibold">Ingrédient</th>
                  <th className="py-2 font-semibold">Par pièce</th>
                  <th className="py-2 font-semibold">Encore en cru</th>
                  <th className="py-2 font-semibold">Rôle</th>
                </tr>
              </thead>
              <tbody>
                {product.recipe.map((line) => (
                  <tr key={line.ingredientId} className="border-t border-sage/40 align-top">
                    <td className="py-3 pr-3">{line.name}</td>
                    <td className="py-3 pr-3 tabular-nums">{formatGrams(line.grams)}</td>
                    <td className="py-3 pr-3 tabular-nums">{formatGrams(line.stockG)}</td>
                    <td className="py-3 text-muted">{line.role}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </article>
    </Shell>
  );
}
