import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";

export default function NotFoundPage() {
  return (
    <>
      <main
        id="main-content"
        className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-6 py-12"
      >
        <div className="w-full max-w-lg rounded-lg border border-border bg-surface p-8 text-center">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-muted">
            HTTP 404
          </p>
          <h1 className="mt-2 text-xl font-semibold text-ink-primary">
            Resource Not Found
          </h1>
          <p className="mt-2 text-sm text-ink-secondary">
            The requested page does not exist in the current Hesperia Energy
            &amp; Trading build.
          </p>
          <div className="mt-6">
            <Link
              href="/"
              className="inline-block rounded-md bg-brand-primary px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover"
            >
              Return to Foundation Overview
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter variant="static" />
    </>
  );
}
