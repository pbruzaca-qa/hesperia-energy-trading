const FOOTER_IMPACT_PHRASE =
  "Precision-driven energy simulation and quality engineering.";
const GITHUB_REPOSITORY_URL =
  "https://github.com/pbruzaca-qa/hesperia-energy-trading";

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
        <p className="px-6 py-2 text-center text-[11px] leading-snug text-ink-muted">
          Cookie Notice: Uses only an essential technical session cookie (
          <code className="font-mono">hesperia_session</code>) for workspace
          isolation &mdash; no tracking, ads, or analytics.
        </p>
      ) : null}

      <footer className="border-t border-border bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-6 py-4 text-xs text-ink-secondary">
          <span>&copy; 2026 &bull; Hesperia Energy &amp; Trading</span>
          <span className="text-ink-muted">{FOOTER_IMPACT_PHRASE}</span>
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