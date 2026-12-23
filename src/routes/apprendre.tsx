import { createFileRoute, Link } from "@tanstack/react-router";

import { Shell } from "@/components/shell";

export const Route = createFileRoute("/apprendre")({
  head: () => ({ meta: [{ title: "Lire le code — Double Univers" }] }),
  component: LearnPage,
});

const ROWS = [
  ["Pages et URL", "src/routes", "Comme les dossiers d'un App Router : un fichier, une adresse."],
  ["Actions serveur", "src/lib/boutique/api.ts", "createServerFn remplace les Server Actions. Le SQL n'arrive pas dans le navigateur."],
  ["Schéma", "migrations/0002_boutique.sql", "L'équivalent d'un schema.prisma, en SQL lu tel quel."],
  ["Coffrets", "migrations/0003_coffrets.sql", "Jauge de fournée sous verrou, abonnements, échange de parfum avant la date limite."],
  ["Règles de coffret", "src/lib/coffrets/rules.ts", "Les contraintes du formulaire. Le serveur les recalcule dans assert_coffret."],
  ["Colisage", "src/lib/boutique/packaging.ts", "Fonction pure. Le panier l'affiche, le serveur la recalcule."],
  ["Panier", "src/lib/boutique/cart.ts", "localStorage. Les lots, eux, sont partagés dans la base."],
  ["Filtres", "src/lib/boutique/filters.ts", "Avec / sans noix est un axe. Ligne dédiée / atelier partagé en est un autre."],
  ["Couleurs et polices", "src/styles.css", "Les tokens de la planche. Cormorant pour les titres, Source Sans 3 pour le reste."],
];

function LearnPage() {
  return (
    <Shell>
      <div className="mx-auto max-w-3xl px-4 py-10">
        <p className="text-sm tracking-widest text-moss uppercase">Pour relire plus tard</p>
        <h1 className="mt-2 font-display text-5xl">Lire le code</h1>
        <p className="mt-4 text-lg text-muted">
          Le projet tourne avec des routes fichier, des fonctions serveur et Postgres. Si tu viens de Next.js, Prisma et Stripe, la carte ci-dessous dit où poser les yeux.
        </p>

        <div className="mt-8 overflow-x-auto">
          <table className="table-wide w-full text-left">
            <thead className="text-sm text-muted">
              <tr>
                <th className="py-2 font-semibold">Idée</th>
                <th className="py-2 font-semibold">Fichier</th>
                <th className="py-2 font-semibold">Rôle</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((row) => (
                <tr key={row[1]} className="border-t border-sage/40 align-top">
                  <td className="py-3 pr-3">{row[0]}</td>
                  <td className="py-3 pr-3">{row[1]}</td>
                  <td className="py-3 text-muted">{row[2]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 className="mt-10 font-display text-3xl">Deux stocks, pas un</h2>
        <p className="mt-3">
          <code>ingredients.stock_g</code> est la matière encore crue. Lancer une fournée dans l'atelier la diminue et crée un lot.
          <code> lots.qty_left</code> est ce que la boutique peut vendre. Acheter ne retire pas une deuxième fois les grammes : ils ont déjà été pesés à la fabrication.
        </p>
        <p className="mt-3">
          Les cornes aux noix sont épuisées en rayon, alors que les cerneaux permettent encore une fournée. Les canneberges, à l'inverse, bloquent vite le granola cacao. C'est voulu.
        </p>

        <h2 className="mt-10 font-display text-3xl">La clé qui empêche le double débit</h2>
        <p className="mt-3">
          Au moment de réserver, le navigateur envoie une clé (un identifiant de tentative) avec les quantités. <code>place_order</code> l'enregistre. Si la même clé revient, la fonction rend la commande déjà écrite et ne reprend pas les lots. Sur le reçu, « Renvoyer la même clé » le montre.
        </p>
        <p className="mt-3">
          Plus tard, un webhook Stripe ferait la même chose avec <code>event.id</code> comme clé, après avoir vérifié la signature. Il n'y a pas de secret de paiement ici : le bouton appelle la fonction directement, et aucun nom ni adresse n'est stocké.
        </p>

        <h2 className="mt-10 font-display text-3xl">Où changer une règle</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li>Berceaux de 4 bocaux, colis chien à part : <code>packaging.ts</code>.</li>
          <li>Une nouvelle recette : une ligne dans la migration, puis une fournée. On n'édite pas une migration déjà appliquée : on en ajoute une suivante.</li>
          <li>La palette : les variables en tête de <code>styles.css</code>. Les pages n'écrivent pas de couleurs en dur.</li>
        </ul>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link to="/atelier" className="btn btn-moss">Essayer une fournée</Link>
          <Link to="/boutique" search={{ noix: "sans", ligne: "dediee" }} className="btn btn-ghost">
            Voir sans noix, ligne dédiée
          </Link>
        </div>
      </div>
    </Shell>
  );
}
