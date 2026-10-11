import Link from "next/link";

export default function NotFound() {
  return (
    <div className="page-container error-page">
      <span className="eyebrow">404</span>
      <h1>That title is off the map.</h1>
      <p>It may not have been synchronized yet.</p>
      <Link className="primary-link" href="/">
        Return home
      </Link>
    </div>
  );
}
