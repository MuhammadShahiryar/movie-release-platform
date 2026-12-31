"use client";

import { useActionState } from "react";
import { saveDate } from "@/app/following/actions";

const months = Array.from({ length: 12 }, (_, index) =>
  new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2027, index, 1)),
  ),
);

export function DateForm({
  slug,
  seasonNumber,
}: {
  slug: string;
  seasonNumber: number | null;
}) {
  const [state, action, pending] = useActionState(saveDate.bind(null, slug), {
    message: "",
  });
  return (
    <details className="date-form">
      <summary>Add a date yourself</summary>
      <form action={action}>
        {seasonNumber ? (
          <label>
            <span>Season</span>
            <input
              name="seasonNumber"
              type="number"
              min={1}
              max={200}
              required
              defaultValue={seasonNumber}
            />
          </label>
        ) : null}
        <label>
          <span>Year</span>
          <input name="year" type="number" min={2000} max={2100} required />
        </label>
        <label>
          <span>Month</span>
          <select name="month" defaultValue="">
            <option value="">Not known</option>
            {months.map((month, index) => (
              <option key={month} value={index + 1}>
                {month}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Day</span>
          <input
            name="day"
            type="number"
            min={1}
            max={31}
            placeholder="Optional"
          />
        </label>
        <button type="submit" className="follow-button" disabled={pending}>
          {pending ? "Saving…" : "Save date"}
        </button>
        {state.message ? <p role="alert">{state.message}</p> : null}
      </form>
    </details>
  );
}
