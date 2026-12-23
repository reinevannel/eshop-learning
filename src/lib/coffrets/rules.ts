/**
 * Règles de composition, miroir de assert_coffret / compose_coffret.
 * Le serveur recalcule. Ici, on n'affiche que l'état vivant du formulaire.
 */
import type { CatalogProduct, Pack } from "@/lib/boutique/types";

import type { BoxSizeId, BoxSpec, DraftLine, GaugeTone, HoneyRule, DogProfile } from "./types";

export const SIZES: BoxSpec[] = [
  {
    id: "gouter",
    name: "Goûter",
    blurb: "Deux à quatre pièces sucrées, un seul bocal au plus.",
    maxWeightG: 900,
    maxJars: 1,
    minPieces: 2,
    maxPieces: 4,
    humanOnly: true,
    needHerb: false,
    needJar: false,
    needBoth: false,
  },
  {
    id: "decouverte",
    name: "Découverte herbes & bocaux",
    blurb: "Au moins une herbe et un bocal. Trois verres au plus.",
    maxWeightG: 1800,
    maxJars: 3,
    minPieces: 3,
    maxPieces: 6,
    humanOnly: true,
    needHerb: true,
    needJar: true,
    needBoth: false,
  },
  {
    id: "duo",
    name: "Duo Maître & Chien",
    blurb: "Une pièce pour la table et une friandise pour le chien.",
    maxWeightG: 1600,
    maxJars: 2,
    minPieces: 3,
    maxPieces: 6,
    humanOnly: false,
    needHerb: false,
    needJar: false,
    needBoth: true,
  },
];

export const SIZE_PHOTO: Record<BoxSizeId, string> = {
  gouter: "/photos/patisseries.jpg",
  decouverte: "/photos/bocaux.jpg",
  duo: "/photos/biscuits-chien.jpg",
};

export const GAUGE_NAME: Record<GaugeTone, string> = {
  moss: "Machová",
  apricot: "Marhuľový Kvet",
  strawberry: "Lesná Jahoda",
};

export const GAUGE_HINT: Record<GaugeTone, string> = {
  moss: "Encore de la place au four.",
  apricot: "La fournée se remplit.",
  strawberry: "Presque à capacité.",
};

const JARS = new Set(["confiture-fraise", "compote-abricot", "poires-sirop", "confiture-figue-noix"]);
const GRANOLAS = new Set(["granola-noix", "granola-cacao"]);

export function placesFor(pack: Pack): number {
  return pack === "sachet" ? 1 : 2;
}

export function gaugeTone(ratio: number): GaugeTone {
  if (ratio >= 0.85) return "strawberry";
  if (ratio >= 0.55) return "apricot";
  return "moss";
}

export function sizeById(id: string): BoxSpec {
  return SIZES.find((size) => size.id === id) ?? SIZES[0];
}

export type BoxMetrics = {
  units: number;
  weightG: number;
  jarCount: number;
  sachetCount: number;
  totalCents: number;
  pieces: number;
  humanPieces: number;
  dogPieces: number;
  herbPieces: number;
  nutPieces: number;
  honeyDogPieces: number;
  errors: string[];
  warnings: string[];
};

export function evaluateBox(
  size: BoxSpec,
  catalog: CatalogProduct[],
  lines: DraftLine[],
  options: { excludeNuts: boolean; blockHoney: boolean },
): BoxMetrics {
  const byId = new Map(catalog.map((product) => [product.id, product]));
  const metrics: BoxMetrics = {
    units: 0,
    weightG: 0,
    jarCount: 0,
    sachetCount: 0,
    totalCents: 0,
    pieces: 0,
    humanPieces: 0,
    dogPieces: 0,
    herbPieces: 0,
    nutPieces: 0,
    honeyDogPieces: 0,
    errors: [],
    warnings: [],
  };

  for (const line of lines) {
    const product = byId.get(line.productId);
    if (!product || line.qty < 1) continue;
    const places = placesFor(product.pack);
    metrics.units += places * line.qty;
    metrics.weightG += product.weightG * line.qty;
    metrics.totalCents += product.priceCents * line.qty;
    metrics.pieces += line.qty;
    if (product.pack === "bocal") metrics.jarCount += line.qty;
    if (product.pack === "sachet") metrics.sachetCount += line.qty;
    if (product.universe === "humain") metrics.humanPieces += line.qty;
    else metrics.dogPieces += line.qty;
    if (product.categoryId === "herbes") metrics.herbPieces += line.qty;
    if (product.containsNuts) metrics.nutPieces += line.qty;
    if (product.containsHoney && product.universe === "chien") metrics.honeyDogPieces += line.qty;
    if (product.line === "partagee" && options.excludeNuts && !product.containsNuts) {
      metrics.warnings.push(`${product.name} : atelier partagé, traces possibles.`);
    }
  }

  if (lines.length === 0) metrics.errors.push("Le coffret est vide.");
  if (metrics.weightG > size.maxWeightG) metrics.errors.push("Poids maximum dépassé pour ce coffret.");
  if (metrics.jarCount > size.maxJars) metrics.errors.push("Trop de bocaux en verre pour ce coffret.");
  if (lines.length > 0 && metrics.pieces < size.minPieces) metrics.errors.push("Ce coffret n'est pas assez rempli.");
  if (metrics.pieces > size.maxPieces) metrics.errors.push("Ce coffret contient trop de pièces.");
  if (size.humanOnly && metrics.dogPieces > 0) metrics.errors.push("Ce format ne mélange pas les univers.");
  if (size.needHerb && metrics.herbPieces < 1) metrics.errors.push("La découverte demande au moins une herbe.");
  if (size.needJar && metrics.jarCount < 1) metrics.errors.push("La découverte demande au moins un bocal.");
  if (size.needBoth && (metrics.humanPieces < 1 || metrics.dogPieces < 1)) {
    metrics.errors.push("Le duo demande une pièce humaine et une friandise chien.");
  }
  if (options.excludeNuts && metrics.nutPieces > 0) metrics.errors.push("Ce coffret exclut les fruits à coque.");
  if (options.blockHoney && metrics.honeyDogPieces > 0) metrics.errors.push("Le miel est à éviter pour ce chien.");

  return metrics;
}

export function honeyRule(dog: DogProfile | null): HoneyRule {
  if (!dog) return "ok";
  if (dog.ageMonths < 6) return "eviter";
  if (dog.ageMonths < 18 || dog.weightKg < 8) return "limiter";
  return "ok";
}

export function portionAdvice(dog: DogProfile): string {
  const factor = dog.protein === "faible" ? 1.2 : dog.protein === "elevee" ? 2.4 : 2;
  const grams = Math.max(4, Math.min(30, Math.round(dog.weightKg * factor)));
  const days = Math.max(1, Math.round(150 / grams));
  const base = `Environ ${grams} g de friandise par jour pour ${dog.weightKg.toLocaleString("fr-FR")} kg. Un sachet de 150 g couvre à peu près ${days} jour${days > 1 ? "s" : ""}.`;
  if (dog.preference === "calcium") {
    return `${base} Préférence : biscuits calcium, coco et miel.`;
  }
  if (dog.preference === "viande") {
    return `${base} Préférence : biscuits salés à la viande.`;
  }
  return `${base} Les deux familles conviennent.`;
}

export function dogWarnings(dog: DogProfile | null, lines: DraftLine[], catalog: CatalogProduct[]): string[] {
  if (!dog) return [];
  const notes: string[] = [];
  const rule = honeyRule(dog);
  const selected = catalog.filter((product) => lines.some((line) => line.productId === product.id));
  const hasHoneyDog = selected.some((product) => product.universe === "chien" && product.containsHoney);
  const hasMeat = selected.some((product) => product.containsMeat);
  if (rule === "eviter") {
    notes.push(`${dog.name} a moins de 6 mois : le miel est à éviter. Le biscuit calcium en contient 4 g.`);
  } else if (rule === "limiter" && hasHoneyDog) {
    notes.push(`Miel à limiter pour ${dog.name} : un seul sachet calcium dans le coffret, pas plus.`);
  } else if (rule === "limiter") {
    notes.push(`Miel à limiter pour ${dog.name} (âge ou petit gabarit).`);
  }
  if (dog.protein === "faible" && hasMeat) {
    notes.push(`Tolérance protéique faible : limiter le bœuf et l'agneau pour ${dog.name}.`);
  } else if (dog.protein === "faible" && dog.preference === "viande") {
    notes.push("Préférence viande, mais protéines à limiter : rester sur de petites portions salées.");
  }
  return notes;
}

export function jarAlternatives(currentId: string, excludeNuts: boolean): string[] {
  return [...JARS].filter((id) => id !== currentId && (excludeNuts ? id !== "confiture-figue-noix" : true));
}

export function granolaAlternative(currentId: string, excludeNuts: boolean): string | null {
  if (!GRANOLAS.has(currentId)) return null;
  const next = currentId === "granola-noix" ? "granola-cacao" : "granola-noix";
  if (excludeNuts && next === "granola-noix") return null;
  return next;
}

export function isJarProduct(id: string): boolean {
  return JARS.has(id);
}

export function isGranola(id: string): boolean {
  return GRANOLAS.has(id);
}
