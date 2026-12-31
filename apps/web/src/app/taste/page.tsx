import type { Metadata } from "next";
import { Suspense } from "react";
import { getFacets } from "@/lib/api";
import { GENRE_GROUPS } from "@/lib/genre-groups";
import { getTaste } from "@/lib/taste";
import { clearTaste, saveTaste } from "./actions";

export const metadata: Metadata = { title: "My taste" };

function ChoiceGroup({
  legend,
  hint,
  name,
  options,
  selected,
}: {
  legend: string;
  hint: string;
  name: string;
  options: Array<{ value: string; label: string }>;
  selected: string[];
}) {
  return (
    <fieldset className="choice-group">
      <legend>{legend}</legend>
      <p>{hint}</p>
      <div className="choice-list">
        {options.map((option) => (
          <label className="choice" key={option.value}>
            <input
              type="checkbox"
              name={name}
              value={option.value}
              defaultChecked={selected.includes(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

async function TasteForm() {
  const [taste, facets] = await Promise.all([getTaste(), getFacets()]);
  return (
    <form action={saveTaste} className="taste-form">
      <ChoiceGroup
        legend="Cinemas"
        hint="Where the movies and series you love come from."
        name="country"
        options={facets.data.countries.map(({ code, name }) => ({
          value: code,
          label: name,
        }))}
        selected={taste?.countries ?? []}
      />
      <ChoiceGroup
        legend="Languages"
        hint="Optional. Useful for telling Telugu, Tamil and Hindi cinema apart."
        name="language"
        options={facets.data.languages.map(({ code, name }) => ({
          value: code,
          label: name,
        }))}
        selected={taste?.languages ?? []}
      />
      <ChoiceGroup
        legend="Genres"
        hint="Optional. Leave empty to see everything."
        name="genre"
        options={GENRE_GROUPS.map(({ id, label }) => ({ value: id, label }))}
        selected={taste?.genres ?? []}
      />
      <div className="taste-actions">
        <button type="submit" className="primary-link">
          Save my taste
        </button>
        {taste ? (
          <button type="submit" formAction={clearTaste} className="plain-link">
            Clear and show everything
          </button>
        ) : null}
      </div>
    </form>
  );
}

export default function TastePage() {
  return (
    <div className="page-container catalog-page">
      <div className="page-title">
        <span className="eyebrow">Personalise</span>
        <h1>What do you watch?</h1>
        <p>
          Pick as many as you like. Your choices stay in this browser, with no
          account needed.
        </p>
      </div>
      <Suspense fallback={<p className="data-note">Loading choices…</p>}>
        <TasteForm />
      </Suspense>
    </div>
  );
}
