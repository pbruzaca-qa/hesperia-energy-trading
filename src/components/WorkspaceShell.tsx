"use client";

import { useState } from "react";
import { LandingExperience } from "./LandingExperience";
import { Slice1Workbench } from "./Slice1Workbench";

export function WorkspaceShell() {
  const [enteredWorkspace, setEnteredWorkspace] = useState(false);
  const [selectedEmployeeCode, setSelectedEmployeeCode] =
    useState("ACT-OPS-01");

  if (!enteredWorkspace) {
    return (
      <LandingExperience
        selectedEmployeeCode={selectedEmployeeCode}
        onSelectEmployeeCode={setSelectedEmployeeCode}
        onEnterWorkspace={() => setEnteredWorkspace(true)}
      />
    );
  }

  return (
    <Slice1Workbench
      initialActorCode={selectedEmployeeCode}
      onBackToLanding={() => setEnteredWorkspace(false)}
    />
  );
}