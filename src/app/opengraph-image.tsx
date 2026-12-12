import { ImageResponse } from "next/og";

export const alt =
  "Hesperia Energy & Trading — Enterprise SUT & Transversal QA Lab";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#F8FAFC",
          padding: "48px",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            backgroundColor: "#FFFFFF",
            border: "2px solid #E2E8F0",
            borderRadius: "20px",
            padding: "52px 56px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "18px",
              }}
            >
              <svg
                width="68"
                height="68"
                viewBox="0 0 64 64"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M32 13.5L38.5 28.5L58 37L39.5 33L32 27L24.5 33L6 37L25.5 28.5L32 13.5Z"
                  fill="#0F172A"
                />
                <path
                  d="M32 32.5L38 35.5L32 50.5L26 35.5L32 32.5Z"
                  fill="#0F172A"
                />
              </svg>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span
                  style={{
                    fontSize: "26px",
                    fontWeight: 700,
                    letterSpacing: "0.22em",
                    color: "#0F172A",
                  }}
                >
                  HESPERIA
                </span>
                <span
                  style={{
                    fontSize: "13px",
                    fontWeight: 600,
                    letterSpacing: "0.26em",
                    color: "#475569",
                    marginTop: "2px",
                  }}
                >
                  ENERGY &amp; TRADING
                </span>
              </div>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                backgroundColor: "#F1F5F9",
                border: "1px solid #E2E8F0",
                borderRadius: "9999px",
                padding: "10px 18px",
              }}
            >
              <span
                style={{
                  width: "10px",
                  height: "10px",
                  borderRadius: "9999px",
                  backgroundColor: "#059669",
                }}
              />
              <span
                style={{
                  width: "10px",
                  height: "10px",
                  borderRadius: "9999px",
                  backgroundColor: "#D97706",
                }}
              />
              <span
                style={{
                  width: "10px",
                  height: "10px",
                  borderRadius: "9999px",
                  backgroundColor: "#DC2626",
                }}
              />
              <span
                style={{
                  fontSize: "14px",
                  fontWeight: 600,
                  color: "#0F172A",
                  marginLeft: "4px",
                }}
              >
                LIGHT PRECISION · ISA-101
              </span>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
            <span
              style={{
                fontSize: "16px",
                fontWeight: 700,
                letterSpacing: "0.14em",
                color: "#0284C7",
                textTransform: "uppercase",
              }}
            >
              Enterprise System Under Test &amp; QA Lab
            </span>
            <h1
              style={{
                margin: 0,
                fontSize: "48px",
                fontWeight: 700,
                lineHeight: 1.15,
                color: "#0F172A",
              }}
            >
              Simulated Oil, Gas, Power, Trading &amp; Double-Entry Finance
            </h1>
            <p
              style={{
                margin: 0,
                fontSize: "22px",
                lineHeight: 1.45,
                color: "#475569",
              }}
            >
              1-click isolated PostgreSQL workspaces, ISA-18.2 SCADA interlocks,
              RBAC/SoD, advisory-locked idempotency, Chaos Monkey &amp; QA Study Hub.
            </p>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              borderTop: "1px solid #E2E8F0",
              paddingTop: "22px",
              fontSize: "17px",
              color: "#64748B",
            }}
          >
            <span style={{ fontWeight: 600, color: "#0F172A" }}>
              5 Vertical Slices · 53 PostgreSQL Tables · Vitest · Playwright · k6
            </span>
            <span style={{ color: "#0284C7", fontWeight: 600 }}>
              hesperia-energy-trading.vercel.app
            </span>
          </div>
        </div>
      </div>
    ),
    { ...size }
  );
}