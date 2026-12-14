const FOOTER_IMPACT_PHRASE =
  "Enterprise Energy, Trading & QA Simulation Platform";
const GITHUB_REPOSITORY_URL =
  "https://github.com/pbruzaca-qa/hesperis-grid";

type SiteFooterProps = {
  variant?: "fixed" | "static";
};

export function SiteFooter({ variant = "static" }: SiteFooterProps) {
  const wrapperClass =
    variant === "fixed"
      ? "fixed inset-x-0 bottom-0 z-20 bg-canvas/90 backdrop-blur-sm"
      : "mt-auto";

  return (
    <div className={wrapperClass}>
      {variant === "fixed" ? (
        <p className="px-6 py-1.5 text-center text-[9px] leading-snug text-slate-600">
          Cookie Notice: Uses only an essential technical session cookie (
          <code className="font-mono">hesperis_session</code>) for workspace
          isolation &mdash; no tracking, ads, or analytics.
        </p>
      ) : null}

      <footer className="border-t border-border bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-6 py-3.5 text-[11px] text-ink-secondary">
          <span>&copy; 2026 Hesperis Grid &bull; All Rights Reserved.</span>
          <span className="text-[11px] text-slate-600">
            {FOOTER_IMPACT_PHRASE}
          </span>
          <a
            href={GITHUB_REPOSITORY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-brand-primary hover:text-brand-hover hover:underline"
          >
            GitHub
          </a>
        </div>
      </footer>
    </div>
  );
}
