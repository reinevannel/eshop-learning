/**
 * Réservations de coffrets et abonnements.
 * Le verrou de fournée vit dans reserve_coffret / mutate_abonnement (FOR UPDATE).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import type { CatalogProduct, Pack, Universe } from "@/lib/boutique/types";

import type {
  BakeSlotView,
  BoxOrderView,
  BoxSizeId,
  BoxStatus,
  Cadence,
  CoffretDesk,
  CoffretLine,
  DraftLine,
  ProductionSheet,
  ReserveResult,
  SubscriptionStatus,
  SubscriptionView,
} from "./types";

const reserveSchema = z.object({
  idempotencyKey: z.string().regex(/^[0-9a-fA-F-]{8,80}$/),
  slotId: z.string().min(1).max(40),
  sizeId: z.enum(["gouter", "decouverte", "duo"]),
  mode: z.enum(["unique", "mensuelle", "bimensuelle"]),
  excludeNuts: z.boolean(),
  blockHoney: z.boolean(),
  dogLabel: z.string().max(40),
  lines: z
    .array(
      z.object({
        productId: z.string().min(1).max(80),
        qty: z.number().int().min(1).max(6),
      }),
    )
    .min(1)
    .max(8),
});

const mutateSchema = z.object({
  code: z.string().min(3).max(40),
  action: z.enum(["pause", "reprendre", "echanger"]),
  fromId: z.string().max(80).optional(),
  toId: z.string().max(80).optional(),
});

const codeSchema = z.object({
  code: z.string().min(1).max(40),
});

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;

export type Action<T> = { ok: true; data: T } | { ok: false; message: string };

export const getCoffretDesk = createServerFn({ method: "GET" }).handler(async (): Promise<CoffretDesk> => {
  const sql = await sqlClient();
  await sql`select ensure_fournees()`;
  const products = await sql<ProductRow>`
    select
      p.id, p.name, p.summary, p.price_cents, p.weight_g, p.pack,
      p.contains_nuts, p.line, p.contains_coconut, p.contains_honey,
      p.contains_egg, p.contains_meat, p.limited, p.image, p.crop,
      c.id as category_id, c.name as category_name, c.universe,
      coalesce((select sum(l.qty_left) from lots l where l.product_id = p.id), 0)::int as qty_left
    from products p
    join categories c on c.id = p.category_id
    order by c.sort, p.name
  `;
  const slots = await loadSlots(sql);
  const orders = await loadOrders(sql, products);
  const subscriptions = await loadSubscriptions(sql, products, slots);
  return {
    products: products.map(mapCatalog),
    slots,
    orders,
    subscriptions,
  };
});

export const getCoffret = createServerFn({ method: "GET" })
  .validator((input: unknown) => codeSchema.parse(input))
  .handler(async ({ data }): Promise<{ order: BoxOrderView; slot: BakeSlotView } | null> => {
    const sql = await sqlClient();
    await sql`select ensure_fournees()`;
    const products = await sql<ProductRow>`
      select
        p.id, p.name, p.summary, p.price_cents, p.weight_g, p.pack,
        p.contains_nuts, p.line, p.contains_coconut, p.contains_honey,
        p.contains_egg, p.contains_meat, p.limited, p.image, p.crop,
        c.id as category_id, c.name as category_name, c.universe,
        0::int as qty_left
      from products p
      join categories c on c.id = p.category_id
    `;
    const slots = await loadSlots(sql);
    const orders = await loadOrders(sql, products);
    const order = orders.find((item) => item.code === data.code);
    const slot = slots.find((item) => item.id === order?.slotId);
    if (!order || !slot) return null;
    return { order, slot };
  });

export const getProduction = createServerFn({ method: "GET" })
  .validator((input: unknown) => z.object({ slotId: z.string().min(1).max(40) }).parse(input))
  .handler(async ({ data }): Promise<ProductionSheet> => {
    const sql = await sqlClient();
    await sql`select ensure_fournees()`;
    const dough = await sql<{ nuts: boolean; grams: number }>`
      select p.contains_nuts as nuts,
             coalesce(sum(rl.grams * (elem->>'qty')::int), 0)::int as grams
      from box_orders b
      cross join lateral jsonb_array_elements(b.lines) elem
      join products p on p.id = elem->>'productId'
      join categories c on c.id = p.category_id
      join recipe_lines rl on rl.product_id = p.id
      where b.slot_id = ${data.slotId}
        and b.status = 'reservee'
        and c.id in ('patisserie', 'chien')
      group by p.contains_nuts
    `;
    const products = await sql<ProdProduct>`
      select p.id, p.name, p.pack, p.contains_nuts, c.universe,
             coalesce(sum((elem->>'qty')::int), 0)::int as qty
      from box_orders b
      cross join lateral jsonb_array_elements(b.lines) elem
      join products p on p.id = elem->>'productId'
      join categories c on c.id = p.category_id
      where b.slot_id = ${data.slotId} and b.status = 'reservee'
      group by p.id, p.name, p.pack, p.contains_nuts, c.universe, c.sort
      order by c.sort, p.name
    `;
    const ingredients = await sql<{ name: string; grams: number }>`
      select i.name, coalesce(sum(rl.grams * (elem->>'qty')::int), 0)::int as grams
      from box_orders b
      cross join lateral jsonb_array_elements(b.lines) elem
      join recipe_lines rl on rl.product_id = elem->>'productId'
      join ingredients i on i.id = rl.ingredient_id
      where b.slot_id = ${data.slotId} and b.status = 'reservee'
      group by i.name
      order by i.name
    `;
    const totals = await sql<{ jars: number; sachets: number }>`
      select coalesce(sum(jar_count), 0)::int as jars,
             coalesce(sum(sachet_count), 0)::int as sachets
      from box_orders
      where slot_id = ${data.slotId} and status = 'reservee'
    `;
    let doughNutG = 0;
    let doughPlainG = 0;
    for (const row of dough) {
      if (flag(row.nuts)) doughNutG += num(row.grams);
      else doughPlainG += num(row.grams);
    }
    const freshPieces = products
      .filter((row) => row.pack === "frais" || row.pack === "sous_vide")
      .reduce((sum, row) => sum + num(row.qty), 0);
    return {
      doughG: doughNutG + doughPlainG,
      doughNutG,
      doughPlainG,
      jars: num(totals[0]?.jars),
      sachets: num(totals[0]?.sachets),
      freshPieces,
      products: products.map((row) => ({
        id: row.id,
        name: row.name,
        qty: num(row.qty),
        pack: asPack(row.pack),
        containsNuts: flag(row.contains_nuts),
        universe: asUniverse(row.universe),
      })),
      ingredients: ingredients.map((row) => ({ name: row.name, grams: num(row.grams) })),
    };
  });

export const reserveCoffret = createServerFn({ method: "POST" })
  .validator((input: unknown) => reserveSchema.parse(input))
  .handler(async ({ data }): Promise<Action<ReserveResult>> => {
    try {
      const sql = await sqlClient();
      const payload = JSON.stringify(normalizeLines(data.lines));
      const rows = await sql<{ result: unknown }>`
        select reserve_coffret(
          ${data.idempotencyKey},
          ${data.slotId},
          ${data.sizeId},
          ${payload}::jsonb,
          ${data.mode},
          ${data.dogLabel.trim()},
          ${data.excludeNuts},
          ${data.blockHoney}
        ) as result
      `;
      return { ok: true, data: parseReserve(rows[0]?.result) };
    } catch (error) {
      return { ok: false, message: cleanError(error, "La réservation n'a pas abouti.") };
    }
  });

export const mutateSubscription = createServerFn({ method: "POST" })
  .validator((input: unknown) => mutateSchema.parse(input))
  .handler(async ({ data }): Promise<Action<{ code: string }>> => {
    try {
      const sql = await sqlClient();
      const rows = await sql<{ result: unknown }>`
        select mutate_abonnement(
          ${data.code},
          ${data.action},
          ${data.fromId ?? ""},
          ${data.toId ?? ""}
        ) as result
      `;
      const record = asRecord(rows[0]?.result);
      return { ok: true, data: { code: String(record.code ?? data.code) } };
    } catch (error) {
      return { ok: false, message: cleanError(error, "L'abonnement n'a pas pu être modifié.") };
    }
  });

async function sqlClient(): Promise<Sql> {
  const { getSql } = await import("@/lib/db");
  return getSql();
}

async function loadSlots(sql: Sql): Promise<BakeSlotView[]> {
  const rows = await sql<SlotRow>`
    select
      id, week_start, label, capacity, note,
      to_char(prep_deadline at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as prep_deadline,
      (prep_deadline < now()) as closed,
      coalesce((select sum(units) from box_orders b where b.slot_id = bake_slots.id and b.status = 'reservee'), 0)::int as used
    from bake_slots
    order by week_start
  `;
  return rows.map((row) => ({
    id: row.id,
    weekStart: String(row.week_start).slice(0, 10),
    label: row.label,
    capacity: num(row.capacity),
    used: num(row.used),
    prepDeadline: row.prep_deadline,
    note: row.note,
    closed: flag(row.closed),
  }));
}

async function loadOrders(sql: Sql, products: ProductRow[]): Promise<BoxOrderView[]> {
  const rows = await sql<OrderRow>`
    select
      b.code, b.slot_id, b.size_id, b.lines, b.units, b.weight_g, b.jar_count, b.sachet_count,
      b.total_cents, b.dog_label, b.exclude_nuts, b.status,
      to_char(b.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as created_at,
      s.code as subscription_code
    from box_orders b
    left join subscriptions s on s.id = b.subscription_id
    order by b.created_at desc, b.code
  `;
  return rows.map((row) => ({
    code: row.code,
    slotId: row.slot_id,
    sizeId: asSize(row.size_id),
    lines: enrich(parseLines(row.lines), products),
    units: num(row.units),
    weightG: num(row.weight_g),
    jarCount: num(row.jar_count),
    sachetCount: num(row.sachet_count),
    totalCents: num(row.total_cents),
    dogLabel: row.dog_label,
    excludeNuts: flag(row.exclude_nuts),
    status: asBoxStatus(row.status),
    subscriptionCode: row.subscription_code,
    createdAt: row.created_at,
  }));
}

async function loadSubscriptions(
  sql: Sql,
  products: ProductRow[],
  slots: BakeSlotView[],
): Promise<SubscriptionView[]> {
  const rows = await sql<SubRow>`
    select code, cadence, status, size_id, lines, dog_label, exclude_nuts, next_slot_id
    from subscriptions
    order by code
  `;
  return rows.map((row) => {
    const slot = slots.find((item) => item.id === row.next_slot_id);
    const status = asSubStatus(row.status);
    return {
      code: row.code,
      cadence: row.cadence === "bimensuelle" ? "bimensuelle" : "mensuelle",
      status,
      sizeId: asSize(row.size_id),
      lines: enrich(parseLines(row.lines), products),
      dogLabel: row.dog_label,
      excludeNuts: flag(row.exclude_nuts),
      slotId: row.next_slot_id,
      slotLabel: slot?.label ?? "",
      weekStart: slot?.weekStart ?? "",
      prepDeadline: slot?.prepDeadline ?? "",
      mutable: status !== "arretee" && slot != null && !slot.closed,
    };
  });
}

function enrich(lines: DraftLine[], products: ProductRow[]): CoffretLine[] {
  const byId = new Map(products.map((row) => [row.id, row]));
  return lines.flatMap((line) => {
    const row = byId.get(line.productId);
    if (!row) return [];
    const pack = asPack(row.pack);
    return [{
      productId: row.id,
      name: row.name,
      qty: line.qty,
      unitCents: num(row.price_cents),
      weightG: num(row.weight_g),
      pack,
      universe: asUniverse(row.universe),
      categoryId: row.category_id,
      containsNuts: flag(row.contains_nuts),
      containsHoney: flag(row.contains_honey),
      containsMeat: flag(row.contains_meat),
      places: pack === "sachet" ? 1 : 2,
    }];
  });
}

function normalizeLines(lines: DraftLine[]) {
  const map = new Map<string, number>();
  for (const line of lines) map.set(line.productId, (map.get(line.productId) ?? 0) + line.qty);
  return [...map.entries()]
    .map(([productId, qty]) => ({ productId, qty }))
    .sort((a, b) => a.productId.localeCompare(b.productId));
}

function parseLines(value: unknown): DraftLine[] {
  const parsed = typeof value === "string" ? JSON.parse(value) : value;
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((item) => {
    const record = asRecord(item);
    const productId = String(record.productId ?? "");
    const qty = num(record.qty);
    if (!productId || qty < 1) return [];
    return [{ productId, qty }];
  });
}

function parseReserve(value: unknown): ReserveResult {
  const record = asRecord(value);
  return {
    code: String(record.code ?? ""),
    replayed: record.replayed === true,
    subscriptionCode: record.subscriptionCode == null ? null : String(record.subscriptionCode),
    slotId: String(record.slotId ?? ""),
    units: num(record.units),
    used: num(record.used),
    capacity: num(record.capacity),
  };
}

function mapCatalog(row: ProductRow): CatalogProduct {
  return {
    id: row.id,
    name: row.name,
    summary: row.summary,
    priceCents: num(row.price_cents),
    weightG: num(row.weight_g),
    pack: asPack(row.pack),
    containsNuts: flag(row.contains_nuts),
    line: row.line === "partagee" ? "partagee" : "dediee",
    containsCoconut: flag(row.contains_coconut),
    containsHoney: flag(row.contains_honey),
    containsEgg: flag(row.contains_egg),
    containsMeat: flag(row.contains_meat),
    limited: flag(row.limited),
    image: row.image,
    crop: row.crop === "left" || row.crop === "right" || row.crop === "top" || row.crop === "bottom" ? row.crop : "center",
    categoryId: row.category_id,
    categoryName: row.category_name,
    universe: asUniverse(row.universe),
    qtyLeft: num(row.qty_left),
  };
}

type ProductRow = {
  id: string;
  name: string;
  summary: string;
  price_cents: number;
  weight_g: number;
  pack: string;
  contains_nuts: boolean;
  line: string;
  contains_coconut: boolean;
  contains_honey: boolean;
  contains_egg: boolean;
  contains_meat: boolean;
  limited: boolean;
  image: string;
  crop: string;
  category_id: string;
  category_name: string;
  universe: string;
  qty_left: number;
};
type SlotRow = {
  id: string;
  week_start: string;
  label: string;
  capacity: number;
  note: string;
  prep_deadline: string;
  closed: boolean;
  used: number;
};
type OrderRow = {
  code: string;
  slot_id: string;
  size_id: string;
  lines: unknown;
  units: number;
  weight_g: number;
  jar_count: number;
  sachet_count: number;
  total_cents: number;
  dog_label: string;
  exclude_nuts: boolean;
  status: string;
  created_at: string;
  subscription_code: string | null;
};
type SubRow = {
  code: string;
  cadence: string;
  status: string;
  size_id: string;
  lines: unknown;
  dog_label: string;
  exclude_nuts: boolean;
  next_slot_id: string;
};
type ProdProduct = {
  id: string;
  name: string;
  pack: string;
  contains_nuts: boolean;
  universe: string;
  qty: number;
};

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value === "string") return asRecord(JSON.parse(value));
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  return {};
}
function asPack(value: string): Pack {
  if (value === "bocal" || value === "sachet" || value === "frais" || value === "sous_vide") return value;
  return "sachet";
}
function asUniverse(value: string): Universe {
  return value === "chien" ? "chien" : "humain";
}
function asSize(value: string): BoxSizeId {
  if (value === "gouter" || value === "decouverte" || value === "duo") return value;
  return "gouter";
}
function asBoxStatus(value: string): BoxStatus {
  if (value === "pause" || value === "annulee" || value === "reservee") return value;
  return "reservee";
}
function asSubStatus(value: string): SubscriptionStatus {
  if (value === "pause" || value === "arretee" || value === "active") return value;
  return "active";
}
function flag(value: unknown): boolean {
  return value === true || value === "t" || value === "true" || value === 1;
}
function num(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}
function cleanError(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : fallback;
  const line = raw.split("\n")[0]?.replace(/^(error|ERROR):\s*/i, "").trim();
  return line || fallback;
}

export type { Cadence };
