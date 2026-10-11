import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  Database,
  Film,
  Layers3,
  Tv,
} from "lucide-react";
import { getSyncStatus } from "@/lib/api";

export const metadata: Metadata = { title: "Synchronization status" };

async function SyncDashboard() {
  const { data } = await getSyncStatus();
  const cards = [
    { label: "Movies", value: data.catalog.movies, icon: Film },
    { label: "TV series", value: data.catalog.tv, icon: Tv },
    { label: "Seasons", value: data.catalog.seasons, icon: Layers3 },
    { label: "Episodes", value: data.catalog.episodes, icon: Database },
  ];
  return (
    <>
      <div className="dashboard-grid">
        {cards.map(({ label, value, icon: Icon }) => (
          <div className="dashboard-card" key={label}>
            <Icon />
            <span>{label}</span>
            <strong>{value.toLocaleString()}</strong>
          </div>
        ))}
      </div>
      <section className="status-banner">
        {data.scheduler.historicalBackfillEnabled ? (
          <CheckCircle2 />
        ) : (
          <AlertCircle />
        )}
        <div>
          <strong>Historical scheduler: {data.scheduler.mode}</strong>
          <p>{data.scheduler.message}</p>
        </div>
      </section>
      <section className="detail-section">
        <div className="section-heading compact">
          <div>
            <span className="eyebrow">Worker activity</span>
            <h2>Recent ingestion jobs</h2>
          </div>
        </div>
        {data.recentJobs.length ? (
          <div className="job-list">
            {data.recentJobs.map((job) => (
              <article className="job-row" key={job.id}>
                <span
                  className={`status-dot status-${job.status.toLowerCase()}`}
                />
                <div>
                  <strong>
                    {String(job.metadata.mediaKind ?? "work")} ·{" "}
                    {String(job.metadata.externalId ?? job.id)}
                  </strong>
                  <small>
                    {job.errorSummary ??
                      `${job.recordsCreated} created · ${job.recordsUpdated} updated`}
                  </small>
                </div>
                <span>
                  <Clock3 size={14} />{" "}
                  {job.finishedAt
                    ? new Date(job.finishedAt).toLocaleString()
                    : job.status}
                </span>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-panel">
            <span>No ingestion jobs yet.</span>
            <p>The controlled sample import will appear here.</p>
          </div>
        )}
      </section>
    </>
  );
}

export default function SyncPage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <div className="page-container dashboard-page">
      <div className="page-title">
        <span className="eyebrow">Development only</span>
        <h1>Synchronization control room</h1>
        <p>
          Live visibility into catalog coverage, worker jobs, and the historical
          backfill safety gate.
        </p>
      </div>
      <Suspense
        fallback={
          <div className="empty-panel">Loading synchronization status…</div>
        }
      >
        <SyncDashboard />
      </Suspense>
    </div>
  );
}
