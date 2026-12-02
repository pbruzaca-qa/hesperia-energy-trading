import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = [
  ...nextVitals,
  ...nextTs,
  {
    ignores: [
      ".next/**",
      "out/**",
      "build/**",
      "next-env.d.ts",
      "coverage/**",
      "reports/**",
      "playwright-report/**",
      "test-results/**",
      "blob-report/**",
      "tests/k6/**",
    ],
  },
];

export default eslintConfig;