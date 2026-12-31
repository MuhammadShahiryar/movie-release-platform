"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

function SubmitButton({
  children,
  className,
  label,
}: {
  children: ReactNode;
  className: string;
  label?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={className}
      disabled={pending}
      aria-label={label}
    >
      {pending ? "Saving…" : children}
    </button>
  );
}

/** A button that runs one server action and shows that it is working. */
export function ActionButton({
  action,
  ...button
}: {
  action: () => Promise<void>;
  children: ReactNode;
  className: string;
  label?: string;
}) {
  return (
    <form action={action}>
      <SubmitButton {...button} />
    </form>
  );
}
