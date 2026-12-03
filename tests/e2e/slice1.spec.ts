import { expect, test } from "@playwright/test";

test("Vertical Slice 1 end-to-end operational, SoD, Oil capacity and protected reset flow", async ({
  page,
}) => {
  await page.goto("/");

  // 1. Bootstrap isolated visitor workspace
  await page.getByTestId("bootstrap-workspace-btn").click();
  await expect(page.getByTestId("reset-epoch-badge")).toHaveText("Epoch #1");
  await expect(page.getByTestId("oil-nominal-bpd")).toHaveText("50,000.0000");
  await expect(page.getByTestId("oil-available-bpd")).toHaveText("50,000.0000");
  await expect(page.getByTestId("oil-realized-bpd")).toHaveText("42,500.0000");

  // 2. Record abnormal telemetry -> ACTIVE_UNACK SCADA alarm
  await page.getByTestId("submit-telemetry-btn").click();
  await expect(page.getByTestId("alarm-state-badge")).toHaveText(
    "ACTIVE_UNACK"
  );

  // 3. Create Corrective Work Order (36.5500% impact) as ACT-OPS-01
  await page.getByTestId("create-wo-btn").click();
  await expect(page.getByTestId("wo-approve-btn").first()).toBeVisible();

  // 4. Attempt self-approval -> blocked by RBAC/SoD (HTTP 403)
  await page.getByTestId("wo-approve-btn").first().click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText("HTTP 403");

  // 5. Switch to ACT-MNT-01, approve, and execute -> OPU-NORTE-01 Available drops to 31,725.0000
  const maintOptionValue = await page
    .locator('[data-testid="actor-select"] option', { hasText: "ACT-MNT-01" })
    .getAttribute("value");
  if (!maintOptionValue) {
    throw new Error("ACT-MNT-01 option not found.");
  }
  await page.getByTestId("actor-select").selectOption(maintOptionValue);
  await page.getByTestId("switch-actor-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText(
    "HTTP 200"
  );

  await page.getByTestId("wo-approve-btn").first().click();
  await expect(page.getByTestId("wo-execute-btn").first()).toBeVisible();

  await page.getByTestId("wo-execute-btn").first().click();
  await expect(page.getByTestId("oil-available-bpd")).toHaveText("31,725.0000");
  await expect(page.getByTestId("oil-realized-bpd")).toHaveText("42,500.0000");
  await expect(page.getByTestId("asset-status-badge")).toHaveText("DEGRADED");

  // 6. Complete work order -> capacity restored
  await page.getByTestId("wo-complete-btn").first().click();
  await expect(page.getByTestId("oil-available-bpd")).toHaveText("50,000.0000");
  await expect(page.getByTestId("asset-status-badge")).toHaveText(
    "OPERATIONAL"
  );

  // 7. Switch to ACT-ADM-01 and run protected baseline reset -> Epoch #2
  const adminOptionValue = await page
    .locator('[data-testid="actor-select"] option', { hasText: "ACT-ADM-01" })
    .getAttribute("value");
  if (!adminOptionValue) {
    throw new Error("ACT-ADM-01 option not found.");
  }
  await page.getByTestId("actor-select").selectOption(adminOptionValue);
  await page.getByTestId("switch-actor-btn").click();

  await page.getByTestId("reset-workspace-btn").click();
  await expect(page.getByTestId("reset-epoch-badge")).toHaveText("Epoch #2");
});
