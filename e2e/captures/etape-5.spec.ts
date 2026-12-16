import { expect, test, type Page } from "@playwright/test";
import { accounts, fillLogin, login, totp } from "../tests/helpers";

// Captures d'écran de l'étape 5 (double authentification) pour la vidéo.
// Elles tournent seulement avec E2E_CAPTURES=1, sur la base jetable du workflow :
// le compte admin, sa clé et ses codes de secours disparaissent avec elle.
// La clé texte et les codes de secours sont quand même floutés à l'image.
test.skip(!process.env.E2E_CAPTURES, "Captures désactivées (E2E_CAPTURES non défini).");

const OUT = "captures-etape-5";

async function shot(page: Page, name: string) {
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

async function blur(page: Page, selector: string) {
  await page.addStyleTag({ content: `${selector} { filter: blur(6px); }` });
}

// Attend le début d'une nouvelle fenêtre de 30 s, pour qu'un code ne serve qu'une fois.
async function nextTotpWindow(page: Page) {
  const msLeft = 30_000 - (Date.now() % 30_000);
  await page.waitForTimeout(msLeft + 500);
}

test("étape 5 : double authentification de bout en bout", async ({ page }) => {
  test.setTimeout(180_000);
  const admin = accounts.admin();

  await page.goto("/login");
  await shot(page, "01-connexion");

  await login(page, admin, /\/dashboard/);
  await page.goto("/securite");
  await expect(page.getByText("Double authentification").first()).toBeVisible();
  await shot(page, "02-securite-avant-activation");

  await page.getByRole("button", { name: "Activer la double authentification" }).click();
  const keyField = page.getByLabel("Clé à saisir dans l'application");
  await expect(keyField).toBeVisible();
  await expect(page.getByRole("img").first()).toBeVisible();
  const secret = (await keyField.innerText()).trim();
  await blur(page, "[aria-label=\"Clé à saisir dans l'application\"]");
  await shot(page, "03-securite-code-qr");

  await page.getByLabel("Code affiché par l'application").fill(totp(secret));
  await shot(page, "04-securite-code-saisi");
  await page.getByRole("button", { name: "Confirmer" }).click();

  await expect(page.getByText("J'ai mis ces codes à l'abri.")).toBeVisible();
  const recoveryCode = (await page.locator("ul.font-mono li").first().innerText()).trim();
  await blur(page, "ul.font-mono li");
  await shot(page, "05-codes-de-secours");
  await page.getByText("J'ai mis ces codes à l'abri.").click();
  await page.getByRole("button", { name: "Terminé" }).click();
  await shot(page, "06-securite-activee");

  await page.goto("/admin/settings");
  const requireBox = page.getByLabel("Exiger la double authentification pour les administrateurs");
  await requireBox.check();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Configuration enregistrée.")).toBeVisible();
  await requireBox.scrollIntoViewIfNeeded();
  await shot(page, "07-configuration-exiger");

  await page.goto("/admin/users");
  await expect(page.getByText("Double auth.").first()).toBeVisible();
  await shot(page, "08-utilisateurs-colonne-double-auth");

  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await expect(page).toHaveURL(/\/login/);

  await fillLogin(page, admin);
  await expect(page.getByText("Vérification en deux étapes")).toBeVisible();
  await shot(page, "09-connexion-code-a-6-chiffres");

  await page.getByRole("button", { name: "Téléphone perdu ? Utiliser un code de secours" }).click();
  await expect(page.getByLabel("Code de secours")).toBeVisible();
  await shot(page, "10-connexion-code-de-secours");
  await page.getByRole("button", { name: "Utiliser plutôt le code de l'application" }).click();

  await nextTotpWindow(page);
  await page.getByLabel("Code à 6 chiffres").fill(totp(secret));
  await page.getByRole("button", { name: "Vérifier" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await shot(page, "11-tableau-de-bord-apres-code");

  await page.goto("/admin/login-events");
  await shot(page, "12-journal-des-connexions");

  // Le code de secours lu plus haut prouve qu'ils ont bien été générés ;
  // on ne s'en sert pas, pour garder ce parcours court.
  expect(recoveryCode).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
});
