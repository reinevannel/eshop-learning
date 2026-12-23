import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";

import { ExtraBadges, LineBadge, NutBadge } from "@/components/badges";
import { DogProfiles } from "@/components/dog-profiles";
import { FicheCoffret } from "@/components/fiche-coffret";
import { JaugeFournee } from "@/components/jauge-fournee";
import { Shell } from "@/components/shell";
import { formatDate, formatDateTime, formatEuro, formatGrams } from "@/lib/boutique/format";
import { PACK_LABEL } from "@/lib/boutique/labels";
import { getCoffretDesk, mutateSubscription, reserveCoffret } from "@/lib/coffrets/api";
import { useDogs } from "@/lib/coffrets/dogs";
import {
  SIZES,
  dogWarnings,
  evaluateBox,
  granolaAlternative,
  honeyRule,
  isGranola,
  isJarProduct,
  jarAlternatives,
  placesFor,
  sizeById,
} from "@/lib/coffrets/rules";
import type { BoxSizeId, Cadence, CoffretLine, DraftLine, SubscriptionView } from "@/lib/coffrets/types";
import type { CatalogProduct } from "@/lib/boutique/types";
import { cn } from "@/lib/cn";

export const Route = createFileRoute("/coffrets/")({
  loader: () => getCoffretDesk(),
  head: () => ({ meta: [{ title: "Coffrets — Double Univers" }] }),
  component: CoffretsPage,
});

const LAST_KEY = "double-univers-dernier-coffret";

const CADENCE_LABEL: Record<Cadence, string> = {
  unique: "Une fois",
  mensuelle: "Chaque mois",
  bimensuelle: "Tous les deux mois",
};

function CoffretsPage() {
  const desk = Route.useLoaderData();
  const navigate = useNavigate();
  const router = useRouter();
  const dogs = useDogs((state) => state.dogs);
  const [sizeId, setSizeId] = useState<BoxSizeId>("decouverte");
  const [lines, setLines] = useState<DraftLine[]>([
    { productId: "confiture-fraise", qty: 1 },
    { productId: "tisane-sauge", qty: 1 },
    { productId: "sables-confiture", qty: 1 },
  ]);
  const [excludeNuts, setExcludeNuts] = useState(true);
  const [mode, setMode] = useState<Cadence>("unique");
  const [slotId, setSlotId] = useState(desk.slots[0]?.id ?? "slot-1");
  const [dogId, setDogId] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>("tous");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [subError, setSubError] = useState<string | null>(null);
  const [subPending, setSubPending] = useState<string | null>(null);

  const size = sizeById(sizeId);
  const dog = dogs.find((item) => item.id === dogId) ?? null;
  const blockHoney = honeyRule(dog) === "eviter";
  const metrics = useMemo(
    () => evaluateBox(size, desk.products, lines, { excludeNuts, blockHoney }),
    [size, desk.products, lines, excludeNuts, blockHoney],
  );
  const warnings = useMemo(
    () => [...metrics.warnings, ...dogWarnings(dog, lines, desk.products)],
    [metrics.warnings, dog, lines, desk.products],
  );
  const slot = desk.slots.find((item) => item.id === slotId) ?? desk.slots[0];
  const openSlots = desk.slots.filter((item) => !item.closed);
  const chosenSlot = slot && !slot.closed ? slot : openSlots[0];
  const projected = chosenSlot ? chosenSlot.used + metrics.units : metrics.units;
  const overCapacity = chosenSlot ? projected > chosenSlot.capacity : true;
  const ficheLines = toFicheLines(lines, desk.products);
  const blocking = metrics.errors.length > 0 || overCapacity || !chosenSlot || pending;

  function changeSize(next: BoxSizeId) {
    setSizeId(next);
    const spec = sizeById(next);
    setLines((current) =>
      current.filter((line) => {
        const product = desk.products.find((item) => item.id === line.productId);
        if (!product) return false;
        if (spec.humanOnly && product.universe === "chien") return false;
        return true;
      }),
    );
    if (next !== "duo") setFilter((current) => (current === "chien" ? "tous" : current));
  }

  function toggleNuts() {
    setExcludeNuts((current) => {
      const next = !current;
      if (next) {
        setLines((existing) =>
          existing.filter((line) => {
            const product = desk.products.find((item) => item.id === line.productId);
            return product ? !product.containsNuts : false;
          }),
        );
      }
      return next;
    });
  }

  function setQty(product: CatalogProduct, qty: number) {
    setLines((current) => {
      if (qty <= 0) return current.filter((line) => line.productId !== product.id);
      const existing = current.find((line) => line.productId === product.id);
      if (existing) return current.map((line) => (line.productId === product.id ? { ...line, qty } : line));
      return [...current, { productId: product.id, qty }];
    });
  }

  async function onReserve(event: React.FormEvent) {
    event.preventDefault();
    if (blocking || !chosenSlot) return;
    setPending(true);
    setError(null);
    const idempotencyKey = crypto.randomUUID();
    const payload = {
      idempotencyKey,
      slotId: chosenSlot.id,
      sizeId,
      mode,
      excludeNuts,
      blockHoney,
      dogLabel: dog?.name ?? "",
      lines,
    };
    const result = await reserveCoffret({ data: payload });
    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    sessionStorage.setItem(LAST_KEY, JSON.stringify({ ...payload, code: result.data.code }));
    await navigate({
      to: "/coffrets/$code",
      params: { code: result.data.code },
      search: result.data.replayed ? { reprise: "1" } : {},
    });
  }

  async function onMutate(code: string, action: "pause" | "reprendre" | "echanger", fromId?: string, toId?: string) {
    setSubPending(code + action + (toId ?? ""));
    setSubError(null);
    const result = await mutateSubscription({ data: { code, action, fromId, toId } });
    setSubPending(null);
    if (!result.ok) {
      setSubError(result.message);
      return;
    }
    await router.invalidate();
  }

  const visible = desk.products.filter((product) => {
    if (size.humanOnly && product.universe === "chien") return false;
    if (filter === "humain" && product.universe !== "humain") return false;
    if (filter !== "tous" && filter !== "humain" && product.categoryId !== filter) return false;
    return true;
  });

  return (
    <Shell>
      <div className="mx-auto max-w-6xl px-4 py-8">
        <p className="text-sm tracking-widest text-copper uppercase">À la commande</p>
        <h1 className="mt-2 font-display text-5xl">Composer un coffret</h1>
        <p className="mt-3 max-w-2xl text-muted">
          Trois formats, des contraintes qui bougent avec le contenu, et une fournée hebdomadaire qui se ferme
          quand elle est pleine. Les pâtisseries et friandises partent par cuisson, pas par stock infini.
        </p>

        <form onSubmit={(event) => void onReserve(event)} className="mt-8 grid items-start gap-8 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <h2 className="font-display text-3xl">La taille</h2>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              {SIZES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={item.id === sizeId}
                  onClick={() => changeSize(item.id)}
                  className={cn(
                    "border p-4 text-left",
                    item.id === sizeId ? "border-moss bg-parchment" : "border-sage/50 bg-canvas",
                  )}
                >
                  <span className="font-display text-2xl">{item.name}</span>
                  <span className="mt-2 block text-sm text-muted">{item.blurb}</span>
                  <span className="mt-3 block text-sm tabular-nums text-muted">
                    {formatGrams(item.maxWeightG)} · {item.maxJars} {item.maxJars > 1 ? "bocaux" : "bocal"} · {item.minPieces}–{item.maxPieces} pièces
                  </span>
                </button>
              ))}
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <Meter label="Poids" value={metrics.weightG} max={size.maxWeightG} unit="g" />
              <Meter label="Bocaux" value={metrics.jarCount} max={size.maxJars} />
              <Meter label="Pièces" value={metrics.pieces} max={size.maxPieces} />
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button type="button" className="chip" aria-pressed={excludeNuts} onClick={toggleNuts}>
                {excludeNuts ? "Noix exclues" : "Exclure les fruits à coque"}
              </button>
              <p className="text-sm text-muted">
                {excludeNuts
                  ? "Figue & noix, cornes et granola aux cerneaux sortent du choix."
                  : "Les recettes aux cerneaux restent proposées."}
              </p>
            </div>

            <div className="mt-8">
              <DogProfiles selectedId={dogId} onSelect={setDogId} />
            </div>

            <div className="mt-8 flex flex-wrap items-end justify-between gap-3">
              <h2 className="font-display text-3xl">Remplir</h2>
              <div className="flex flex-wrap gap-2">
                {[
                  ["tous", "Tout"],
                  ["epicerie", "Bocaux"],
                  ["herbes", "Herbes"],
                  ["patisserie", "Pâtisseries"],
                  ...(size.humanOnly ? [] : [["chien", "Chien"] as const]),
                ].map(([id, label]) => (
                  <button key={id} type="button" className="chip" aria-pressed={filter === id} onClick={() => setFilter(id)}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <ul className="mt-3 divide-y divide-sage/40 border-y border-sage/40">
              {visible.map((product) => {
                const qty = lines.find((line) => line.productId === product.id)?.qty ?? 0;
                const blockedNuts = excludeNuts && product.containsNuts;
                const blockedHoney = blockHoney && product.universe === "chien" && product.containsHoney;
                const blocked = blockedNuts || blockedHoney;
                return (
                  <li key={product.id} className={cn("flex gap-3 py-3", blocked ? "opacity-60" : "")}>
                    <img src={product.image} alt="" className="h-20 w-16 shrink-0 object-cover" />
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-2xl leading-none">{product.name}</p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        <NutBadge nuts={product.containsNuts} />
                        <LineBadge line={product.line} />
                        <ExtraBadges product={product} />
                      </div>
                      <p className="mt-1 text-sm text-muted tabular-nums">
                        {formatEuro(product.priceCents)} · {formatGrams(product.weightG)} · {PACK_LABEL[product.pack]} · {placesFor(product.pack)} place{placesFor(product.pack) > 1 ? "s" : ""}
                      </p>
                      {blockedNuts ? <p className="text-sm text-berry">Exclu : fruits à coque.</p> : null}
                      {blockedHoney ? <p className="text-sm text-berry">Exclu : miel trop tôt pour ce chien.</p> : null}
                    </div>
                    <div className="flex items-center border border-sage/70">
                      <button
                        type="button"
                        className="min-h-11 min-w-11"
                        aria-label={`Retirer ${product.name}`}
                        disabled={qty === 0}
                        onClick={() => setQty(product, qty - 1)}
                      >
                        −
                      </button>
                      <span className="min-w-6 text-center tabular-nums">{qty}</span>
                      <button
                        type="button"
                        className="min-h-11 min-w-11"
                        aria-label={`Ajouter ${product.name}`}
                        disabled={blocked || qty >= 6}
                        onClick={() => setQty(product, qty + 1)}
                      >
                        +
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>

            <h2 className="mt-8 font-display text-3xl">La fournée</h2>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              {desk.slots.map((item) => {
                const active = item.id === chosenSlot?.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={item.closed}
                    aria-pressed={active}
                    onClick={() => setSlotId(item.id)}
                    className={cn(
                      "border p-4 text-left",
                      active ? "border-moss bg-parchment" : "border-sage/50",
                    )}
                  >
                    <span className="font-display text-2xl">{item.label}</span>
                    <span className="mt-1 block text-sm">Semaine du {formatDate(item.weekStart)}</span>
                    <span className="mt-1 block text-sm text-muted tabular-nums">
                      {item.used} / {item.capacity} places
                    </span>
                    <span className="mt-1 block text-sm text-muted">
                      {item.closed ? "Date limite passée" : `Modifiable jusqu'au ${formatDateTime(item.prepDeadline)}`}
                    </span>
                  </button>
                );
              })}
            </div>

            <h2 className="mt-8 font-display text-3xl">La récurrence</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {(Object.keys(CADENCE_LABEL) as Cadence[]).map((id) => (
                <button key={id} type="button" className="chip" aria-pressed={mode === id} onClick={() => setMode(id)}>
                  {CADENCE_LABEL[id]}
                </button>
              ))}
            </div>
            <p className="mt-2 text-sm text-muted">
              Un abonnement peut être mis en pause, changer de bocal ou passer du granola aux noix à la version cacao avant la date limite.
            </p>

            {metrics.errors.length > 0 ? (
              <ul className="mt-4 text-berry" role="alert">
                {metrics.errors.map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            ) : null}
            {warnings.length > 0 ? (
              <ul className="mt-3 text-copper">
                {warnings.map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            ) : null}
            {overCapacity ? (
              <p className="mt-3 text-berry" role="alert">Cette fournée n'a plus assez de place pour ce coffret.</p>
            ) : null}
            {error ? <p className="mt-3 text-berry" role="alert">{error}</p> : null}

            <button type="submit" className="btn btn-moss mt-6" disabled={blocking}>
              {pending ? "Réservation…" : mode === "unique" ? "Réserver cette fournée" : "Réserver et ouvrir l'abonnement"}
            </button>
          </div>

          <aside className="lg:sticky lg:top-24 lg:self-start">
            <FicheCoffret
              sizeId={sizeId}
              lines={ficheLines}
              weightG={metrics.weightG}
              jarCount={metrics.jarCount}
              totalCents={metrics.totalCents}
              dogLabel={dog?.name}
              excludeNuts={excludeNuts}
              note={warnings[0]}
            />
            {chosenSlot ? (
              <div className="mt-4 border border-sage/50 p-4">
                <JaugeFournee
                  used={chosenSlot.used}
                  capacity={chosenSlot.capacity}
                  pending={metrics.units}
                  title={chosenSlot.label}
                />
              </div>
            ) : null}
          </aside>
        </form>

        <section className="mt-16">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="font-display text-4xl">Abonnements en cours</h2>
            <Link to="/cuisine" className="text-moss underline decoration-sage underline-offset-4">
              Tableau de cuisine
            </Link>
          </div>
          <p className="mt-2 max-w-2xl text-muted">
            Pause, échange de bocal, bascule de granola : tout se fige à la date limite de la prochaine fournée.
          </p>
          {subError ? <p className="mt-4 text-berry" role="alert">{subError}</p> : null}
          <div className="mt-6 grid gap-4">
            {desk.subscriptions.map((sub) => (
              <SubscriptionCard
                key={sub.code}
                sub={sub}
                products={desk.products}
                pending={subPending}
                onMutate={onMutate}
              />
            ))}
          </div>
        </section>
      </div>
    </Shell>
  );
}

function Meter({ label, value, max, unit }: { label: string; value: number; max: number; unit?: string }) {
  const ratio = max === 0 ? 0 : Math.min(1, value / max);
  const over = value > max;
  return (
    <div>
      <div className="flex justify-between text-sm">
        <span>{label}</span>
        <span className={cn("tabular-nums", over ? "text-berry" : "text-muted")}>
          {value}
          {unit ? ` ${unit}` : ""} / {max}
          {unit ? ` ${unit}` : ""}
        </span>
      </div>
      <div className="mt-1 h-2 bg-parchment">
        <div className={cn("h-full", over ? "bg-strawberry" : "bg-moss")} style={{ width: `${ratio * 100}%` }} />
      </div>
    </div>
  );
}

function SubscriptionCard({
  sub,
  products,
  pending,
  onMutate,
}: {
  sub: SubscriptionView;
  products: CatalogProduct[];
  pending: string | null;
  onMutate: (code: string, action: "pause" | "reprendre" | "echanger", fromId?: string, toId?: string) => void;
}) {
  const jar = sub.lines.find((line) => isJarProduct(line.productId));
  const granola = sub.lines.find((line) => isGranola(line.productId));
  const granolaNext = granola ? granolaAlternative(granola.productId, sub.excludeNuts) : null;
  const jarOptions = jar ? jarAlternatives(jar.productId, sub.excludeNuts) : [];
  const busy = pending?.startsWith(sub.code) ?? false;

  return (
    <article className="border border-sage/50 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-3xl tabular-nums">{sub.code}</h3>
        <p className="text-sm text-muted">
          {sub.cadence === "mensuelle" ? "Mensuel" : "Bimensuel"} · {sub.status === "pause" ? "en pause" : sub.status === "active" ? "actif" : "arrêté"}
        </p>
      </div>
      <p className="mt-1 text-sm text-muted">
        {sizeById(sub.sizeId).name}
        {sub.dogLabel ? ` · ${sub.dogLabel}` : ""}
        {sub.excludeNuts ? " · sans noix" : ""}
        {" · "}
        {sub.slotLabel}, semaine du {formatDate(sub.weekStart)}
      </p>
      <ul className="mt-3 text-sm">
        {sub.lines.map((line) => (
          <li key={line.productId}>
            {line.name} <span className="tabular-nums text-muted">× {line.qty}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm text-muted">
        {sub.mutable
          ? `Modifiable jusqu'au ${formatDateTime(sub.prepDeadline)}.`
          : "Date limite passée : le coffret est figé."}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {sub.status === "pause" ? (
          <button type="button" className="btn btn-moss" disabled={!sub.mutable || busy} onClick={() => onMutate(sub.code, "reprendre")}>
            Reprendre
          </button>
        ) : (
          <button type="button" className="btn btn-ghost" disabled={!sub.mutable || busy} onClick={() => onMutate(sub.code, "pause")}>
            Mettre en pause
          </button>
        )}
        {jar && jarOptions.length > 0 ? (
          <label className="text-sm">
            <span className="sr-only">Échanger le bocal</span>
            <select
              className="field"
              disabled={!sub.mutable || busy}
              value=""
              onChange={(event) => {
                if (!event.target.value) return;
                onMutate(sub.code, "echanger", jar.productId, event.target.value);
              }}
            >
              <option value="">Échanger le bocal…</option>
              {jarOptions.map((id) => {
                const product = products.find((item) => item.id === id);
                return (
                  <option key={id} value={id}>
                    {product?.name ?? id}
                  </option>
                );
              })}
            </select>
          </label>
        ) : null}
        {granola && granolaNext ? (
          <button
            type="button"
            className="btn btn-ghost"
            disabled={!sub.mutable || busy}
            onClick={() => onMutate(sub.code, "echanger", granola.productId, granolaNext)}
          >
            {granolaNext === "granola-cacao" ? "Passer au granola sans noix" : "Revenir au granola aux noix"}
          </button>
        ) : null}
      </div>
    </article>
  );
}

function toFicheLines(lines: DraftLine[], products: CatalogProduct[]): CoffretLine[] {
  return lines.flatMap((line) => {
    const product = products.find((item) => item.id === line.productId);
    if (!product) return [];
    return [{
      productId: product.id,
      name: product.name,
      qty: line.qty,
      unitCents: product.priceCents,
      weightG: product.weightG,
      pack: product.pack,
      universe: product.universe,
      categoryId: product.categoryId,
      containsNuts: product.containsNuts,
      containsHoney: product.containsHoney,
      containsMeat: product.containsMeat,
      places: placesFor(product.pack),
    }];
  });
}
