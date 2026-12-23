import type { CatalogProduct } from "@/lib/boutique/types";
import { LINE_LABEL } from "@/lib/boutique/labels";

export function NutBadge({ nuts }: { nuts: boolean }) {
  return nuts ? (
    <span className="tag bg-apricot text-ink">Avec noix</span>
  ) : (
    <span className="tag bg-sage text-ink">Sans noix</span>
  );
}

export function LineBadge({ line }: { line: CatalogProduct["line"] }) {
  return line === "dediee" ? (
    <span className="tag border border-moss bg-canvas text-ink">{LINE_LABEL.dediee}</span>
  ) : (
    <span className="tag border border-apricot bg-parchment text-ink">{LINE_LABEL.partagee}</span>
  );
}

export function ExtraBadges({ product }: { product: CatalogProduct }) {
  return (
    <span className="flex flex-wrap gap-1">
      {product.containsCoconut ? <span className="tag border border-copper text-ink">Coco</span> : null}
      {product.containsHoney ? <span className="tag border border-apricot text-ink">Miel</span> : null}
      {product.containsEgg ? <span className="tag border border-sage text-ink">Œuf</span> : null}
      {product.containsMeat ? <span className="tag bg-copper text-on-dark">Viande</span> : null}
    </span>
  );
}
