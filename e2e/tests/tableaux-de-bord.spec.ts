import { expect, test } from "@playwright/test";
import { accounts, login } from "./helpers";

test.describe("Tableaux de bord par rôle", () => {
  test("admin : tableau de bord de l'organisation", async ({ page }) => {
    await login(page, accounts.admin(), /\/dashboard/);
    await expect(page.getByText("Tableau de bord").first()).toBeVisible();
    await expect(page.getByText("Charge par technicien")).toBeVisible();
  });

  test("superviseur : tableau de bord de l'équipe", async ({ page }) => {
    await login(page, accounts.superviseur(), /\/dashboard/);
    await expect(page.getByText("Charge par technicien")).toBeVisible();
  });

  test("technicien : sa file de travail", async ({ page }) => {
    await login(page, accounts.technicien(), /\/mon-espace/);
    await expect(page.getByText("À faire en premier")).toBeVisible();
    await expect(page.getByText("Ma file par priorité")).toBeVisible();
  });

  test("employé : le suivi de ses demandes", async ({ page }) => {
    await login(page, accounts.employe(), /\/mon-espace/);
    await expect(page.getByText("Où en sont mes demandes")).toBeVisible();
  });

  test("employé : le tableau de bord de l'organisation lui reste fermé", async ({ page }) => {
    await login(page, accounts.employe(), /\/mon-espace/);
    await page.goto("/dashboard");
    await expect(page.getByText("réservé aux rôles superviseur et administrateur")).toBeVisible();
    await expect(page.getByText("Charge par technicien")).toHaveCount(0);
  });
});
