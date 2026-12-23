import { useEffect, useState } from "react";

import { honeyRule, portionAdvice } from "@/lib/coffrets/rules";
import { useDogs, useDogsReady } from "@/lib/coffrets/dogs";
import type { DogPreference, DogProfile, Protein } from "@/lib/coffrets/types";

const EMPTY: DogProfile = {
  id: "",
  name: "",
  weightKg: 10,
  ageMonths: 24,
  protein: "normale",
  preference: "mixte",
};

export function DogProfiles({
  selectedId,
  onSelect,
}: {
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const ready = useDogsReady();
  const dogs = useDogs((state) => state.dogs);
  const save = useDogs((state) => state.save);
  const remove = useDogs((state) => state.remove);
  const [draft, setDraft] = useState<DogProfile>(EMPTY);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!ready || creating) return;
    const current = dogs.find((dog) => dog.id === selectedId);
    if (current) {
      setDraft(current);
      return;
    }
    if (!selectedId && dogs[0]) onSelect(dogs[0].id);
  }, [ready, dogs, selectedId, creating, onSelect]);

  if (!ready) {
    return <p className="text-sm text-muted">Lecture des fiches…</p>;
  }

  const selected = dogs.find((dog) => dog.id === selectedId) ?? null;
  const rule = honeyRule(selected);

  function onSave() {
    const name = draft.name.trim();
    if (!name) return;
    const id = draft.id || `chien-${Date.now().toString(36)}`;
    const next = { ...draft, id, name };
    save(next);
    setCreating(false);
    onSelect(id);
    setDraft(next);
  }

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="font-display text-3xl">Fiches chiens</h2>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            setCreating(true);
            setDraft({ ...EMPTY, id: "" });
            onSelect(null);
          }}
        >
          Nouvelle fiche
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {dogs.map((dog) => (
          <button
            key={dog.id}
            type="button"
            className="chip"
            aria-pressed={dog.id === selectedId}
            onClick={() => {
              setCreating(false);
              onSelect(dog.id);
              setDraft(dog);
            }}
          >
            {dog.name}
          </button>
        ))}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block sm:col-span-2">
          <span className="text-sm text-muted">Nom</span>
          <input
            className="field mt-1"
            value={draft.name}
            maxLength={40}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            required
          />
        </label>
        <label className="block">
          <span className="text-sm text-muted">Poids (kg)</span>
          <input
            className="field mt-1 tabular-nums"
            type="number"
            min={0.5}
            max={90}
            step={0.5}
            value={draft.weightKg}
            onChange={(event) => setDraft({ ...draft, weightKg: Number(event.target.value) })}
          />
        </label>
        <label className="block">
          <span className="text-sm text-muted">Âge (mois)</span>
          <input
            className="field mt-1 tabular-nums"
            type="number"
            min={0}
            max={240}
            step={1}
            value={draft.ageMonths}
            onChange={(event) => setDraft({ ...draft, ageMonths: Number(event.target.value) })}
          />
        </label>
        <label className="block">
          <span className="text-sm text-muted">Tolérance aux protéines animales</span>
          <select
            className="field mt-1"
            value={draft.protein}
            onChange={(event) => setDraft({ ...draft, protein: event.target.value as Protein })}
          >
            <option value="faible">Faible</option>
            <option value="normale">Normale</option>
            <option value="elevee">Élevée</option>
          </select>
        </label>
        <label className="block">
          <span className="text-sm text-muted">Préférence</span>
          <select
            className="field mt-1"
            value={draft.preference}
            onChange={(event) => setDraft({ ...draft, preference: event.target.value as DogPreference })}
          >
            <option value="calcium">Biscuits calcium, coco & miel</option>
            <option value="viande">Friandises salées à la viande</option>
            <option value="mixte">Les deux</option>
          </select>
        </label>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <button type="button" className="btn btn-moss" onClick={onSave}>Enregistrer la fiche</button>
          {draft.id ? (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => remove(draft.id)}
            >
              Retirer
            </button>
          ) : null}
        </div>
      </div>
      {selected ? (
        <div className="mt-4 bg-canvas p-4">
          <p>{portionAdvice(selected)}</p>
          {rule === "eviter" ? (
            <p className="mt-2 text-berry">Miel à éviter : {selected.name} a moins de six mois.</p>
          ) : null}
          {rule === "limiter" ? (
            <p className="mt-2 text-copper">Miel à limiter pour {selected.name}.</p>
          ) : null}
          {selected.protein === "faible" ? (
            <p className="mt-2 text-copper">Protéines animales à limiter.</p>
          ) : null}
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted">Aucune fiche sélectionnée. Le duo partira sans conseil de portion.</p>
      )}
    </section>
  );
}
