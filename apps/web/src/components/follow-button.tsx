"use client";

import { Bell, BellOff } from "lucide-react";
import { useFormStatus } from "react-dom";
import { changeFollowing } from "@/app/following/actions";

function SubmitButton({
  title,
  following,
}: {
  title: string;
  following: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={following ? "follow-button is-following" : "follow-button"}
      disabled={pending}
      aria-label={`${following ? "Unfollow" : "Follow"} ${title}`}
    >
      {following ? <BellOff size={17} /> : <Bell size={17} />}
      {pending ? "Saving…" : following ? "Unfollow" : "Follow"}
    </button>
  );
}

export function FollowButton({
  slug,
  title,
  following,
}: {
  slug: string;
  title: string;
  following: boolean;
}) {
  return (
    <form action={changeFollowing.bind(null, slug, !following)}>
      <SubmitButton title={title} following={following} />
    </form>
  );
}
