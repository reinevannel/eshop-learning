import { createFileRoute, Link } from "@tanstack/react-router";
import { Search } from "lucide-react";

import { ProductCard } from "@/components/product-card";
import { Shell } from "@/components/shell";
import { listCatalog } from "@/lib/boutique/api";
import { filterProducts, parseShopSearch, toggleHors } from "@/lib/boutique/filters";
import type { ShopSearch } from "@/lib/boutique/types";

export const Route = createFileRoute("/boutique/")({
  validateSearch: (search): ShopSearch => parseShopSearch(search as Record<string, unknown>),
  loader: () => listCatalog(),
  head: () => ({ meta: [{ title: "Boutique — Double Univers" }] }),
  component: BoutiquePage,
});

const HORS = [
  { id: "miel", label: "Sans miel" },
  { id: "oeuf", label: "Sans œuf" },
  { id: "viande", label: "Sans viande" },
  { id: "coco", label: "Sans coco" },
] as const;

function BoutiquePage() {
  const { categories, products } = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const visible = filterProducts(products, search);
  const hors = new Set((search.hors ?? "").split(",").filter(Boolean));

  function setSearch(patch: Partial<ShopSearch>) {
    void navigate({ search: (prev) => ({ ...prev, ...patch }) });
  }

  return (
    <Shell>
      <div className="mx-auto max-w-6xl px-4 py-8">
        <p className="text-sm tracking-widest text-moss uppercase">Registre</p>
        <h1 className="mt-2 font-display text-5xl">La boutique</h1>
        <p className="mt-3 max-w-2xl text-muted">
          Deux questions distinctes : la recette contient-elle des fruits à coque, et a-t-elle été faite sur une ligne dédiée ou dans l'atelier partagé ?
        </p>

        <div className="relative mt-6">
          <Search className="pointer-events-none absolute top-3 left-3 size-5 text-muted" aria-hidden />
          <label className="sr-only" htmlFor="q">Rechercher</label>
          <input
            id="q"
            className="field pl-11"
            value={search.q ?? ""}
            placeholder="Confiture, granola, bœuf…"
            onChange={(event) => setSearch({ q: event.target.value || undefined })}
          />
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <FilterChip pressed={!search.univers} onClick={() => setSearch({ univers: undefined })}>Tout</FilterChip>
          <FilterChip pressed={search.univers === "humain"} onClick={() => setSearch({ univers: "humain" })}>Humain</FilterChip>
          <FilterChip pressed={search.univers === "chien"} onClick={() => setSearch({ univers: "chien" })}>Chien</FilterChip>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {categories.map((category) => (
            <FilterChip
              key={category.id}
              pressed={search.gamme === category.id}
              onClick={() => setSearch({ gamme: search.gamme === category.id ? undefined : category.id })}
            >
              {category.name}
            </FilterChip>
          ))}
        </div>
        <fieldset className="mt-4">
          <legend className="text-sm text-muted">Fruits à coque</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            <FilterChip pressed={!search.noix} onClick={() => setSearch({ noix: undefined })}>Toutes</FilterChip>
            <FilterChip pressed={search.noix === "avec"} onClick={() => setSearch({ noix: "avec" })}>Avec noix</FilterChip>
            <FilterChip pressed={search.noix === "sans"} onClick={() => setSearch({ noix: "sans" })}>Sans noix</FilterChip>
          </div>
        </fieldset>
        <fieldset className="mt-3">
          <legend className="text-sm text-muted">Ligne d'atelier</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            <FilterChip pressed={!search.ligne} onClick={() => setSearch({ ligne: undefined })}>Toutes</FilterChip>
            <FilterChip pressed={search.ligne === "dediee"} onClick={() => setSearch({ ligne: "dediee" })}>Ligne dédiée</FilterChip>
            <FilterChip pressed={search.ligne === "partagee"} onClick={() => setSearch({ ligne: "partagee" })}>Atelier partagé</FilterChip>
          </div>
        </fieldset>
        <fieldset className="mt-3">
          <legend className="text-sm text-muted">Exclure</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {HORS.map((item) => (
              <FilterChip
                key={item.id}
                pressed={hors.has(item.id)}
                onClick={() => setSearch({ hors: toggleHors(search.hors, item.id) })}
              >
                {item.label}
              </FilterChip>
            ))}
          </div>
        </fieldset>

        <p className="mt-6 tabular-nums text-sm text-muted">
          {visible.length} fiche{visible.length > 1 ? "s" : ""}
          {search.noix === "sans" && search.ligne === "dediee" ? " — sans noix et ligne dédiée" : ""}
        </p>

        {visible.length === 0 ? (
          <div className="mt-6 bg-parchment p-6">
            <p>Rien ne passe ces filtres. Les sablés, par exemple, sont sans noix mais d'atelier partagé.</p>
            <button type="button" className="btn btn-ghost mt-4" onClick={() => void navigate({ search: {} })}>
              Effacer les filtres
            </button>
          </div>
        ) : (
          <div className="mt-6 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}

        <p className="mt-10 text-sm text-muted">
          Les gammes se lisent aussi dans <Link to="/histoire" className="underline decoration-sage underline-offset-4">l'histoire</Link>.
        </p>
      </div>
    </Shell>
  );
}

function FilterChip({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button type="button" className="chip" aria-pressed={pressed} onClick={onClick}>
      {children}
    </button>
  );
}
