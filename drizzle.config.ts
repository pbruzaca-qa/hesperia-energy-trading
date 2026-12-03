import { defineConfig } from "drizzle-kit";

if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile();
  } catch {
    // Ignore when .env is absent (e.g., CI environment variables already injected)
  }
}

const useTestDb = process.env.DRIZZLE_USE_TEST_DB === "true";
const databaseUrl = useTestDb
  ? process.env.TEST_DATABASE_URL
  : process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error(
    useTestDb
      ? "TEST_DATABASE_URL environment variable is required when DRIZZLE_USE_TEST_DB=true."
      : "DATABASE_URL environment variable is required for Drizzle Kit."
  );
}

export default defineConfig({
  schema: "./src/db/schema/index.ts",
  out: "./src/db/migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: databaseUrl,
  },
  strict: true,
  verbose: true,
});