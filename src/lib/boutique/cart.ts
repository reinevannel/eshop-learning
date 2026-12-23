/**
 * Panier navigateur.
 *
 * Les lots vivent dans Postgres (partagés). Le panier, lui, est local :
 * il ne contient que des identifiants et des quantités, jamais un prix
 * décidé par le client. Zustand évite de faire passer le panier en props
 * du header jusqu'aux fiches. On n'hydrate localStorage qu'après le montage,
 * sinon le HTML servi et le premier rendu React ne matchent pas.
 */
import { useEffect } from "react";
import { create } from "zustand";

export type CartLine = { productId: string; qty: number };

const KEY = "double-univers-panier";

type CartState = {
  lines: CartLine[];
  ready: boolean;
  hydrate: () => void;
  add: (productId: string, qty: number, max: number) => void;
  setQty: (productId: string, qty: number, max: number) => void;
  remove: (productId: string) => void;
  clear: () => void;
};

function persist(lines: CartLine[]) {
  localStorage.setItem(KEY, JSON.stringify(lines));
}

function validLine(value: unknown): value is CartLine {
  if (!value || typeof value !== "object") return false;
  const line = value as CartLine;
  return typeof line.productId === "string" && Number.isInteger(line.qty) && line.qty > 0 && line.qty <= 24;
}

export const useCart = create<CartState>((set, get) => ({
  lines: [],
  ready: false,
  hydrate: () => {
    if (get().ready) return;
    try {
      const raw = localStorage.getItem(KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      const lines = Array.isArray(parsed) ? parsed.filter(validLine) : [];
      set({ lines, ready: true });
    } catch {
      set({ lines: [], ready: true });
    }
  },
  add: (productId, qty, max) => {
    if (!get().ready || max <= 0) return;
    const lines = get().lines;
    const current = lines.find((line) => line.productId === productId)?.qty ?? 0;
    const nextQty = Math.min(24, max, current + qty);
    if (nextQty <= 0 || nextQty === current) return;
    const next = current
      ? lines.map((line) => (line.productId === productId ? { productId, qty: nextQty } : line))
      : [...lines, { productId, qty: nextQty }];
    persist(next);
    set({ lines: next });
  },
  setQty: (productId, qty, max) => {
    if (!get().ready) return;
    const next =
      qty <= 0
        ? get().lines.filter((line) => line.productId !== productId)
        : get().lines.map((line) =>
            line.productId === productId ? { productId, qty: Math.min(24, max, qty) } : line,
          );
    persist(next);
    set({ lines: next });
  },
  remove: (productId) => {
    const next = get().lines.filter((line) => line.productId !== productId);
    persist(next);
    set({ lines: next });
  },
  clear: () => {
    persist([]);
    set({ lines: [] });
  },
}));

export function useCartReady() {
  const hydrate = useCart((state) => state.hydrate);
  const ready = useCart((state) => state.ready);
  useEffect(() => {
    hydrate();
  }, [hydrate]);
  return ready;
}

export function cartCount(lines: CartLine[]): number {
  return lines.reduce((sum, line) => sum + line.qty, 0);
}
