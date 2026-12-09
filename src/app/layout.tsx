import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

const FOOTER_IMPACT_PHRASE =
  "Precision-driven energy simulation and quality engineering.";
const GITHUB_REPOSITORY_URL =
  "https://github.com/hesperia-energy-trading/hesperia-energy-trading";

export const metadata: Metadata = {
  title: "Hesperia Energy & Trading",
  description:
    "Simulated International Energy Enterprise Platform & Transversal QA System Under Test",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col bg-canvas text-ink-primary">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-brand-primary focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
        >
          Skip to main content
        </a>

        <div className="flex flex-1 flex-col">{children}</div>

        <footer className="border-t border-border bg-surface">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-6 py-4 text-xs text-ink-secondary">
            <span>© 2026 • Hesperia Energy &amp; Trading</span>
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
      </body>
    </html>
  );
}