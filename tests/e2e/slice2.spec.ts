import { expect, test } from "@playwright/test";

test("Vertical Slice 2 end-to-end Oil VCF, Gas MMBtu, Power, Inspection and Simulated Clock flow", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByTestId("enter-workspace-btn").click();

  await page.getByTestId("bootstrap-workspace-btn").click();
  await expect(page.getByTestId("reset-epoch-badge")).toHaveText("Epoch #1");

  await page.getByTestId("tab-domains").click();
  await expect(page.getByTestId("oil-tank-physical-bbl")).toHaveText(
    "45,000.0000"
  );
  await expect(page.getByTestId("gas-physical-sm3")).toHaveText(
    "500,000.0000"
  );

  // 1. Oil movement (VCF at 25C)
  await page.getByTestId("submit-oil-mov-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText("HTTP 201");
  await expect(page.getByTestId("oil-tank-physical-bbl")).not.toHaveText(
    "45,000.0000"
  );

  // 2. Gas movement (Sm3 -> MMBtu)
  await page.getByTestId("submit-gas-mov-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText("HTTP 201");
  await expect(page.getByTestId("gas-physical-sm3")).toHaveText(
    "510,000.0000"
  );
  await expect(page.getByTestId("gas-mov-table")).toContainText("374.387");

  // 3. Power generation & reservation
  await page.getByTestId("submit-power-gen-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText("HTTP 201");
  await expect(page.getByTestId("power-output-mw")).toHaveText("90.0000");

  await page.getByTestId("submit-power-res-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText("HTTP 201");
  await expect(page.getByTestId("power-res-table")).toContainText(
    "RES-GT1-PEAK-01"
  );

  // 4. Asset inspection
  await page.getByTestId("submit-inspection-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText("HTTP 201");
  await expect(page.getByTestId("inspections-table")).toContainText("GOOD");

  // 5. Switch to ACT-ADM-01 and advance simulated clock +15d -> generates PREVENTIVE work order
  const adminOptionValue = await page
    .locator('[data-testid="actor-select"] option', { hasText: "ACT-ADM-01" })
    .getAttribute("value");
  if (!adminOptionValue) {
    throw new Error("ACT-ADM-01 option not found.");
  }
  await page.getByTestId("actor-select").selectOption(adminOptionValue);
  await page.getByTestId("switch-actor-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText("HTTP 200");

  await page.getByTestId("advance-clock-15d-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText("HTTP 200");

  // Verify generated preventive work order in Operations & Assets tab
  await page.getByTestId("tab-operations").click();
  await expect(page.getByText("[PM PM-COMP01-90D]")).toBeVisible();
});