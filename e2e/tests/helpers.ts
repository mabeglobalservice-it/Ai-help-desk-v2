import { createHmac } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";

// Comptes créés dans une base jetable par le workflow (create-admin + seed:demo).
// Les mots de passe viennent de l'environnement : aucun n'est écrit ici.
function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Variable ${name} manquante pour les tests du navigateur.`);
  return value;
}

export const accounts = {
  admin: () => ({ email: process.env.E2E_ADMIN_EMAIL ?? "admin@demo.example", password: required("E2E_ADMIN_PASSWORD") }),
  superviseur: () => ({ email: "superviseur@demo.example", password: required("E2E_DEMO_PASSWORD") }),
  technicien: () => ({ email: "tech.reseau@demo.example", password: required("E2E_DEMO_PASSWORD") }),
  employe: () => ({ email: "employe.finance@demo.example", password: required("E2E_DEMO_PASSWORD") }),
};

// Le backend accepte 5 connexions par minute et par adresse IP (protection
// contre la force brute). Les tests partent tous de la même adresse : on espace
// donc chaque connexion d'au moins 13 secondes plutôt que d'affaiblir la règle.
// L'heure de la dernière connexion est gardée dans un fichier, car Playwright
// relance un processus pour chaque projet et pour chaque nouvel essai.
const LOGIN_SPACING_MS = 13_000;
const LAST_LOGIN_FILE = join(tmpdir(), "ai-help-desk-e2e-last-login");

function readLastLogin(): number {
  try {
    return Number(readFileSync(LAST_LOGIN_FILE, "utf8")) || 0;
  } catch {
    return 0;
  }
}

export async function fillLogin(page: Page, account: { email: string; password: string }) {
  const wait = readLastLogin() + LOGIN_SPACING_MS - Date.now();
  if (wait > 0) await page.waitForTimeout(wait);
  writeFileSync(LAST_LOGIN_FILE, String(Date.now()));
  await page.goto("/login");
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Mot de passe", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Se connecter" }).click();
}

export async function login(page: Page, account: { email: string; password: string }, home: RegExp) {
  await fillLogin(page, account);
  await expect(page).toHaveURL(home);
}

// Code à 6 chiffres RFC 6238 (SHA-1, 30 s), comme une application d'authentification.
export function totp(base32Secret: string, now = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const clean = base32Secret.replace(/[\s=-]/g, "").toUpperCase();
  let bits = "";
  for (const char of clean) bits += alphabet.indexOf(char).toString(2).padStart(5, "0");
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 1000 / 30)));
  const hmac = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0xf;
  const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return code.toString().padStart(6, "0");
}
