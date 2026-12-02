import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import "./globals.css";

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

        <header className="border-b border-border bg-surface">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
            <div className="flex items-center gap-3">
              <Link
                href="/"
                className="text-base font-semibold tracking-tight text-ink-primary hover:text-brand-primary"
              >
                HESPERIA ENERGY &amp; TRADING
              </Link>
              <span className="rounded border border-border bg-surface-muted px-2 py-0.5 font-mono text-xs text-ink-secondary">
                FOUNDATION v0.1
              </span>
            </div>

            <p className="text-xs text-ink-muted">
              Simulated environment. All assets, counterparties, operations and financial values are fictional.
            </p>
          </div>
        </header>

        <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
          {children}
        </main>

        <footer className="border-t border-border bg-surface">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-6 py-4 text-xs text-ink-muted">
            <span>Hesperia Energy &amp; Trading — Light Precision Foundation</span>
            <span>Transversal QA System Under Test (SUT)</span>
          </div>
        </footer>
      </body>
    </html>
  );
}