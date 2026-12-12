import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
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
          borderRadius: "36px",
        }}
      >
        <svg
          width="128"
          height="128"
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
      </div>
    ),
    { ...size }
  );
}