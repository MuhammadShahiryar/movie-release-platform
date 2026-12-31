"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { parseTaste, TASTE_COOKIE } from "@/lib/taste";

const ONE_YEAR = 60 * 60 * 24 * 365;

export async function saveTaste(formData: FormData) {
  const taste = parseTaste({
    countries: formData.getAll("country"),
    languages: formData.getAll("language"),
    genres: formData.getAll("genre"),
  });
  const cookieStore = await cookies();
  if (taste) {
    cookieStore.set(TASTE_COOKIE, JSON.stringify(taste), {
      httpOnly: true,
      maxAge: ONE_YEAR,
      sameSite: "lax",
    });
  } else {
    cookieStore.delete(TASTE_COOKIE);
  }
  redirect("/");
}

export async function clearTaste() {
  (await cookies()).delete(TASTE_COOKIE);
  redirect("/");
}
