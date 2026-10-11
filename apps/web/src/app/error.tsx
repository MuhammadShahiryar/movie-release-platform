"use client";

import { useEffect } from "react";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="page-container error-page">
      <span className="eyebrow">Connection interrupted</span>
      <h1>The catalog could not be loaded.</h1>
      <p>Confirm that the API and PostgreSQL are running, then try again.</p>
      <button type="button" onClick={() => reset()}>
        Try again
      </button>
    </div>
  );
}
