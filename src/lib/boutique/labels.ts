import type { DateKind, LineKind, Pack, Universe } from "./types";

export const PACK_LABEL: Record<Pack, string> = {
  bocal: "Bocal en verre",
  sachet: "Sachet sec",
  frais: "À garder au frais",
  sous_vide: "Sous vide, au frais",
};

export const LINE_LABEL: Record<LineKind, string> = {
  dediee: "Ligne dédiée",
  partagee: "Atelier partagé",
};

export const UNIVERSE_LABEL: Record<Universe, string> = {
  humain: "Épicerie & pâtisseries",
  chien: "Friandises pour chien",
};

export const DATE_KIND_LABEL: Record<DateKind, string> = {
  ddm: "DDM",
  dlc: "DLC",
};

export function dateKindHint(kind: DateKind): string {
  return kind === "dlc"
    ? "DLC : à ne plus vendre ni consommer après cette date. Obligatoire pour la viande."
    : "DDM : à consommer de préférence avant. Le produit sec reste suivi par son lot.";
}
