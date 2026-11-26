"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="empty-state">
      <h1>Something interrupted this page</h1>
      <p>Your saved records remain in the permit register.</p>
      <button className="button primary" onClick={reset}>
        Try again
      </button>
    </div>
  );
}
