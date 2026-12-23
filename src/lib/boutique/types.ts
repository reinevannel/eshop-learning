/** Formes partagées entre les pages et les fonctions serveur. Pas de SQL ici. */

export type Universe = "humain" | "chien";
export type Pack = "bocal" | "sachet" | "frais" | "sous_vide";
export type LineKind = "dediee" | "partagee";
export type DateKind = "ddm" | "dlc";
export type Crop = "center" | "left" | "right" | "top" | "bottom";

export type Category = {
  id: string;
  name: string;
  universe: Universe;
  blurb: string;
};

export type CatalogProduct = {
  id: string;
  name: string;
  summary: string;
  priceCents: number;
  weightG: number;
  pack: Pack;
  containsNuts: boolean;
  line: LineKind;
  containsCoconut: boolean;
  containsHoney: boolean;
  containsEgg: boolean;
  containsMeat: boolean;
  limited: boolean;
  image: string;
  crop: Crop;
  categoryId: string;
  categoryName: string;
  universe: Universe;
  qtyLeft: number;
};

export type RecipeLine = {
  ingredientId: string;
  name: string;
  stockG: number;
  grams: number;
  role: string;
};

export type LotView = {
  code: string;
  madeOn: string;
  bestBefore: string;
  dateKind: DateKind;
  qtyInitial: number;
  qtyLeft: number;
  note: string;
};

export type ProductDetail = CatalogProduct & {
  story: string;
  recipe: RecipeLine[];
  lots: LotView[];
};

export type ShopSearch = {
  univers?: Universe;
  noix?: "avec" | "sans";
  ligne?: LineKind;
  gamme?: string;
  q?: string;
  hors?: string;
};

export type Parcel = {
  key: string;
  title: string;
  universe: Universe;
  climate: "ambiant" | "frais";
  weightG: number;
  jarCradles: number;
  notes: string[];
  lines: { name: string; qty: number }[];
};

export type OrderLineView = {
  productId: string;
  name: string;
  lotCode: string;
  qty: number;
  unitCents: number;
  universe: Universe;
  pack: Pack;
};

export type OrderView = {
  code: string;
  createdAt: string;
  totalCents: number;
  lines: OrderLineView[];
  parcels: Parcel[];
};

export type PlacedOrder = OrderView & { replayed: boolean };

export type IngredientView = {
  id: string;
  name: string;
  stockG: number;
  note: string;
  usedIn: { productId: string; productName: string; grams: number }[];
};

export type RecipeAvailability = {
  id: string;
  name: string;
  universe: Universe;
  containsMeat: boolean;
  canMake: number;
  qtyLeft: number;
};

export type LotRow = LotView & { productName: string };

export type OrderSummary = {
  code: string;
  createdAt: string;
  totalCents: number;
  pieces: number;
};

export type AtelierSnapshot = {
  ingredients: IngredientView[];
  recipes: RecipeAvailability[];
  lots: LotRow[];
  orders: OrderSummary[];
};

export type Action<T> = { ok: true; data: T } | { ok: false; message: string };
