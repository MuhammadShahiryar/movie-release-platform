import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionButton } from "@/components/action-button";
import { DateForm } from "@/components/date-form";
import { FollowButton } from "@/components/follow-button";
import { SignInForm } from "@/components/sign-in-form";
import { type FollowedTitle, getFollows, imageUrl } from "@/lib/api";
import { displayDate, displayPeriod } from "@/lib/dates";
import { isOwner, signInIsRequired } from "@/lib/owner";
import { answerSuggestion, removeDate, signOut } from "./actions";

export const metadata: Metadata = { title: "Following" };

const sourceNames: Record<string, string> = {
  WIKIPEDIA: "Wikipedia",
  DEADLINE: "Deadline",
  VARIETY: "Variety",
};

function seasonLabel(seasonNumber: number | null) {
  return seasonNumber ? `Season ${seasonNumber}` : "Release";
}

function statusText(item: FollowedTitle) {
  if (item.nextDate) {
    return `${seasonLabel(item.nextSeasonNumber)} · ${displayDate(item.nextDate, "")}`;
  }
  if (item.announced) {
    return `${seasonLabel(item.announced.seasonNumber)} · expected ${displayPeriod(item.announced)}`;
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

function FollowedItem({ item }: { item: FollowedTitle }) {
  const poster = imageUrl(item.posterPath);
  const isOver =
    ["Ended", "Canceled"].includes(item.productionStatus ?? "") ||
    (item.type === "MOVIE" && item.productionStatus === "Released");
  return (
    <li>
      <div className="follow-poster">
        {poster ? <Image src={poster} alt="" fill sizes="56px" /> : null}
      </div>
      <div className="follow-copy">
        <Link href={`/title/${item.slug}`}>{item.title}</Link>
        <span>{statusText(item)}</span>

        {item.suggestions.map((suggestion) => {
          const what = `${seasonLabel(suggestion.seasonNumber)}: ${displayPeriod(suggestion)}`;
          return (
            <div className="suggestion" key={suggestion.id}>
              <strong>{what}?</strong>
              {suggestion.quote ? (
                <blockquote>{suggestion.quote}</blockquote>
              ) : null}
              {suggestion.url ? (
                <a href={suggestion.url} target="_blank" rel="noreferrer">
                  {sourceNames[suggestion.origin] ?? suggestion.origin}
                </a>
              ) : null}
              <div className="suggestion-actions">
                <ActionButton
                  action={answerSuggestion.bind(
                    null,
                    item.slug,
                    suggestion.id,
                    true,
                  )}
                  className="follow-button"
                  label={`Use ${what} for ${item.title}`}
                >
                  Use this date
                </ActionButton>
                <ActionButton
                  action={answerSuggestion.bind(
                    null,
                    item.slug,
                    suggestion.id,
                    false,
                  )}
                  className="plain-link"
                  label={`Reject ${what} for ${item.title}`}
                >
                  Not right
                </ActionButton>
              </div>
            </div>
          );
        })}

        {item.news.length ? (
          <ul className="follow-news">
            {item.news.map((news) => (
              <li key={news.url}>
                <a href={news.url} target="_blank" rel="noreferrer">
                  {news.headline}
                </a>{" "}
                {sourceNames[news.source] ?? news.source},{" "}
                {displayDate(news.publishedAt.slice(0, 10), "")}
              </li>
            ))}
          </ul>
        ) : null}

        {item.nextDate || isOver ? null : (
          <DateForm
            slug={item.slug}
            seasonNumber={
              item.type === "MOVIE"
                ? null
                : (item.undatedSeasonNumber ??
                  (item.latestSeasonNumber ?? 0) + 1)
            }
          />
        )}
        {item.announced && !item.nextDate ? (
          <ActionButton
            action={removeDate.bind(null, item.slug)}
            className="plain-link"
            label={`Remove the expected date for ${item.title}`}
          >
            Remove expected date
          </ActionButton>
        ) : null}
      </div>
      <FollowButton slug={item.slug} title={item.title} following />
    </li>
  );
}

async function FollowedTitles() {
  if (!(await isOwner())) return <SignInForm />;
  const follows = await getFollows();
  if (!follows) notFound();
  return (
    <>
      {follows.data.length ? (
        <ul className="follow-list">
          {follows.data.map((item) => (
            <FollowedItem key={item.slug} item={item} />
          ))}
        </ul>
      ) : (
        <div className="empty-panel">
          <span>You are not following anything yet.</span>
          <p>
            Open a title and choose Follow.{" "}
            <Link href="/upcoming">Browse upcoming</Link>
          </p>
        </div>
      )}
      {signInIsRequired() ? (
        <ActionButton action={signOut} className="plain-link">
          Sign out
        </ActionButton>
      ) : null}
    </>
  );
}

export default function FollowingPage() {
  return (
    <div className="page-container catalog-page">
      <div className="page-title">
        <span className="eyebrow">Your alerts</span>
        <h1>Following</h1>
        <p>
          You get an email when one of these is in the news, gets a date, moves,
          or comes out.
        </p>
      </div>
      <Suspense fallback={<p className="data-note">Loading titles…</p>}>
        <FollowedTitles />
      </Suspense>
    </div>
  );
}
