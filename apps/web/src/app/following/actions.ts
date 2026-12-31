"use server";

import { refresh } from "next/cache";
import { setFollowing } from "@/lib/api";

export async function changeFollowing(slug: string, following: boolean) {
  if (typeof slug !== "string" || !/^[a-z0-9-]{1,160}$/.test(slug)) {
    throw new Error("Invalid title");
  }
  await setFollowing(slug, following === true);
  refresh();
}
