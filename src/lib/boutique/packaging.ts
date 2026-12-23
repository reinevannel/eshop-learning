/**
 * Colisage — fonction pure, sans base.
 *
 * Le panier l'appelle pour l'aperçu. La commande la rappelle côté serveur :
 * le navigateur ne décide pas de ce qui part dans quel carton.
 *
 * Règles :
 * 1. L'épicerie humaine ne partage jamais un colis avec une friandise chien.
 * 2. Les bocaux voyagent par berceaux de 4, et les sachets humains ne se posent pas dessus.
 * 3. La viande (frais ou sous vide) a son isotherme, à part des biscuits secs du chien.
 */
import type { Pack, Parcel, Universe } from "./types";

export type PackLine = {
  name: string;
  qty: number;
  universe: Universe;
  pack: Pack;
  weightG: number;
};

const JARS_PER_CRADLE = 4;

export function planParcels(items: PackLine[]): Parcel[] {
  const humain: PackLine[] = [];
  const dogDry: PackLine[] = [];
  const dogCold: PackLine[] = [];

  for (const item of items) {
    if (item.qty <= 0) continue;
    if (item.universe === "humain") humain.push(item);
    else if (item.pack === "frais" || item.pack === "sous_vide") dogCold.push(item);
    else dogDry.push(item);
  }

  const parcels: Parcel[] = [];

  if (humain.length > 0) {
    const jars = humain.filter((item) => item.pack === "bocal").reduce((sum, item) => sum + item.qty, 0);
    const cradles = jars === 0 ? 0 : Math.ceil(jars / JARS_PER_CRADLE);
    const notes: string[] = [];
    if (cradles > 0) {
      notes.push(
        `${cradles} berceau${cradles > 1 ? "x" : ""} de verre, ${JARS_PER_CRADLE} bocaux maximum.`,
      );
    }
    if (cradles > 0 && humain.some((item) => item.pack === "sachet")) {
      notes.push("Sachets dans une pochette à part : ne rien poser sur les bocaux.");
    }
    if (cradles === 0) notes.push("Carton sec, sans calage verre.");
    parcels.push(build("humain-ambiant", "Colis épicerie", "humain", "ambiant", humain, cradles, notes));
  }

  if (dogDry.length > 0) {
    parcels.push(
      build("chien-sec", "Colis friandises sèches", "chien", "ambiant", dogDry, 0, [
        "Séparé de l'épicerie humaine, même si les cartons voyagent ensemble.",
      ]),
    );
  }

  if (dogCold.length > 0) {
    const notes = [
      "Isotherme et pain de froid. Jamais avec le verre, jamais avec les sachets secs.",
    ];
    if (dogCold.some((item) => item.pack === "sous_vide")) {
      notes.push("Le sous-vide reste une denrée à DLC : il voyage au frais.");
    }
    parcels.push(build("chien-frais", "Colis viande au frais", "chien", "frais", dogCold, 0, notes));
  }

  return parcels;
}

function build(
  key: string,
  title: string,
  universe: Universe,
  climate: Parcel["climate"],
  lines: PackLine[],
  jarCradles: number,
  notes: string[],
): Parcel {
  return {
    key,
    title,
    universe,
    climate,
    jarCradles,
    notes,
    weightG: lines.reduce((sum, line) => sum + line.weightG * line.qty, 0),
    lines: lines.map((line) => ({ name: line.name, qty: line.qty })),
  };
}
