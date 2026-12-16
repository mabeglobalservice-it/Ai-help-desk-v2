import { defineConfig, devices } from "@playwright/test";

// Tests automatisés du navigateur d'AI Help Desk.
// L'application (backend + frontend) doit déjà tourner : en local, voir README ;
// dans GitHub Actions, le workflow e2e.yml la démarre avec une base jetable.
export default defineConfig({
  testDir: ".",
  testMatch: ["tests/**/*.spec.ts", "captures/**/*.spec.ts"],
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3002",
    locale: "fr-CA",
    timezoneId: "America/Toronto",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "parcours",
      testMatch: "tests/**/*.spec.ts",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      // Captures pour la vidéo de l'étape 5. Elles activent la double
      // authentification sur le compte admin jetable : elles passent donc après
      // les parcours, et seulement quand E2E_CAPTURES=1.
      name: "captures",
      testMatch: "captures/**/*.spec.ts",
      dependencies: ["parcours"],
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],
});
