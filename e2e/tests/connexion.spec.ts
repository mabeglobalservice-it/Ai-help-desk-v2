import { expect, test } from "@playwright/test";
import { accounts, fillLogin, login } from "./helpers";

test.describe("Connexion", () => {
  test("un mauvais mot de passe affiche un message clair", async ({ page }) => {
    await fillLogin(page, { email: accounts.employe().email, password: "pas-le-bon-mot-de-passe" });
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("l'œil affiche puis masque le mot de passe", async ({ page }) => {
    await page.goto("/login");
    const field = page.getByLabel("Mot de passe", { exact: true });
    await field.fill("secret-de-test");
    await expect(field).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: /afficher le mot de passe/i }).click();
    await expect(field).toHaveAttribute("type", "text");
  });

  test("l'admin arrive sur le tableau de bord, puis se déconnecte", async ({ page }) => {
    await login(page, accounts.admin(), /\/dashboard/);
    await page.getByRole("button", { name: "Se déconnecter" }).click();
    await expect(page).toHaveURL(/\/login/);
  });
});
