import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Dog, Leaf } from "lucide-react";

import { ParallaxPhoto } from "@/components/parallax-photo";
import { ProductCard } from "@/components/product-card";
import { Shell } from "@/components/shell";
import { listCatalog } from "@/lib/boutique/api";

export const Route = createFileRoute("/")({
  loader: () => listCatalog(),
  head: () => ({ meta: [{ title: "Double Univers — Garde-manger & friandises" }] }),
  component: Home,
});

function Home() {
  const { products } = Route.useLoaderData();
  const featured = ["confiture-fraise", "granola-cacao", "granola-noix", "biscuits-calcium", "cornes-noix"]
    .map((id) => products.find((product) => product.id === id))
    .filter((product) => product != null);

  return (
    <Shell>
      <section className="mx-auto grid max-w-6xl items-stretch gap-6 px-4 py-8 md:grid-cols-2 md:py-12">
        <div className="order-2 flex flex-col justify-center md:order-1">
          <p className="rise text-sm tracking-widest text-moss uppercase">Atelier familial</p>
          <h1 className="rise rise-2 mt-3 font-display text-5xl text-ink md:text-6xl">
            Deux univers, un seul panier.
          </h1>
          <p className="rise rise-3 mt-4 max-w-xl text-lg text-muted">
            Confitures, herbes, pâtisseries sèches et friandises pour chien. Le panier les sépare,
            les lots les suivent, et les noix ne se cachent pas derrière un granola.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/boutique" search={{ univers: "humain" }} className="btn btn-moss">
              <Leaf className="size-4" aria-hidden /> Épicerie
            </Link>
            <Link to="/boutique" search={{ univers: "chien" }} className="btn btn-copper">
              <Dog className="size-4" aria-hidden /> Friandises
            </Link>
            <Link to="/coffrets" className="btn btn-ghost">
              Composer un coffret
            </Link>
          </div>
        </div>
        <div className="hero-photo order-1 relative overflow-hidden md:order-2">
          <ParallaxPhoto src="/photos/hero.jpg" alt="Bocaux de confiture, pommes et sauge sur un linge clair." />
        </div>
      </section>

      <section className="relative overflow-hidden border-y border-sage/40">
        <img src="/photos/floral.jpg" alt="" className="floral-wash" />
        <div className="relative mx-auto grid max-w-6xl gap-6 px-4 py-10 md:grid-cols-3">
          <article>
            <h2 className="font-display text-3xl">Avec noix</h2>
            <p className="mt-2 text-muted">Cerneaux dans la recette : figue, cornes, granola noix. Le filtre les isole.</p>
          </article>
          <article>
            <h2 className="font-display text-3xl">Sans noix</h2>
            <p className="mt-2 text-muted">
              Le granola cacao, coco et cranberries n'a pas de fruit à coque. La coco, elle, reste écrite.
            </p>
          </article>
          <article>
            <h2 className="font-display text-3xl">La ligne</h2>
            <p className="mt-2 text-muted">
              Sans noix ne veut pas dire sans traces. L'atelier partagé et la ligne dédiée sont un second filtre.
            </p>
          </article>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-12">
        <div className="flex items-end justify-between gap-4">
          <h2 className="font-display text-4xl">À ouvrir en premier</h2>
          <Link to="/boutique" className="inline-flex items-center gap-1 text-moss">
            Tout le registre <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
        <div className="mt-6 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {featured.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-6 px-4 pb-4 md:grid-cols-2">
        <Link to="/histoire" className="frame-zoom group relative block min-h-72 overflow-hidden">
          <img
            src="/photos/grimoire.jpg"
            alt="Grimoire ouvert, sauge et bocal de confiture."
            className="absolute inset-0 h-full w-full object-cover"
          />
          <span className="absolute inset-0 bg-ink/25" />
          <span className="absolute bottom-0 p-6 font-display text-4xl text-on-dark">Le grimoire</span>
        </Link>
        <Link to="/atelier" className="flex flex-col justify-between bg-parchment p-6">
          <div>
            <p className="text-sm tracking-widest text-copper uppercase">Production</p>
            <h2 className="mt-2 font-display text-4xl">Les ingrédients décident des fournées</h2>
            <p className="mt-3 text-muted">
              Lancer une fournée retire les grammes crus. Vendre retire des pièces déjà faites. Les cornes aux noix sont épuisées : les cerneaux, pas encore.
            </p>
          </div>
          <span className="btn btn-moss mt-6 w-fit">Ouvrir l'atelier</span>
        </Link>
      </section>
    </Shell>
  );
}
