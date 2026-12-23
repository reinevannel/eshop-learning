/**
 * Fonctions serveur de la boutique.
 *
 * Dans Next.js, ce fichier serait des Server Actions ("use server").
 * `createServerFn` joue le même rôle : le handler, et donc le SQL,
 * reste sur le serveur. Le navigateur ne reçoit que du JSON.
 *
 * Les requêtes sont enchaînées. La base de prévisualisation n'a qu'une
 * connexion : un Promise.all ici peut la faire échouer.
 *
 * `placeOrder` est le point qu'un webhook Stripe idempotent appellerait
 * (clé = event.id). Il n'y a pas de clé Stripe dans ce projet : le bouton
 * de commande appelle cette fonction directement, sans encaissement.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { planParcels } from "./packaging";
import type {
  Action,
  AtelierSnapshot,
  CatalogProduct,
  Category,
  Crop,
  DateKind,
  IngredientView,
  LineKind,
  LotRow,
  LotView,
  OrderLineView,
  OrderSummary,
  OrderView,
  Pack,
  PlacedOrder,
  ProductDetail,
  RecipeAvailability,
  RecipeLine,
  Universe,
} from "./types";

const orderSchema = z.object({
  idempotencyKey: z.string().regex(/^[0-9a-fA-F-]{8,80}$/),
  lines: z
    .array(
      z.object({
        productId: z.string().min(1).max(80),
        qty: z.number().int().min(1).max(24),
      }),
    )
    .min(1)
    .max(20),
});

const slugSchema = z.object({
  slug: z.string().min(1).max(80),
});

const batchSchema = z.object({
  productId: z.string().min(1).max(80),
  qty: z.number().int().min(1).max(80),
  madeOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  bestBefore: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dateKind: z.enum(["ddm", "dlc"]),
  note: z.string().max(280).optional(),
});

const stockSchema = z.object({
  ingredientId: z.string().min(1).max(40),
  delta: z.number().int().min(-5000).max(5000),
});

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;

export const listCatalog = createServerFn({ method: "GET" }).handler(async () => {
  const sql = await sqlClient();
  const categories = await sql<CategoryRow>`
    select id, name, universe, blurb
    from categories
    order by sort
  `;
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
  return {
    categories: categories.map(mapCategory),
    products: products.map((row) => mapProduct(row)),
  };
});

export const getProduct = createServerFn({ method: "GET" })
  .validator((input: unknown) => slugSchema.parse(input))
  .handler(async ({ data }): Promise<ProductDetail | null> => {
    const sql = await sqlClient();
    const rows = await sql<ProductRow & { story: string }>`
      select
        p.id, p.name, p.summary, p.story, p.price_cents, p.weight_g, p.pack,
        p.contains_nuts, p.line, p.contains_coconut, p.contains_honey,
        p.contains_egg, p.contains_meat, p.limited, p.image, p.crop,
        c.id as category_id, c.name as category_name, c.universe,
        coalesce((select sum(l.qty_left) from lots l where l.product_id = p.id), 0)::int as qty_left
      from products p
      join categories c on c.id = p.category_id
      where p.id = ${data.slug}
    `;
    const row = rows[0];
    if (!row) return null;
    const recipe = await sql<RecipeRow>`
      select i.id as ingredient_id, i.name, i.stock_g, rl.grams, rl.role
      from recipe_lines rl
      join ingredients i on i.id = rl.ingredient_id
      where rl.product_id = ${data.slug}
      order by i.name
    `;
    const lots = await sql<LotSql>`
      select code, made_on, best_before, date_kind, qty_initial, qty_left, note
      from lots
      where product_id = ${data.slug}
      order by best_before, made_on, code
    `;
    return {
      ...mapProduct(row),
      story: row.story,
      recipe: recipe.map(mapRecipe),
      lots: lots.map(mapLot),
    };
  });

export const getOrder = createServerFn({ method: "GET" })
  .validator((input: unknown) => slugSchema.parse(input))
  .handler(async ({ data }): Promise<OrderView | null> => {
    const sql = await sqlClient();
    const orders = await sql<OrderSql>`
      select
        code,
        to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as created_at,
        total_cents,
        packaging
      from orders
      where code = ${data.slug}
    `;
    const order = orders[0];
    if (!order) return null;
    const idRows = await sql<{ id: string }>`select id from orders where code = ${data.slug}`;
    const lines = await sql<LineSql>`
      select product_id, product_name, lot_code, qty, unit_cents, universe, pack
      from order_lines
      where order_id = ${idRows[0]?.id ?? ""}
      order by id
    `;
    return {
      code: order.code,
      createdAt: order.created_at,
      totalCents: num(order.total_cents),
      lines: lines.map(mapLine),
      parcels: asParcels(order.packaging),
    };
  });

export const getAtelier = createServerFn({ method: "GET" }).handler(async (): Promise<AtelierSnapshot> => {
  const sql = await sqlClient();
  const ingredientRows = await sql<IngredientSql>`
    select i.id, i.name, i.stock_g, i.note, rl.product_id, rl.grams, p.name as product_name
    from ingredients i
    left join recipe_lines rl on rl.ingredient_id = i.id
    left join products p on p.id = rl.product_id
    order by i.name, p.name
  `;
  const recipes = await sql<RecipeSql>`
    select p.id, p.name, p.contains_meat, c.universe,
      min(floor(i.stock_g::numeric / rl.grams))::int as can_make,
      coalesce((select sum(l.qty_left) from lots l where l.product_id = p.id), 0)::int as qty_left
    from products p
    join categories c on c.id = p.category_id
    join recipe_lines rl on rl.product_id = p.id
    join ingredients i on i.id = rl.ingredient_id
    group by p.id, p.name, p.contains_meat, c.universe, c.sort
    order by c.sort, p.name
  `;
  const lots = await sql<LotListSql>`
    select l.code, l.made_on, l.best_before, l.date_kind, l.qty_initial, l.qty_left, l.note, p.name as product_name
    from lots l
    join products p on p.id = l.product_id
    order by l.made_on desc, l.code desc
  `;
  const orders = await sql<OrderListSql>`
    select
      o.code,
      to_char(o.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as created_at,
      o.total_cents,
      coalesce((select sum(ol.qty) from order_lines ol where ol.order_id = o.id), 0)::int as pieces
    from orders o
    order by o.created_at desc
    limit 8
  `;
  return {
    ingredients: foldIngredients(ingredientRows),
    recipes: recipes.map(mapRecipeAvailability),
    lots: lots.map((row) => ({ ...mapLot(row), productName: row.product_name })),
    orders: orders.map(mapOrderSummary),
  };
});

export const placeOrder = createServerFn({ method: "POST" })
  .validator((input: unknown) => orderSchema.parse(input))
  .handler(async ({ data }): Promise<Action<PlacedOrder>> => {
    try {
      const sql = await sqlClient();
      const merged = mergeLines(data.lines);
      const products = await sql<ProductRow>`
        select
          p.id, p.name, p.summary, p.price_cents, p.weight_g, p.pack,
          p.contains_nuts, p.line, p.contains_coconut, p.contains_honey,
          p.contains_egg, p.contains_meat, p.limited, p.image, p.crop,
          c.id as category_id, c.name as category_name, c.universe,
          coalesce((select sum(l.qty_left) from lots l where l.product_id = p.id), 0)::int as qty_left
        from products p
        join categories c on c.id = p.category_id
      `;
      const byId = new Map(products.map((row) => [row.id, mapProduct(row)]));
      const packLines = [];
      for (const line of merged) {
        const product = byId.get(line.productId);
        if (!product) return { ok: false, message: "Un produit du panier n'est plus au registre." };
        packLines.push({
          name: product.name,
          qty: line.qty,
          universe: product.universe,
          pack: product.pack,
          weightG: product.weightG,
        });
      }
      const parcels = planParcels(packLines);
      const payload = JSON.stringify(merged);
      const { createHash } = await import("node:crypto");
      const hash = createHash("sha256").update(payload).digest("hex");
      const rows = await sql<{ result: unknown }>`
        select place_order(
          ${data.idempotencyKey},
          ${hash},
          ${payload}::jsonb,
          ${JSON.stringify(parcels)}::jsonb
        ) as result
      `;
      return { ok: true, data: parsePlaced(rows[0]?.result) };
    } catch (error) {
      return { ok: false, message: cleanError(error, "La commande n'a pas pu être enregistrée.") };
    }
  });

export const launchBatch = createServerFn({ method: "POST" })
  .validator((input: unknown) => batchSchema.parse(input))
  .handler(async ({ data }): Promise<Action<{ code: string; product: string; qty: number }>> => {
    try {
      const sql = await sqlClient();
      const rows = await sql<{ result: unknown }>`
        select launch_batch(
          ${data.productId},
          ${data.qty},
          ${data.madeOn}::date,
          ${data.bestBefore}::date,
          ${data.dateKind},
          ${data.note?.trim() ?? ""}
        ) as result
      `;
      const result = asRecord(rows[0]?.result);
      return {
        ok: true,
        data: {
          code: String(result.code ?? ""),
          product: String(result.product ?? ""),
          qty: num(result.qty),
        },
      };
    } catch (error) {
      return { ok: false, message: cleanError(error, "La fournée n'a pas pu être lancée.") };
    }
  });

export const adjustStock = createServerFn({ method: "POST" })
  .validator((input: unknown) => stockSchema.parse(input))
  .handler(async ({ data }): Promise<Action<{ name: string; stockG: number }>> => {
    if (data.delta === 0) return { ok: false, message: "Indiquer un mouvement non nul." };
    try {
      const sql = await sqlClient();
      const updated = await sql<{ name: string; stock_g: number }>`
        update ingredients
        set stock_g = stock_g + ${data.delta}
        where id = ${data.ingredientId}
          and stock_g + ${data.delta} between 0 and 20000
        returning name, stock_g
      `;
      const row = updated[0];
      if (row) return { ok: true, data: { name: row.name, stockG: num(row.stock_g) } };
      const known = await sql<{ id: string }>`select id from ingredients where id = ${data.ingredientId}`;
      if (!known[0]) return { ok: false, message: "Ingrédient inconnu." };
      return { ok: false, message: "Ce mouvement sortirait le stock de la plage autorisée (0 à 20 000 g)." };
    } catch (error) {
      return { ok: false, message: cleanError(error, "Le stock n'a pas bougé.") };
    }
  });

async function sqlClient(): Promise<Sql> {
  const { getSql } = await import("@/lib/db");
  return getSql();
}

function mergeLines(lines: { productId: string; qty: number }[]) {
  const map = new Map<string, number>();
  for (const line of lines) map.set(line.productId, (map.get(line.productId) ?? 0) + line.qty);
  return [...map.entries()]
    .map(([productId, qty]) => ({ productId, qty }))
    .sort((a, b) => a.productId.localeCompare(b.productId));
}

type CategoryRow = { id: string; name: string; universe: string; blurb: string };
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
type RecipeRow = { ingredient_id: string; name: string; stock_g: number; grams: number; role: string };
type LotSql = {
  code: string;
  made_on: string;
  best_before: string;
  date_kind: string;
  qty_initial: number;
  qty_left: number;
  note: string;
};
type LineSql = {
  product_id: string;
  product_name: string;
  lot_code: string;
  qty: number;
  unit_cents: number;
  universe: string;
  pack: string;
};
type OrderSql = { code: string; created_at: string; total_cents: number; packaging: unknown };
type IngredientSql = {
  id: string;
  name: string;
  stock_g: number;
  note: string;
  product_id: string | null;
  grams: number | null;
  product_name: string | null;
};
type RecipeSql = {
  id: string;
  name: string;
  contains_meat: boolean;
  universe: string;
  can_make: number;
  qty_left: number;
};
type LotListSql = LotSql & { product_name: string };
type OrderListSql = { code: string; created_at: string; total_cents: number; pieces: number };

function mapCategory(row: CategoryRow): Category {
  return { id: row.id, name: row.name, universe: asUniverse(row.universe), blurb: row.blurb };
}

function mapProduct(row: ProductRow): CatalogProduct {
  return {
    id: row.id,
    name: row.name,
    summary: row.summary,
    priceCents: num(row.price_cents),
    weightG: num(row.weight_g),
    pack: asPack(row.pack),
    containsNuts: flag(row.contains_nuts),
    line: asLine(row.line),
    containsCoconut: flag(row.contains_coconut),
    containsHoney: flag(row.contains_honey),
    containsEgg: flag(row.contains_egg),
    containsMeat: flag(row.contains_meat),
    limited: flag(row.limited),
    image: row.image,
    crop: asCrop(row.crop),
    categoryId: row.category_id,
    categoryName: row.category_name,
    universe: asUniverse(row.universe),
    qtyLeft: num(row.qty_left),
  };
}

function mapRecipe(row: RecipeRow): RecipeLine {
  return {
    ingredientId: row.ingredient_id,
    name: row.name,
    stockG: num(row.stock_g),
    grams: num(row.grams),
    role: row.role,
  };
}

function mapLot(row: LotSql): LotView {
  return {
    code: row.code,
    madeOn: String(row.made_on).slice(0, 10),
    bestBefore: String(row.best_before).slice(0, 10),
    dateKind: asDateKind(row.date_kind),
    qtyInitial: num(row.qty_initial),
    qtyLeft: num(row.qty_left),
    note: row.note,
  };
}

function mapLine(row: LineSql): OrderLineView {
  return {
    productId: row.product_id,
    name: row.product_name,
    lotCode: row.lot_code,
    qty: num(row.qty),
    unitCents: num(row.unit_cents),
    universe: asUniverse(row.universe),
    pack: asPack(row.pack),
  };
}

function mapRecipeAvailability(row: RecipeSql): RecipeAvailability {
  return {
    id: row.id,
    name: row.name,
    universe: asUniverse(row.universe),
    containsMeat: flag(row.contains_meat),
    canMake: num(row.can_make),
    qtyLeft: num(row.qty_left),
  };
}

function mapOrderSummary(row: OrderListSql): OrderSummary {
  return {
    code: row.code,
    createdAt: row.created_at,
    totalCents: num(row.total_cents),
    pieces: num(row.pieces),
  };
}

function foldIngredients(rows: IngredientSql[]): IngredientView[] {
  const map = new Map<string, IngredientView>();
  for (const row of rows) {
    const current = map.get(row.id) ?? {
      id: row.id,
      name: row.name,
      stockG: num(row.stock_g),
      note: row.note,
      usedIn: [],
    };
    if (row.product_id && row.product_name && row.grams != null) {
      current.usedIn.push({
        productId: row.product_id,
        productName: row.product_name,
        grams: num(row.grams),
      });
    }
    map.set(row.id, current);
  }
  return [...map.values()];
}

function parsePlaced(value: unknown): PlacedOrder {
  const record = asRecord(value);
  const linesRaw = Array.isArray(record.lines) ? record.lines : [];
  const lines: OrderLineView[] = linesRaw.map((line) => {
    const item = asRecord(line);
    return {
      productId: String(item.productId ?? ""),
      name: String(item.name ?? ""),
      lotCode: String(item.lotCode ?? ""),
      qty: num(item.qty),
      unitCents: num(item.unitCents),
      universe: asUniverse(String(item.universe ?? "")),
      pack: asPack(String(item.pack ?? "")),
    };
  });
  return {
    code: String(record.code ?? ""),
    createdAt: String(record.createdAt ?? ""),
    totalCents: num(record.totalCents),
    replayed: record.replayed === true,
    lines,
    parcels: asParcels(record.packaging),
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value === "string") return asRecord(JSON.parse(value));
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  return {};
}

function asParcels(value: unknown): OrderView["parcels"] {
  const parsed = typeof value === "string" ? JSON.parse(value) : value;
  return Array.isArray(parsed) ? (parsed as OrderView["parcels"]) : [];
}

function asUniverse(value: string): Universe {
  if (value === "humain" || value === "chien") return value;
  throw new Error(`Univers inconnu : ${value}`);
}
function asPack(value: string): Pack {
  if (value === "bocal" || value === "sachet" || value === "frais" || value === "sous_vide") return value;
  throw new Error(`Emballage inconnu : ${value}`);
}
function asLine(value: string): LineKind {
  if (value === "dediee" || value === "partagee") return value;
  throw new Error(`Ligne inconnue : ${value}`);
}
function asCrop(value: string): Crop {
  if (value === "center" || value === "left" || value === "right" || value === "top" || value === "bottom") return value;
  return "center";
}
function asDateKind(value: string): DateKind {
  return value === "dlc" ? "dlc" : "ddm";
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
