"use client";

import { useActionState } from "react";
import { signIn } from "@/app/following/actions";

export function SignInForm() {
  const [state, action, pending] = useActionState(signIn, { message: "" });
  return (
    <form action={action} className="sign-in-form">
      <p>Following is private to the owner of this site.</p>
      <label>
        <span>Password</span>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </label>
      <button type="submit" className="follow-button" disabled={pending}>
        {pending ? "Checking…" : "Sign in"}
      </button>
      {state.message ? <p role="alert">{state.message}</p> : null}
    </form>
  );
}
