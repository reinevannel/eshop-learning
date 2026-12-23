import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";

import { Shell } from "@/components/shell";
import { adjustStock, getAtelier, launchBatch } from "@/lib/boutique/api";
import { formatDate, formatDateTime, formatEuro, formatGrams } from "@/lib/boutique/format";
import { DATE_KIND_LABEL } from "@/lib/boutique/labels";

export const Route = createFileRoute("/atelier")({
  loader: () => getAtelier(),
  head: () => ({ meta: [{ title: "Atelier — Double Univers" }] }),
  component: AtelierPage,
});

function isoPlus(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function AtelierPage() {
  const data = Route.useLoaderData();
  const router = useRouter();
  const [productId, setProductId] = useState(data.recipes[0]?.id ?? "");
  const recipe = data.recipes.find((item) => item.id === productId) ?? data.recipes[0];
  const [qty, setQty] = useState(4);
  const [madeOn, setMadeOn] = useState(() => isoPlus(0));
  const [bestBefore, setBestBefore] = useState(() => isoPlus(recipe?.containsMeat ? 12 : 180));
  const [dateKind, setDateKind] = useState<"ddm" | "dlc">(recipe?.containsMeat ? "dlc" : "ddm");
  const [note, setNote] = useState("");
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function chooseRecipe(id: string) {
    const next = data.recipes.find((item) => item.id === id);
    setProductId(id);
    if (next?.containsMeat) {
      setDateKind("dlc");
      setBestBefore(isoPlus(12));
    } else {
      setDateKind("ddm");
      setBestBefore(isoPlus(180));
    }
  }

  async function onLaunch(event: React.FormEvent) {
    event.preventDefault();
    if (!recipe || pending) return;
    setPending(true);
    setError(null);
    const result = await launchBatch({
      data: { productId: recipe.id, qty, madeOn, bestBefore, dateKind, note },
    });
    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setBanner(`Fournée ${result.data.code} : ${result.data.qty} × ${result.data.product}. Les ingrédients ont été retirés.`);
    setNote("");
    await router.invalidate();
  }

  async function onAdjust(ingredientId: string, delta: number) {
    setError(null);
    const result = await adjustStock({ data: { ingredientId, delta } });
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setBanner(`${result.data.name} : ${formatGrams(result.data.stockG)} encore en cru.`);
    await router.invalidate();
  }

  return (
    <Shell>
      <div className="mx-auto max-w-6xl px-4 py-8">
        <p className="text-sm tracking-widest text-copper uppercase">Production</p>
        <h1 className="mt-2 font-display text-5xl">Atelier</h1>
        <p className="mt-3 max-w-2xl text-muted">
          Visible sans compte, dans cette démonstration. Une fournée consomme les ingrédients crus et ouvre un lot. Une vente, elle, ne reprend que des pièces déjà faites. Les coffrets, eux, réservent une place sur la prochaine cuisson.
        </p>
        <p className="mt-3">
          <Link to="/cuisine" className="underline decoration-sage underline-offset-4">Ouvrir le tableau de cuisine</Link>
        </p>
        {banner ? <p className="mt-4 bg-parchment p-4" role="status">{banner}</p> : null}
        {error ? <p className="mt-4 text-berry" role="alert">{error}</p> : null}

        <form onSubmit={(event) => void onLaunch(event)} className="mt-8 grid gap-4 bg-parchment p-5 md:grid-cols-2">
          <h2 className="font-display text-3xl md:col-span-2">Lancer une fournée</h2>
          <label className="block">
            <span className="text-sm text-muted">Recette</span>
            <select className="field mt-1" value={recipe?.id ?? ""} onChange={(event) => chooseRecipe(event.target.value)}>
              {data.recipes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} — {item.canMake} possible{item.canMake > 1 ? "s" : ""}, {item.qtyLeft} en vente
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-sm text-muted">Pièces</span>
            <input className="field mt-1 tabular-nums" type="number" min={1} max={80} value={qty} onChange={(event) => setQty(Number(event.target.value))} />
          </label>
          <label className="block">
            <span className="text-sm text-muted">Fabrication</span>
            <input className="field mt-1" type="date" value={madeOn} onChange={(event) => setMadeOn(event.target.value)} required />
          </label>
          <label className="block">
            <span className="text-sm text-muted">Date limite</span>
            <input className="field mt-1" type="date" value={bestBefore} onChange={(event) => setBestBefore(event.target.value)} required />
          </label>
          <fieldset>
            <legend className="text-sm text-muted">Type de date</legend>
            <div className="mt-2 flex gap-2">
              <button type="button" className="chip" aria-pressed={dateKind === "ddm"} onClick={() => setDateKind("ddm")}>DDM</button>
              <button type="button" className="chip" aria-pressed={dateKind === "dlc"} onClick={() => setDateKind("dlc")}>DLC</button>
            </div>
            {recipe?.containsMeat && dateKind !== "dlc" ? (
              <p className="mt-2 text-sm text-berry">La viande prend une DLC.</p>
            ) : null}
          </fieldset>
          <label className="block">
            <span className="text-sm text-muted">Note de fournée</span>
            <input className="field mt-1" value={note} maxLength={280} onChange={(event) => setNote(event.target.value)} placeholder="Cuisson, nettoyage, pesée…" />
          </label>
          <div className="md:col-span-2">
            <button type="submit" className="btn btn-moss" disabled={pending || (recipe?.containsMeat && dateKind !== "dlc")}>
              {pending ? "Pesée…" : "Enregistrer la fournée"}
            </button>
            {recipe ? (
              <p className="mt-2 text-sm text-muted tabular-nums">
                Avec le cru actuel, {recipe.canMake} pièce{recipe.canMake > 1 ? "s" : ""} au plus. En vente aujourd'hui : {recipe.qtyLeft}.
              </p>
            ) : null}
          </div>
        </form>

        <h2 className="mt-12 font-display text-4xl">Ingrédients crus</h2>
        <div className="mt-4 grid gap-4">
          {data.ingredients.map((ingredient) => (
            <article key={ingredient.id} className="border border-sage/50 bg-canvas p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-display text-2xl">{ingredient.name}</h3>
                <p className="tabular-nums">{formatGrams(ingredient.stockG)}</p>
              </div>
              <p className="mt-1 text-sm text-muted">{ingredient.note}</p>
              {ingredient.usedIn.length > 0 ? (
                <ul className="mt-2 text-sm text-muted">
                  {ingredient.usedIn.map((use) => (
                    <li key={use.productId}>
                      <Link to="/boutique/$slug" params={{ slug: use.productId }} className="underline decoration-sage underline-offset-4">
                        {use.productName}
                      </Link>
                      {" · "}
                      <span className="tabular-nums">{formatGrams(use.grams)} / pièce</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="btn btn-ghost" onClick={() => void onAdjust(ingredient.id, 100)}>+ 100 g</button>
                <button type="button" className="btn btn-ghost" onClick={() => void onAdjust(ingredient.id, 500)}>+ 500 g</button>
                <button type="button" className="btn btn-ghost" onClick={() => void onAdjust(ingredient.id, -100)}>− 100 g</button>
              </div>
            </article>
          ))}
        </div>

        <h2 className="mt-12 font-display text-4xl">Lots</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="table-wide w-full text-left text-sm">
            <thead className="text-muted">
              <tr>
                <th className="py-2 font-semibold">Lot</th>
                <th className="py-2 font-semibold">Recette</th>
                <th className="py-2 font-semibold">Dates</th>
                <th className="py-2 font-semibold">Reste</th>
              </tr>
            </thead>
            <tbody>
              {data.lots.map((lot) => (
                <tr key={lot.code} className="border-t border-sage/40 align-top">
                  <td className="py-3 pr-3 tabular-nums">{lot.code}</td>
                  <td className="py-3 pr-3">{lot.productName}</td>
                  <td className="py-3 pr-3">
                    {formatDate(lot.madeOn)}
                    <span className="block text-muted">{DATE_KIND_LABEL[lot.dateKind]} {formatDate(lot.bestBefore)}</span>
                  </td>
                  <td className="py-3 tabular-nums">{lot.qtyLeft} / {lot.qtyInitial}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 className="mt-12 font-display text-4xl">Dernières sorties</h2>
        {data.orders.length === 0 ? <p className="mt-3 text-muted">Aucune commande pour l'instant.</p> : null}
        <ul className="mt-3 divide-y divide-sage/40">
          {data.orders.map((order) => (
            <li key={order.code} className="flex flex-wrap items-baseline justify-between gap-2 py-3">
              <Link to="/commande/$code" params={{ code: order.code }} className="tabular-nums underline decoration-sage underline-offset-4">
                {order.code}
              </Link>
              <span className="text-sm text-muted">{formatDateTime(order.createdAt)}</span>
              <span className="tabular-nums">{order.pieces} pcs · {formatEuro(order.totalCents)}</span>
            </li>
          ))}
        </ul>
      </div>
    </Shell>
  );
}
