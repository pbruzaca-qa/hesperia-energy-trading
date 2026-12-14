"use client";

import Link from "next/link";
import { useEffect } from "react";
import { SiteFooter } from "@/components/SiteFooter";

type ErrorPageProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function ErrorPage({ error, reset }: ErrorPageProps) {
  useEffect(() => {
    console.error("Hesperis Grid UI boundary error", {
      digest: error.digest ?? "none",
    });
  }, [error]);

  return (
    <>
      <main
        id="main-content"
        className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-6 py-12"
      >
        <div className="w-full max-w-lg rounded-lg border border-border bg-surface p-8 text-center">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#DC2626]">
            HTTP 500
          </p>
          <h1 className="mt-2 text-xl font-semibold text-ink-primary">
            Unexpected Application Error
          </h1>
          <p className="mt-2 text-sm text-ink-secondary">
            An unexpected error occurred while rendering this view. No internal
            stack trace or sensitive details are exposed.
          </p>
          {error.digest ? (
            <p className="mt-3 font-mono text-xs text-ink-muted">
              Reference ID: {error.digest}
            </p>
          ) : null}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={reset}
              className="rounded-md bg-brand-primary px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              Try Again
            </button>
            <Link
              href="/"
              className="rounded-md border border-border bg-surface px-4 py-2 text-sm font-medium text-ink-primary hover:bg-[#F1F5F9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              Return to Overview
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter variant="static" />
    </>
  );
}