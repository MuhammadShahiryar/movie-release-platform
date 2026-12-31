import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FollowButton } from "@/components/follow-button";
import { type FollowedTitle, getFollows, imageUrl } from "@/lib/api";
import { displayDate } from "@/lib/dates";

export const metadata: Metadata = { title: "Following" };

function statusText(item: FollowedTitle) {
  if (item.nextDate) {
    const date = displayDate(item.nextDate, "");
    return item.nextSeasonNumber
      ? `Season ${item.nextSeasonNumber} · ${date}`
      : date;
  }
  if (item.undatedSeasonNumber) {
    return `Season ${item.undatedSeasonNumber} · date not announced`;
  }
  if (["Ended", "Canceled"].includes(item.productionStatus ?? "")) {
    return "This series has ended";
  }
  if (item.type === "MOVIE" && item.productionStatus === "Released") {
    return "Already released";
  }
  return "Nothing announced yet";
}

async function FollowedTitles() {
  const follows = await getFollows();
  if (!follows) notFound();
  if (!follows.data.length) {
    return (
      <div className="empty-panel">
        <span>You are not following anything yet.</span>
        <p>
          Open a title and choose Follow.{" "}
          <Link href="/upcoming">Browse upcoming</Link>
        </p>
      </div>
    );
  }
  return (
    <ul className="follow-list">
      {follows.data.map((item) => {
        const poster = imageUrl(item.posterPath);
        return (
          <li key={item.slug}>
            <div className="follow-poster">
              {poster ? <Image src={poster} alt="" fill sizes="56px" /> : null}
            </div>
            <div className="follow-copy">
              <Link href={`/title/${item.slug}`}>{item.title}</Link>
              <span>{statusText(item)}</span>
            </div>
            <FollowButton slug={item.slug} title={item.title} following />
          </li>
        );
      })}
    </ul>
  );
}

export default function FollowingPage() {
  return (
    <div className="page-container catalog-page">
      <div className="page-title">
        <span className="eyebrow">Your alerts</span>
        <h1>Following</h1>
        <p>
          You get an email when one of these gets a date, moves, or comes out.
        </p>
      </div>
      <Suspense fallback={<p className="data-note">Loading titles…</p>}>
        <FollowedTitles />
      </Suspense>
    </div>
  );
}
