import { createFileRoute, Link } from "@tanstack/react-router";

import { ParallaxPhoto } from "@/components/parallax-photo";
import { Shell } from "@/components/shell";

export const Route = createFileRoute("/histoire")({
  head: () => ({ meta: [{ title: "Histoire — Double Univers" }] }),
  component: StoryPage,
});

function StoryPage() {
  return (
    <Shell>
      <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-10 md:grid-cols-2">
        <div>
          <p className="font-display text-2xl italic text-copper">Poznámka z rodinného grimoára</p>
          <h1 className="mt-3 font-display text-5xl">Note du grimoire familial</h1>
          <p className="mt-4 text-lg text-muted">
            La même cuisine, deux assiettes. D'un côté les bocaux et les pâtes sèches. De l'autre, des biscuits qui ne doivent jamais voyager dans le même carton.
          </p>
        </div>
        <div className="story-frame">
          <ParallaxPhoto src="/photos/grimoire.jpg" alt="Livre de recettes ouvert, sans écriture, avec de la sauge et un bocal." />
        </div>
      </div>

      <section className="relative overflow-hidden border-y border-sage/40">
        <img src="/photos/floral.jpg" alt="" className="floral-wash" />
        <div className="relative mx-auto max-w-3xl px-4 py-12">
          <h2 className="font-display text-4xl">Ce que la planche garde</h2>
          <p className="mt-4">
            L'épicerie sucrée tient dans le verre : fraise des bois, abricot, poires au sirop, figue quand les cerneaux entrent dans le pot. Les herbes sèchent à l'ombre. Les pâtisseries — sablés, rochers, cookies, cornes, les deux granolas — sont l'endroit où le mot « noix » change de sens selon la fiche.
          </p>
          <p className="mt-4">
            Les friandises du chien ont leur page. Le calcium vient de la poudre de coquilles, pas d'une promesse. Le miel se pèse : quatre grammes dans le sachet, une pointe. La viande a une DLC, pas une date de préférence, et elle part au frais même sous vide.
          </p>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-6 px-4 py-12 md:grid-cols-3">
        <figure>
          <img src="/photos/botanique-fraise.jpg" alt="Planche botanique de fraisier." className="w-full object-cover" />
          <figcaption className="mt-2 text-sm text-muted">La fraise ouvre la saison des bocaux.</figcaption>
        </figure>
        <figure>
          <img src="/photos/patisseries.jpg" alt="Aquarelle de sablés, rochers, cornes et granolas." className="w-full object-cover" />
          <figcaption className="mt-2 text-sm text-muted">Pâtisseries sèches : avec noix, sans noix, atelier partagé.</figcaption>
        </figure>
        <figure>
          <img src="/photos/biscuits-chien.jpg" alt="Biscuits, poudre de coquilles, coco et miel." className="w-full object-cover" />
          <figcaption className="mt-2 text-sm text-muted">Coquilles, coco, pointe de miel.</figcaption>
        </figure>
      </section>

      <div className="mx-auto max-w-3xl px-4 pb-8">
        <Link to="/boutique" className="btn btn-moss">Entrer dans le registre</Link>
      </div>
    </Shell>
  );
}
