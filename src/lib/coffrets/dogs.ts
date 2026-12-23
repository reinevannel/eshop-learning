import { useEffect } from "react";
import { create } from "zustand";

import type { DogProfile } from "./types";

const KEY = "double-univers-chiens";

const DEFAULTS: DogProfile[] = [
  { id: "nougat", name: "Nougat", weightKg: 12, ageMonths: 36, protein: "normale", preference: "calcium" },
  { id: "moka", name: "Moka", weightKg: 4, ageMonths: 5, protein: "faible", preference: "mixte" },
];

type DogState = {
  dogs: DogProfile[];
  ready: boolean;
  hydrate: () => void;
  selectSaved: (dogs: DogProfile[]) => void;
  save: (dog: DogProfile) => void;
  remove: (id: string) => void;
};

function persist(dogs: DogProfile[]) {
  localStorage.setItem(KEY, JSON.stringify(dogs));
}

function validDog(value: unknown): value is DogProfile {
  if (!value || typeof value !== "object") return false;
  const dog = value as DogProfile;
  return (
    typeof dog.id === "string" &&
    typeof dog.name === "string" &&
    dog.name.trim().length > 0 &&
    typeof dog.weightKg === "number" &&
    dog.weightKg > 0 &&
    dog.weightKg <= 90 &&
    Number.isInteger(dog.ageMonths) &&
    dog.ageMonths >= 0 &&
    dog.ageMonths <= 240 &&
    (dog.protein === "faible" || dog.protein === "normale" || dog.protein === "elevee") &&
    (dog.preference === "calcium" || dog.preference === "viande" || dog.preference === "mixte")
  );
}

export const useDogs = create<DogState>((set, get) => ({
  dogs: [],
  ready: false,
  hydrate: () => {
    if (get().ready) return;
    let dogs = DEFAULTS;
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          const clean = parsed.filter(validDog);
          if (clean.length > 0) dogs = clean;
        }
      } else {
        persist(DEFAULTS);
      }
    } catch {
      dogs = DEFAULTS;
    }
    set({ dogs, ready: true });
  },
  selectSaved: (dogs) => set({ dogs }),
  save: (dog) => {
    const next = get().dogs.some((item) => item.id === dog.id)
      ? get().dogs.map((item) => (item.id === dog.id ? dog : item))
      : [...get().dogs, dog];
    persist(next);
    set({ dogs: next });
  },
  remove: (id) => {
    const next = get().dogs.filter((item) => item.id !== id);
    const dogs = next.length > 0 ? next : DEFAULTS;
    persist(dogs);
    set({ dogs });
  },
}));

export function useDogsReady() {
  const hydrate = useDogs((state) => state.hydrate);
  const ready = useDogs((state) => state.ready);
  useEffect(() => {
    hydrate();
  }, [hydrate]);
  return ready;
}
