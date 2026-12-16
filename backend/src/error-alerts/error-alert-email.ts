// Contenu du courriel d'alerte d'erreur serveur. Fonction pure, sans accès à
// la base : elle sert aussi à produire l'exemple de capture pour la vidéo.

export interface ErrorAlertEmailInput {
  organizationName: string;
  occurredAt: Date;
  method: string;
  path: string;
  statusCode: number;
  errorName: string;
  errorMessage: string;
  stackLines: string[];
  requestId?: string;
  // Erreurs identiques ou en surplus non envoyées depuis la dernière alerte.
  suppressedCount: number;
  appUrl?: string;
}

export interface ErrorAlertEmail {
  subject: string;
  html: string;
  text: string;
}

const TIME_ZONE = 'America/Toronto';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatAlertTime(date: Date): string {
  return new Intl.DateTimeFormat('fr-CA', {
    timeZone: TIME_ZONE,
    dateStyle: 'long',
    timeStyle: 'medium',
  }).format(date);
}

export function buildErrorAlertEmail(
  input: ErrorAlertEmailInput,
): ErrorAlertEmail {
  const when = formatAlertTime(input.occurredAt);
  const route = `${input.method} ${input.path}`;
  const subject = `${input.organizationName} — Erreur serveur ${input.statusCode} sur ${route}`;
  const suppressed =
    input.suppressedCount > 0
      ? `${input.suppressedCount} autre(s) erreur(s) sont survenues depuis la dernière alerte sans courriel, pour ne pas vous en envoyer trop.`
      : '';

  const rows: Array<[string, string]> = [
    ['Quand', `${when} (heure de Montréal)`],
    ['Requête', route],
    ['Code', String(input.statusCode)],
    ['Erreur', `${input.errorName} : ${input.errorMessage}`],
  ];
  if (input.requestId) rows.push(['Identifiant de requête', input.requestId]);

  const rowsHtml = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#52606d;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:6px 0;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px;word-break:break-word;">${escapeHtml(value)}</td></tr>`,
    )
    .join('');

  const stackHtml = input.stackLines.length
    ? `<p style="margin:20px 0 6px;color:#52606d;">Début de la trace :</p><pre style="margin:0;padding:12px;background:#f5f7fa;border:1px solid #e4e7eb;border-radius:6px;font-size:12px;white-space:pre-wrap;word-break:break-word;">${escapeHtml(input.stackLines.join('\n'))}</pre>`
    : '';

  const org = escapeHtml(input.organizationName);
  const html = `
  <div style="font-family:-apple-system,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1f2933;">
    <p style="margin:0 0 4px;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#c81e1e;font-weight:600;">Alerte d'erreur</p>
    <h1 style="margin:0 0 16px;font-size:20px;">Une erreur serveur est survenue sur ${org}</h1>
    <p style="margin:0 0 16px;">L'application a répondu par une erreur à une personne qui l'utilisait. Voici ce qu'il faut savoir pour la retrouver.</p>
    <table style="border-collapse:collapse;width:100%;font-size:14px;">${rowsHtml}</table>
    ${stackHtml}
    ${suppressed ? `<p style="margin:16px 0 0;color:#52606d;">${escapeHtml(suppressed)}</p>` : ''}
    <p style="margin:20px 0 0;"><strong>Pour aller plus loin :</strong> ouvrez les journaux du service backend sur Render (onglet Logs) à cette heure-là${input.requestId ? ", et cherchez l'identifiant de requête" : ''}.</p>
    <p style="color:#8a97a3;font-size:12px;margin-top:32px;">${org} — alerte automatique envoyée aux administrateurs. Une même erreur n'est signalée qu'une fois par période, avec un nombre maximal d'alertes par heure.</p>
  </div>`;

  const text = [
    `Une erreur serveur est survenue sur ${input.organizationName}.`,
    '',
    ...rows.map(([label, value]) => `${label} : ${value}`),
    ...(input.stackLines.length
      ? ['', 'Début de la trace :', ...input.stackLines]
      : []),
    ...(suppressed ? ['', suppressed] : []),
    '',
    'Pour aller plus loin : journaux du service backend sur Render (onglet Logs).',
  ].join('\n');

  return { subject, html, text };
}
