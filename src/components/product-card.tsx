import { Link } from "@tanstack/react-router";
import { Dog, Leaf } from "lucide-react";

import { ExtraBadges, LineBadge, NutBadge } from "@/components/badges";
import { useCart } from "@/lib/boutique/cart";
import { formatEuro } from "@/lib/boutique/format";
import { PACK_LABEL } from "@/lib/boutique/labels";
import type { CatalogProduct, Crop } from "@/lib/boutique/types";
import { cn } from "@/lib/cn";

const CROP: Record<Crop, string> = {
  center: "object-center",
  left: "object-left",
  right: "object-right",
  top: "object-top",
  bottom: "object-bottom",
};

export function ProductCard({ product }: { product: CatalogProduct }) {
  const add = useCart((state) => state.add);
  const ready = useCart((state) => state.ready);
  const soldOut = product.qtyLeft <= 0;

  return (
    <article className="jar-frame jar-card flex h-full flex-col">
      <Link to="/boutique/$slug" params={{ slug: product.id }} className="card-photo relative block">
        <img
          src={product.image}
          alt={product.name}
          className={cn("h-full w-full object-cover", CROP[product.crop])}
        />
        <span className="absolute top-3 right-3 flex flex-col items-end gap-1">
          <NutBadge nuts={product.containsNuts} />
          <LineBadge line={product.line} />
        </span>
        {product.limited ? (
          <span className="seal absolute bottom-3 left-3" title="Édition limitée">
            N
          </span>
        ) : null}
      </Link>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <p className="flex items-center gap-2 text-sm text-muted">
          {product.universe === "chien" ? <Dog className="size-4" aria-hidden /> : <Leaf className="size-4" aria-hidden />}
          {product.categoryName}
        </p>
        <h2 className="font-display text-3xl leading-none">
          <Link to="/boutique/$slug" params={{ slug: product.id }}>
            {product.name}
          </Link>
        </h2>
        <p className="text-muted">{product.summary}</p>
        <ExtraBadges product={product} />
        <p className="text-sm text-muted">{PACK_LABEL[product.pack]}</p>
        <div className="mt-auto flex items-end justify-between gap-3 pt-2">
          <p className="tabular-nums">
            <span className="font-display text-3xl">{formatEuro(product.priceCents)}</span>
            <span className="block text-sm text-muted">{product.weightG} g</span>
          </p>
          <button
            type="button"
            className="btn btn-moss"
            disabled={!ready || soldOut}
            onClick={() => add(product.id, 1, product.qtyLeft)}
          >
            {soldOut ? "Rupture" : "Ajouter"}
          </button>
        </div>
        <p className="text-sm tabular-nums text-muted">
          {soldOut ? "Fournée épuisée" : `${product.qtyLeft} encore au registre`}
        </p>
      </div>
    </article>
  );
}
