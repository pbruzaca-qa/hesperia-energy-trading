import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

const SITE_URL = "https://hesperia-energy-trading.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Hesperia Energy & Trading",
  description:
    "Simulated international Oil, Gas, Power, Energy Trading, Double-Entry Finance, Supply Chain & Governance platform with ISA-18.2 SCADA alarms, Chaos Lab fault injection, and QA Study Hub.",
  applicationName: "Hesperia Energy & Trading",
  keywords: [
    "Quality Assurance",
    "System Under Test",
    "Energy Trading",
    "SCADA ISA-18.2",
    "Chaos Engineering",
    "Playwright",
    "Grafana k6",
    "Next.js",
    "PostgreSQL",
  ],
  authors: [{ name: "pbruzaca-qa", url: "https://github.com/pbruzaca-qa" }],
  alternates: {
    canonical: SITE_URL,
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: SITE_URL,
    siteName: "Hesperia Energy & Trading",
    title: "Hesperia Energy & Trading — Enterprise SUT & QA Lab",
    description:
      "Simulated Oil, Gas, Power, Energy Trading, Double-Entry Finance & Governance SUT with ISA-18.2 SCADA interlocks, concurrency control, Chaos Lab, and QA Study Hub.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Hesperia Energy & Trading — Enterprise SUT & QA Lab",
    description:
      "Simulated Oil, Gas, Power, Energy Trading, Double-Entry Finance & Governance SUT with ISA-18.2 SCADA interlocks and Chaos Lab.",
  },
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
      </body>
    </html>
  );
}