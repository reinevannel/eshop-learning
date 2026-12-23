import type { CatalogProduct, ShopSearch } from "./types";

const GAMMES = new Set(["epicerie", "herbes", "patisserie", "chien"]);

export function parseShopSearch(search: Record<string, unknown>): ShopSearch {
  const univers = search.univers === "humain" || search.univers === "chien" ? search.univers : undefined;
  const noix = search.noix === "avec" || search.noix === "sans" ? search.noix : undefined;
  const ligne = search.ligne === "dediee" || search.ligne === "partagee" ? search.ligne : undefined;
  const gamme = typeof search.gamme === "string" && GAMMES.has(search.gamme) ? search.gamme : undefined;
  const q = typeof search.q === "string" ? search.q.slice(0, 80) : undefined;
  const hors = typeof search.hors === "string" ? sanitizeHors(search.hors) : undefined;
  return { univers, noix, ligne, gamme, q: q || undefined, hors };
}

function sanitizeHors(value: string): string | undefined {
  const allowed = new Set(["miel", "oeuf", "viande", "coco"]);
  const next = value
    .split(",")
    .map((part) => part.trim())
    .filter((part) => allowed.has(part));
  return next.length > 0 ? [...new Set(next)].join(",") : undefined;
}

export function toggleHors(current: string | undefined, key: string): string | undefined {
  const set = new Set((current ?? "").split(",").filter(Boolean));
  if (set.has(key)) set.delete(key);
  else set.add(key);
  const next = [...set].join(",");
  return next || undefined;
}

/** Tous les filtres s'additionnent : « sans noix » ET « ligne dédiée » ne laisse passer que l'intersection. */
export function filterProducts(products: CatalogProduct[], search: ShopSearch): CatalogProduct[] {
  const hors = new Set((search.hors ?? "").split(",").filter(Boolean));
  const query = fold(search.q ?? "");
  return products.filter((product) => {
    if (search.univers && product.universe !== search.univers) return false;
    if (search.gamme && product.categoryId !== search.gamme) return false;
    if (search.noix === "avec" && !product.containsNuts) return false;
    if (search.noix === "sans" && product.containsNuts) return false;
    if (search.ligne && product.line !== search.ligne) return false;
    if (hors.has("miel") && product.containsHoney) return false;
    if (hors.has("oeuf") && product.containsEgg) return false;
    if (hors.has("viande") && product.containsMeat) return false;
    if (hors.has("coco") && product.containsCoconut) return false;
    if (query) {
      const haystack = fold(`${product.name} ${product.summary} ${product.categoryName}`);
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}
