import { describe, expect, it } from "vitest";
import {
  computeDocumentChecksumSha256,
  computeProcurementEstimateMinor,
  computeRiskScore,
  generateExploratoryAnomaly,
} from "@/platform/precision-kernel";

describe("precision-kernel: Slice 5 procurement, risk, checksum & exploratory determinism", () => {
  it("computes procurement estimates in integer minor currency units without float drift", () => {
    expect(
      computeProcurementEstimateMinor({
        quantity: "2.5000",
        unitCostMinor: 450_000,
      })
    ).toBe(1_125_000);

    expect(() =>
      computeProcurementEstimateMinor({
        quantity: "0.0000",
        unitCostMinor: 450_000,
      })
    ).toThrow();
  });

  it("computes 1..5 risk matrix score and severity band", () => {
    expect(
      computeRiskScore({ likelihoodScore: 4, impactScore: 4 })
    ).toEqual({
      likelihoodScore: 4,
      impactScore: 4,
      riskScore: 16,
      band: "CRITICAL",
    });

    expect(
      computeRiskScore({ likelihoodScore: 2, impactScore: 2 })
    ).toEqual({
      likelihoodScore: 2,
      impactScore: 2,
      riskScore: 4,
      band: "LOW",
    });

    expect(() =>
      computeRiskScore({ likelihoodScore: 6, impactScore: 2 })
    ).toThrow();
  });

  it("produces deterministic SHA-256 checksums for document versions", () => {
    const h1 = computeDocumentChecksumSha256("SOP-K101 rev 1");
    const h2 = computeDocumentChecksumSha256(" SOP-K101 rev 1 ");
    const h3 = computeDocumentChecksumSha256("SOP-K101 rev 2");

    expect(h1).toHaveLength(64);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });

  it("generates strictly reproducible exploratory anomalies for the same seed and step", () => {
    const a1 = generateExploratoryAnomaly({
      seed: "HESPERIA-EXP-42",
      stepIndex: 0,
    });
    const a2 = generateExploratoryAnomaly({
      seed: "HESPERIA-EXP-42",
      stepIndex: 0,
    });
    const b1 = generateExploratoryAnomaly({
      seed: "HESPERIA-EXP-99",
      stepIndex: 0,
    });

    expect(a1).toEqual(a2);
    expect(a1).not.toEqual(b1);
    expect(() =>
      generateExploratoryAnomaly({ seed: " ", stepIndex: 0 })
    ).toThrow();
  });
});