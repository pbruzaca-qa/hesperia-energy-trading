"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { LandingExperience } from "./LandingExperience";

const Slice1Workbench = dynamic(
  () => import("./Slice1Workbench").then((mod) => mod.Slice1Workbench),
  {
    ssr: false,
    loading: () => (
      <main
        id="main-content"
        className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-6 py-12"
      >
        <div className="w-full max-w-md rounded-lg border border-border bg-surface p-6 text-center">
          <p className="font-mono text-xs uppercase tracking-wider text-ink-muted">
            Hesperia Energy &amp; Trading
          </p>
          <p className="mt-2 text-sm font-medium text-ink-primary">
            Loading Enterprise Workspace...
          </p>
        </div>
      </main>
    ),
  }
);

export function WorkspaceShell() {
  const [enteredWorkspace, setEnteredWorkspace] = useState(false);

  if (!enteredWorkspace) {
    return (
      <LandingExperience onEnterWorkspace={() => setEnteredWorkspace(true)} />
    );
  }

  return (
    <Slice1Workbench onBackToLanding={() => setEnteredWorkspace(false)} />
  );
}
