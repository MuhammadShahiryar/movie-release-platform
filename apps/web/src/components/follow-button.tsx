import { Bell, BellOff } from "lucide-react";
import { changeFollowing } from "@/app/following/actions";
import { ActionButton } from "./action-button";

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
    <ActionButton
      action={changeFollowing.bind(null, slug, !following)}
      className={following ? "follow-button is-following" : "follow-button"}
      label={`${following ? "Unfollow" : "Follow"} ${title}`}
    >
      {following ? <BellOff size={17} /> : <Bell size={17} />}
      {following ? "Unfollow" : "Follow"}
    </ActionButton>
  );
}
