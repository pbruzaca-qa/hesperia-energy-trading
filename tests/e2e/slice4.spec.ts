import { expect, test } from "@playwright/test";

test("Vertical Slice 4 end-to-end settlement, FX invoice, RBAC issue, payment and balanced ledger flow", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByTestId("enter-workspace-btn").click();

  await page.getByTestId("bootstrap-workspace-btn").click();
  await expect(page.getByTestId("reset-epoch-badge")).toHaveText("Epoch #1");

  await page.getByTestId("tab-finance").click();
  await expect(page.getByTestId("ledger-balance-badge")).toContainText(
    "Ledger BALANCED"
  );

  // Switch to Energy Trading tab for trade -> schedule -> delivery
  await page.getByTestId("tab-trading").click();

  // 1. Create 500 bbl oil trade as ACT-OPS-01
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
  await expect(page.getByTestId("api-feedback-banner")).toContainText(
    "HTTP 201"
  );

  // 2. Switch to ACT-ADM-01 and approve trade
  const adminOptionValue = await page
    .locator('[data-testid="actor-select"] option', { hasText: "ACT-ADM-01" })
    .getAttribute("value");
  const opsOptionValue = await page
    .locator('[data-testid="actor-select"] option', { hasText: "ACT-OPS-01" })
    .getAttribute("value");
  if (!adminOptionValue || !opsOptionValue) {
    throw new Error("Expected ACT-ADM-01 and ACT-OPS-01 options.");
  }

  await page.getByTestId("actor-select").selectOption(adminOptionValue);
  await page.getByTestId("switch-actor-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText(
    "HTTP 200"
  );

  await page.getByTestId("trade-approve-btn").first().click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText(
    "HTTP 200"
  );

  // 3. Switch to ACT-OPS-01 and allocate schedule
  await page.getByTestId("actor-select").selectOption(opsOptionValue);
  await page.getByTestId("switch-actor-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText(
    "HTTP 200"
  );

  await page.getByTestId("allocate-schedule-btn").first().click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText(
    "HTTP 201"
  );

  // 4. Switch to ACT-ADM-01 and deliver 450 out of 500 bbl
  await page.getByTestId("actor-select").selectOption(adminOptionValue);
  await page.getByTestId("switch-actor-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText(
    "HTTP 200"
  );

  await page.getByTestId("deliver-schedule-btn").first().click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText(
    "HTTP 200"
  );

  // Switch to Finance & Billing tab for settlement, FX invoice, and payment
  await page.getByTestId("tab-finance").click();

  // 5. Switch to ACT-OPS-01: Finalize Settlement (-5000 minor) & Create EUR Invoice
  await page.getByTestId("actor-select").selectOption(opsOptionValue);
  await page.getByTestId("switch-actor-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText(
    "HTTP 200"
  );

  await page.getByTestId("settlement-adjustment-input").fill("-5000");
  await page.getByTestId("finalize-settlement-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText(
    "HTTP 201"
  );

  await page.getByTestId("invoice-currency-select").selectOption("EUR");
  await page.getByTestId("create-invoice-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText(
    "HTTP 201"
  );
  await expect(page.getByTestId("invoices-table")).toContainText("DRAFT");
  await expect(page.getByTestId("invoices-table")).toContainText("EUR");

  // OPS actor cannot issue invoice -> HTTP 403
  await page.getByTestId("issue-invoice-btn").first().click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText(
    "HTTP 403"
  );

  // 6. Switch to ACT-ADM-01: Issue Invoice -> Balanced Ledger -> Post Partial Payment
  await page.getByTestId("actor-select").selectOption(adminOptionValue);
  await page.getByTestId("switch-actor-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText(
    "HTTP 200"
  );

  await page.getByTestId("issue-invoice-btn").first().click();
  await expect(page.getByTestId("invoices-table")).toContainText("ISSUED");
  await expect(page.getByTestId("ledger-balance-badge")).toContainText(
    "Ledger BALANCED"
  );

  await page.getByTestId("post-payment-btn").first().click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText(
    "HTTP 201"
  );
  await expect(page.getByTestId("invoices-table")).toContainText(
    "PARTIALLY_PAID"
  );
  await expect(page.getByTestId("journal-lines-table")).toContainText("1010");
  await expect(page.getByTestId("journal-lines-table")).toContainText("1100");
  await expect(page.getByTestId("ledger-balance-badge")).toContainText(
    "Ledger BALANCED"
  );
});