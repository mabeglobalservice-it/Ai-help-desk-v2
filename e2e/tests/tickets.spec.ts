import { expect, test } from "@playwright/test";
import { accounts, login } from "./helpers";

test("un employé crée un billet et le retrouve dans sa liste", async ({ page }) => {
  const title = `Imprimante bloquée (test ${Date.now()})`;
  await login(page, accounts.employe(), /\/mon-espace/);

  await page.goto("/tickets/new");
  await page.getByLabel("Titre").fill(title);
  await page.getByLabel("Description").fill("L'imprimante du 3e étage affiche une erreur de bourrage depuis ce matin.");

  await page.locator("#category").click();
  await page.getByRole("option").first().click();
  await page.locator("#priority").click();
  await page.getByRole("option").first().click();

  await page.getByRole("button", { name: "Créer le ticket" }).click();
  await expect(page).toHaveURL(/\/tickets$/);
  await expect(page.getByText(title)).toBeVisible();
});
