import type { CatalogProduct, Pack, Universe } from "@/lib/boutique/types";

export type BoxSizeId = "gouter" | "decouverte" | "duo";
export type Cadence = "unique" | "mensuelle" | "bimensuelle";
export type SubscriptionStatus = "active" | "pause" | "arretee";
export type BoxStatus = "reservee" | "pause" | "annulee";
export type GaugeTone = "moss" | "apricot" | "strawberry";
export type HoneyRule = "ok" | "limiter" | "eviter";
export type Protein = "faible" | "normale" | "elevee";
export type DogPreference = "calcium" | "viande" | "mixte";

export type BoxSpec = {
  id: BoxSizeId;
  name: string;
  blurb: string;
  maxWeightG: number;
  maxJars: number;
  minPieces: number;
  maxPieces: number;
  humanOnly: boolean;
  needHerb: boolean;
  needJar: boolean;
  needBoth: boolean;
};

export type DraftLine = { productId: string; qty: number };

export type CoffretLine = {
  productId: string;
  name: string;
  qty: number;
  unitCents: number;
  weightG: number;
  pack: Pack;
  universe: Universe;
  categoryId: string;
  containsNuts: boolean;
  containsHoney: boolean;
  containsMeat: boolean;
  places: number;
};

export type BakeSlotView = {
  id: string;
  weekStart: string;
  label: string;
  capacity: number;
  used: number;
  prepDeadline: string;
  note: string;
  closed: boolean;
};

export type BoxOrderView = {
  code: string;
  slotId: string;
  sizeId: BoxSizeId;
  lines: CoffretLine[];
  units: number;
  weightG: number;
  jarCount: number;
  sachetCount: number;
  totalCents: number;
  dogLabel: string;
  excludeNuts: boolean;
  status: BoxStatus;
  subscriptionCode: string | null;
  createdAt: string;
};

export type SubscriptionView = {
  code: string;
  cadence: Exclude<Cadence, "unique">;
  status: SubscriptionStatus;
  sizeId: BoxSizeId;
  lines: CoffretLine[];
  dogLabel: string;
  excludeNuts: boolean;
  slotId: string;
  slotLabel: string;
  weekStart: string;
  prepDeadline: string;
  mutable: boolean;
};

export type ProductionSheet = {
  doughG: number;
  doughNutG: number;
  doughPlainG: number;
  jars: number;
  sachets: number;
  freshPieces: number;
  products: {
    id: string;
    name: string;
    qty: number;
    pack: Pack;
    containsNuts: boolean;
    universe: Universe;
  }[];
  ingredients: { name: string; grams: number }[];
};

export type CoffretDesk = {
  products: CatalogProduct[];
  slots: BakeSlotView[];
  orders: BoxOrderView[];
  subscriptions: SubscriptionView[];
};

export type ReserveResult = {
  code: string;
  replayed: boolean;
  subscriptionCode: string | null;
  slotId: string;
  units: number;
  used: number;
  capacity: number;
};

export type DogProfile = {
  id: string;
  name: string;
  weightKg: number;
  ageMonths: number;
  protein: Protein;
  preference: DogPreference;
};
