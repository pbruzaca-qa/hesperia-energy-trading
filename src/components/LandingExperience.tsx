"use client";

export type LandingPersonaOption = {
  employeeCode: string;
  displayName: string;
  initials: string;
  roleLabel: string;
  department: string;
};

export const LANDING_PERSONAS: ReadonlyArray<LandingPersonaOption> = [
  {
    employeeCode: "ACT-OPS-01",
    displayName: "Danae Seriphos",
    initials: "DS",
    roleLabel: "Field Operations Engineer",
    department: "Operations & Production",
  },
  {
    employeeCode: "ACT-MNT-01",
    displayName: "Wei Zhang",
    initials: "WZ",
    roleLabel: "Maintenance Reliability Supervisor",
    department: "Asset Management & Maintenance",
  },
  {
    employeeCode: "ACT-ADM-01",
    displayName: "Sofia Alencar",
    initials: "SA",
    roleLabel: "Operations Control Administrator",
    department: "Quality Assurance & Governance",
  },
  {
    employeeCode: "ACT-AUD-01",
    displayName: "Kauã Guarani",
    initials: "KG",
    roleLabel: "Internal QA & Compliance Auditor",
    department: "Quality Assurance & Governance",
  },
];

type LandingExperienceProps = {
  selectedEmployeeCode: string;
  onSelectEmployeeCode: (employeeCode: string) => void;
  onEnterWorkspace: () => void;
};

export function LandingExperience({
  selectedEmployeeCode,
  onSelectEmployeeCode,
  onEnterWorkspace,
}: LandingExperienceProps) {
  const selectedPersona =
    LANDING_PERSONAS.find((p) => p.employeeCode === selectedEmployeeCode) ??
    LANDING_PERSONAS[0];

  return (
    <main
      id="main-content"
      className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-6 py-10 text-center"
    >
      <div className="w-full space-y-7">
        {/* Reserved space for official Hesperia logo + wordmark */}
        <div className="space-y-3">
          <div
            aria-hidden="true"
            className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-dashed border-border bg-surface text-[10px] font-mono uppercase tracking-wider text-ink-muted"
          >
            LOGO
          </div>
          <h1 className="text-3xl font-semibold tracking-tight text-ink-primary sm:text-4xl">
            HESPERIA ENERGY &amp; TRADING
          </h1>
          <p className="mx-auto max-w-xl text-sm leading-relaxed text-ink-secondary sm:text-base">
            Simulated international energy operations, trading, finance and
            transversal Quality Assurance platform.
          </p>
        </div>

        {/* 4-Employee Entry Selection */}
        <section
          aria-label="Choose starting professional"
          className="rounded-xl border border-border bg-surface p-5 text-left"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
              Select Starting Professional
            </h2>
            {selectedPersona ? (
              <span className="font-mono text-xs text-brand-primary">
                {selectedPersona.employeeCode} · {selectedPersona.displayName}
              </span>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {LANDING_PERSONAS.map((persona) => {
              const isSelected =
                persona.employeeCode === selectedEmployeeCode;
              return (
                <button
                  key={persona.employeeCode}
                  type="button"
                  data-testid={`landing-persona-${persona.employeeCode}`}
                  aria-pressed={isSelected}
                  onClick={() => onSelectEmployeeCode(persona.employeeCode)}
                  className={`flex items-start gap-3 rounded-lg border p-3 text-left transition-colors ${
                    isSelected
                      ? "border-brand-primary bg-sky-50/70 ring-1 ring-brand-primary"
                      : "border-border bg-canvas/50 hover:border-ink-muted/50 hover:bg-surface"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border font-mono text-xs font-semibold ${
                      isSelected
                        ? "border-brand-primary/40 bg-surface text-brand-primary"
                        : "border-border bg-surface text-ink-secondary"
                    }`}
                  >
                    {persona.initials}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-ink-primary">
                        {persona.displayName}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-ink-muted">
                        {persona.employeeCode}
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate text-xs font-medium text-ink-secondary">
                      {persona.roleLabel}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Primary Entry Action & Simulation Notice */}
        <div className="space-y-4">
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

          <p
            role="note"
            className="mx-auto max-w-xl text-xs leading-relaxed text-ink-muted"
          >
            <span className="font-semibold text-ink-secondary">
              Simulation Notice:
            </span>{" "}
            All facilities, assets, counterparties, personnel, contracts,
            operational readings and financial records are entirely fictional.
          </p>
        </div>
      </div>
    </main>
  );
}