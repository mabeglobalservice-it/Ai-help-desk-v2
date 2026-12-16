import { expect, test } from "@playwright/test";
import { accounts, login } from "./helpers";

test("un employé crée un billet et le retrouve dans sa liste", async ({ page }) => {
  const title = `Imprimante bloquée (test ${Date.now()})`;
  await login(page, accounts.employe(), /\/mon-espace/);

  await page.goto("/tickets/new");
  await page.getByLabel("Titre").fill(title);
  await page.getByLabel("Description").fill("L'imprimante du 3e étage affiche une erreur de bourrage depuis ce matin.");

  // La liste qui se ferme reste un instant dans la page pendant son
  // animation : on ne vise que les choix visibles, puis on attend sa fermeture.
  const pickFirst = async (trigger: string) => {
    await page.locator(trigger).click();
    await page.getByRole("option").filter({ visible: true }).first().click();
    await expect(page.getByRole("listbox")).toHaveCount(0);
  };
  await pickFirst("#category");
  await pickFirst("#priority");

  await page.getByRole("button", { name: "Créer le ticket" }).click();
  await expect(page).toHaveURL(/\/tickets$/);
  await expect(page.getByText(title)).toBeVisible();
});
