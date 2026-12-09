import { expect, test } from "@playwright/test";

test("Vertical Slice 3 end-to-end trading, RBAC/credit, allocation and delivery deviation flow", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByTestId("enter-workspace-btn").click();

  await page.getByTestId("bootstrap-workspace-btn").click();
  await expect(page.getByTestId("reset-epoch-badge")).toHaveText("Epoch #1");

  await page.getByTestId("tab-trading").click();

  // 1. Explicitly select CTR-OIL-SELL-01 and create 500 bbl oil trade as ACT-OPS-01 -> PENDING_APPROVAL (USD 38,250.00)
  const oilContractValue = await page
    .locator('[data-testid="trade-contract-select"] option', {
      hasText: "CTR-OIL-SELL-01",
    })
    .getAttribute("value");
  if (!oilContractValue) {
    throw new Error("CTR-OIL-SELL-01 option not found.");
  }
  await page
    .getByTestId("trade-contract-select")
    .selectOption(oilContractValue);
  await page.getByTestId("create-trade-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText("HTTP 201");
  await expect(page.getByTestId("trades-table")).toContainText(
    "PENDING_APPROVAL"
  );
  await expect(page.getByTestId("trades-table")).toContainText("USD 38,250.00");

  // 2. ACT-OPS-01 approval blocked -> HTTP 403
  await page.getByTestId("trade-approve-btn").first().click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText("HTTP 403");

  // 3. Switch to ACT-ADM-01 and approve -> CONFIRMED + counterparty exposure updated
  const adminOptionValue = await page
    .locator('[data-testid="actor-select"] option', { hasText: "ACT-ADM-01" })
    .getAttribute("value");
  if (!adminOptionValue) {
    throw new Error("ACT-ADM-01 option not found.");
  }
  await page.getByTestId("actor-select").selectOption(adminOptionValue);
  await page.getByTestId("switch-actor-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText("HTTP 200");

  await page.getByTestId("trade-approve-btn").first().click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText("HTTP 200");
  await expect(page.getByTestId("cp-exposure-CP-IBERIA-01")).toContainText(
    "USD 38,250.00"
  );

  // 4. Switch back to ACT-OPS-01 and allocate schedule -> ALLOCATED + SCHEDULED
  const opsOptionValue = await page
    .locator('[data-testid="actor-select"] option', { hasText: "ACT-OPS-01" })
    .getAttribute("value");
  if (!opsOptionValue) {
    throw new Error("ACT-OPS-01 option not found.");
  }
  await page.getByTestId("actor-select").selectOption(opsOptionValue);
  await page.getByTestId("switch-actor-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText("HTTP 200");

  await page.getByTestId("allocate-schedule-btn").first().click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText("HTTP 201");
  await expect(page.getByTestId("schedules-table")).toContainText("SCHEDULED");

  // 5. Switch to ACT-ADM-01 and deliver 450 out of 500 -> PARTIAL_DEVIATION (50.0000)
  await page.getByTestId("actor-select").selectOption(adminOptionValue);
  await page.getByTestId("switch-actor-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText("HTTP 200");

  await page.getByTestId("deliver-schedule-btn").first().click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText("HTTP 200");
  await expect(page.getByTestId("schedules-table")).toContainText(
    "PARTIAL_DEVIATION"
  );
  await expect(page.getByTestId("schedules-table")).toContainText("50.0000");
});