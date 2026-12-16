import { test } from "@playwright/test";
import { buildErrorAlertEmail } from "../../backend/src/error-alerts/error-alert-email";

// Exemple de courriel d'alerte d'erreur pour la vidéo de l'étape 5. Le courriel
// est produit par le même code que le backend, avec une erreur fictive, puis
// affiché dans un cadre de messagerie neutre.
test.skip(!process.env.E2E_CAPTURES, "Captures désactivées (E2E_CAPTURES non défini).");

test("étape 5 : exemple de courriel d'alerte d'erreur", async ({ page }) => {
  const mail = buildErrorAlertEmail({
    organizationName: "AI Help Desk",
    occurredAt: new Date(Date.UTC(2026, 11, 16, 19, 42, 5)),
    method: "POST",
    path: "/api/v1/tickets",
    statusCode: 500,
    errorName: "PrismaClientKnownRequestError",
    errorMessage: "Timed out fetching a new connection from the connection pool.",
    stackLines: [
      "at TicketsService.create (dist/src/tickets/tickets.service.js:88:11)",
      "at TicketsController.create (dist/src/tickets/tickets.controller.js:41:16)",
    ],
    requestId: "req-1842",
    suppressedCount: 2,
  });

  const escape = (value: string) =>
    value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  await page.setViewportSize({ width: 900, height: 900 });
  await page.setContent(`<!doctype html><html lang="fr"><body style="margin:0;background:#eef1f5;font-family:-apple-system,Arial,sans-serif;">
    <div style="max-width:720px;margin:32px auto;background:#fff;border:1px solid #d9dee5;border-radius:10px;box-shadow:0 8px 24px rgba(15,23,42,.08);overflow:hidden;">
      <div style="padding:18px 24px;border-bottom:1px solid #e4e7eb;">
        <div style="font-size:18px;font-weight:600;color:#111827;">${escape(mail.subject)}</div>
        <div style="margin-top:6px;font-size:13px;color:#6b7280;">De : AI Help Desk &lt;alertes@exemple.com&gt; · À : administrateurs</div>
      </div>
      ${mail.html}
    </div></body></html>`);
  await page.screenshot({ path: "captures-etape-5/13-courriel-alerte-erreur.png", fullPage: true });
});
