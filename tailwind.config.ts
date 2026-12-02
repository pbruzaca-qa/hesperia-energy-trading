import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "#F7F8FA",
        surface: "#FFFFFF",
        "surface-muted": "#F1F4F8",
        border: "#D8DEE6",
        ink: {
          primary: "#142030",
          secondary: "#44546A",
          muted: "#6E7E91",
        },
        brand: {
          primary: "#0F4C81",
          hover: "#0B3A63",
        },
        semantic: {
          ok: "#1F7A53",
          warn: "#B4690E",
          danger: "#B42318",
          info: "#1D4ED8",
        },
      },
      fontFamily: {
        sans: [
          "system-ui",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
        mono: [
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          "monospace",
        ],
      },
    },
  },
  plugins: [],
};

export default config;