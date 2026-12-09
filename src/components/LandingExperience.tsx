"use client";

import { HesperiaLogo } from "./HesperiaLogo";

type LandingExperienceProps = {
  onEnterWorkspace: () => void;
};

export function LandingExperience({
  onEnterWorkspace,
}: LandingExperienceProps) {
  return (
    <main
      id="main-content"
      className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-6 py-8 text-center"
    >
      <div className="w-full space-y-6">
        <div className="space-y-3">
          <div className="mx-auto flex flex-col items-center">
            <HesperiaLogo className="h-32 w-32 text-ink-primary drop-shadow-[0_10px_16px_rgba(15,23,42,0.14)] sm:h-36 sm:w-36" />
            <div
              aria-hidden="true"
              className="mt-1 h-2 w-24 rounded-full bg-ink-primary/10 blur-[5px]"
            />
          </div>
          <h1 className="text-3xl font-semibold tracking-tight text-ink-primary sm:text-4xl">
            HESPERIA ENERGY &amp; TRADING
          </h1>
          <p className="mx-auto max-w-xl text-sm leading-relaxed text-ink-secondary sm:text-base">
            Simulated international energy enterprise platform and transversal
            Quality Assurance environment.
          </p>
        </div>

        <div className="mx-auto max-w-xl space-y-2.5 rounded-lg border border-border bg-surface px-5 py-4 text-left text-xs leading-relaxed text-ink-secondary">
          <p>
            <span className="font-semibold text-ink-primary">
              Initial Persona:
            </span>{" "}
            Access starts as{" "}
            <span className="font-semibold text-ink-primary">
              Danae Seriphos
            </span>{" "}
            (<code className="font-mono">ACT-OPS-01</code> · Field Operations
            Engineer). You can switch to any other collaborator inside the
            Workspace at any time.
          </p>
          <p className="border-t border-border pt-2.5 text-ink-muted">
            <span className="font-semibold text-ink-secondary">
              Simulation Notice:
            </span>{" "}
            All facilities, assets, counterparties, personnel, contracts,
            operational readings and financial records are entirely fictional.
          </p>
        </div>

        <div>
          <button
            type="button"
            data-testid="enter-workspace-btn"
            onClick={onEnterWorkspace}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand-primary px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-brand-hover sm:w-auto sm:min-w-[240px]"
          >
            <span>Enter Workspace</span>
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              className="h-4 w-4"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3"
              />
            </svg>
          </button>
        </div>
      </div>
    </main>
  );
}
