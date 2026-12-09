import { expect, test } from "@playwright/test";

test("Vertical Slice 5 end-to-end supply chain, governance, exploratory seed and real-data BI flow", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByTestId("enter-workspace-btn").click();

  await page.getByTestId("bootstrap-workspace-btn").click();
  await expect(page.getByTestId("reset-epoch-badge")).toHaveText("Epoch #1");

  await page.getByTestId("tab-enterprise").click();
  await expect(page.getByTestId("spare-parts-table")).toContainText(
    "LOW_STOCK"
  );

  // 1. Supply Chain: Create PR for PART-SEAL-GT01 as ACT-OPS-01
  const sealOptionValue = await page
    .locator('[data-testid="pr-part-select"] option', {
      hasText: "PART-SEAL-GT01",
    })
    .getAttribute("value");
  if (!sealOptionValue) {
    throw new Error("PART-SEAL-GT01 option not found.");
  }
  await page.getByTestId("pr-part-select").selectOption(sealOptionValue);
  await page.getByTestId("create-pr-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText(
    "HTTP 201"
  );
  await expect(page.getByTestId("pr-table")).toContainText("PENDING_APPROVAL");

  // ACT-OPS-01 cannot approve PR -> HTTP 403
  await page.getByTestId("pr-approve-btn").first().click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText(
    "HTTP 403"
  );

  // 2. Switch to ACT-MNT-01: Approve PR -> Issue PO
  const maintOptionValue = await page
    .locator('[data-testid="actor-select"] option', { hasText: "ACT-MNT-01" })
    .getAttribute("value");
  const opsOptionValue = await page
    .locator('[data-testid="actor-select"] option', { hasText: "ACT-OPS-01" })
    .getAttribute("value");
  const adminOptionValue = await page
    .locator('[data-testid="actor-select"] option', { hasText: "ACT-ADM-01" })
    .getAttribute("value");
  if (!maintOptionValue || !opsOptionValue || !adminOptionValue) {
    throw new Error("Expected seeded actor options.");
  }

  await page.getByTestId("actor-select").selectOption(maintOptionValue);
  await page.getByTestId("switch-actor-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText(
    "HTTP 200"
  );

  await page.getByTestId("pr-approve-btn").first().click();
  await expect(page.getByTestId("pr-table")).toContainText("APPROVED");

  await page.getByTestId("create-po-btn").first().click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText(
    "HTTP 201"
  );
  await expect(page.getByTestId("po-table")).toContainText("OPEN");

  // 3. Switch to ACT-OPS-01: Receive Goods & Publish Governance Records
  await page.getByTestId("actor-select").selectOption(opsOptionValue);
  await page.getByTestId("switch-actor-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText(
    "HTTP 200"
  );

  await page.getByTestId("po-receive-btn").first().click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText(
    "HTTP 201"
  );
  await expect(page.getByTestId("po-table")).toContainText("RECEIVED");
  await expect(page.getByTestId("spare-parts-table")).toContainText("3.0000");

  await page.getByTestId("create-risk-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText(
    "HTTP 201"
  );

  await page.getByTestId("create-hse-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText(
    "HTTP 201"
  );

  await page.getByTestId("create-doc-version-btn").click();
  await expect(page.getByTestId("documents-table")).toContainText(
    "DOC-SOP-K101 v2"
  );

  // 4. Switch to ACT-ADM-01: Exploratory Mode, QA Execution & Real-Data BI Report
  await page.getByTestId("actor-select").selectOption(adminOptionValue);
  await page.getByTestId("switch-actor-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText(
    "HTTP 200"
  );

  await page.getByTestId("trigger-exploratory-btn").click();
  await expect(page.getByTestId("api-feedback-banner")).toContainText(
    "HTTP 201"
  );
  await expect(page.getByTestId("exploratory-status-label")).toContainText(
    "ENABLED (seed=HESPERIA-EXP-42)"
  );

  await page.getByTestId("record-qa-exec-btn").click();
  await expect(page.getByTestId("qa-executions-table")).toContainText(
    "E2E-SLICE5-VERIFICATION"
  );

  await page.getByTestId("refresh-bi-btn").click();
  await expect(page.getByTestId("bi-report-panel")).toBeVisible();
  await expect(page.getByTestId("bi-report-panel")).toContainText(
    "Ledger: BALANCED"
  );
  await expect(page.getByTestId("bi-report-panel")).toContainText(
    "Low-Stock Spares: 0"
  );
});