"use client";

import { useState } from "react";
import { LandingExperience } from "./LandingExperience";
import { Slice1Workbench } from "./Slice1Workbench";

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