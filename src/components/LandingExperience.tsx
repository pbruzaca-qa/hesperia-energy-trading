"use client";

import {
  IconArrowRight,
  IconShieldInfo,
  IconUserBadge,
} from "./HesperiaIcons";
import { HesperiaLogo } from "./HesperiaLogo";
import { SiteFooter } from "./SiteFooter";

type LandingExperienceProps = {
  onEnterWorkspace: () => void;
};

export function LandingExperience({
  onEnterWorkspace,
}: LandingExperienceProps) {
  return (
    <>
      <main
        id="main-content"
        className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-6 pt-8 pb-28 text-center sm:pb-24"
      >
        <div className="w-full space-y-6">
          <div className="space-y-3">
            <HesperiaLogo variant="hero" />
            <p className="mx-auto max-w-xl text-sm leading-relaxed text-ink-secondary sm:text-base">
              Simulated international energy enterprise platform and transversal
              Quality Assurance environment.
            </p>
          </div>

          <div className="mx-auto max-w-xl space-y-2.5 rounded-lg border border-border bg-surface px-5 py-4 text-left text-xs leading-relaxed text-ink-secondary">
            <p className="flex items-start gap-2">
              <IconUserBadge className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary" />
              <span>
                <span className="font-semibold text-ink-primary">
                  Initial Persona:
                </span>{" "}
                Access starts as{" "}
                <span className="font-semibold text-ink-primary">
                  Danae Seriphos
                </span>{" "}
                (<code className="font-mono">ACT-OPS-01</code> &bull; Field
                Operations Engineer). You can switch to any other collaborator
                inside the Workspace at any time.
              </span>
            </p>
            <p className="flex items-start gap-2 border-t border-border pt-2.5 text-ink-muted">
              <IconShieldInfo className="mt-0.5 h-4 w-4 shrink-0 text-ink-secondary" />
              <span>
                <span className="font-semibold text-ink-secondary">
                  Simulation Notice:
                </span>{" "}
                All facilities, assets, counterparties, personnel, contracts,
                operational readings and financial records are entirely
                fictional.
              </span>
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
              <IconArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </main>

      <SiteFooter variant="fixed" />
    </>
  );
}