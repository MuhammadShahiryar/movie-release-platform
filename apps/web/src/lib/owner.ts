import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { io } from "next/cache";
import { cookies } from "next/headers";

const SESSION_COOKIE = "reel_owner";
const SESSION_SECONDS = 90 * 24 * 60 * 60;
const MIN_PASSWORD_LENGTH = 16;

function same(left: string, right: string) {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(left), digest(right));
}

function ownerPassword() {
  const password = process.env.OWNER_PASSWORD;
  if (password && password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      `OWNER_PASSWORD must have at least ${MIN_PASSWORD_LENGTH} characters`,
    );
  }
  return password;
}

/** Changing either secret signs every device out. */
function sign(expires: string, password: string) {
  return createHmac("sha256", `${password}:${process.env.OWNER_API_TOKEN}`)
    .update(expires)
    .digest("base64url");
}

/**
 * With no password set, only a local copy is open. A deployed copy that is
 * missing the setting stays locked.
 */
export async function isOwner() {
  const session = (await cookies()).get(SESSION_COOKIE)?.value;
  const password = ownerPassword();
  if (!password) return !process.env.OWNER_API_TOKEN && !process.env.VERCEL;
  await io(); // The expiry must be checked at request time.
  const [expires, signature] = session?.split(".") ?? [];
  return (
    !!expires &&
    !!signature &&
    same(signature, sign(expires, password)) &&
    Number(expires) > Date.now()
  );
}

export async function startOwnerSession(attempt: string) {
  const password = ownerPassword();
  if (!password || !same(attempt, password)) return false;
  const expires = String(Date.now() + SESSION_SECONDS * 1000);
  (await cookies()).set(
    SESSION_COOKIE,
    `${expires}.${sign(expires, password)}`,
    {
      httpOnly: true,
      secure: !!process.env.VERCEL,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_SECONDS,
    },
  );
  return true;
}

export async function endOwnerSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** Whether signing out means anything, as it does not on an open local copy. */
export function signInIsRequired() {
  return !!process.env.OWNER_PASSWORD;
}
