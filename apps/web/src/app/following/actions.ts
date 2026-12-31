"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import {
  ApiRequestError,
  clearAnnouncedDate,
  reviewSuggestion,
  setAnnouncedDate,
  setFollowing,
} from "@/lib/api";
import { endOwnerSession, startOwnerSession } from "@/lib/owner";

function checkedSlug(slug: unknown) {
  if (typeof slug !== "string" || !/^[a-z0-9-]{1,160}$/.test(slug)) {
    throw new Error("Invalid title");
  }
  return slug;
}

export async function signIn(
  _previous: { message: string },
  formData: FormData,
) {
  const password = formData.get("password");
  if (
    typeof password === "string" &&
    password.length <= 200 &&
    (await startOwnerSession(password))
  ) {
    redirect("/following");
  }
  await new Promise((resolve) => setTimeout(resolve, 1000));
  return { message: "That password is not right." };
}

export async function signOut() {
  await endOwnerSession();
  redirect("/following");
}

export async function changeFollowing(slug: string, following: boolean) {
  await setFollowing(checkedSlug(slug), following === true);
  refresh();
}

export async function answerSuggestion(
  slug: string,
  id: string,
  accept: boolean,
) {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id)) {
    throw new Error("Invalid suggestion");
  }
  await reviewSuggestion(checkedSlug(slug), id, accept === true);
  refresh();
}

export async function removeDate(slug: string) {
  await clearAnnouncedDate(checkedSlug(slug));
  refresh();
}

export interface DateFormState {
  message: string;
}

export async function saveDate(
  slug: string,
  _previous: DateFormState,
  formData: FormData,
): Promise<DateFormState> {
  const number = (name: string) => {
    const value = String(formData.get(name) ?? "").trim();
    return value ? Number(value) : undefined;
  };
  try {
    await setAnnouncedDate(checkedSlug(slug), {
      year: number("year"),
      month: number("month"),
      day: number("day"),
      seasonNumber: number("seasonNumber"),
    });
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 400) {
      return {
        message: error.detail ?? "That date could not be saved.",
      };
    }
    throw error;
  }
  refresh();
  return { message: "" };
}
