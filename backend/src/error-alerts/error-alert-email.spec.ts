import { buildErrorAlertEmail } from './error-alert-email';

describe('buildErrorAlertEmail', () => {
  const base = {
    organizationName: 'AI Help Desk',
    occurredAt: new Date(Date.UTC(2026, 11, 16, 19, 42, 5)),
    method: 'POST',
    path: '/api/v1/tickets',
    statusCode: 500,
    errorName: 'PrismaClientKnownRequestError',
    errorMessage: 'Timed out fetching a new connection <script>',
    stackLines: ['at TicketsService.create (tickets.service.ts:88:11)'],
    requestId: 'req-42',
    suppressedCount: 0,
  };

  it("donne l'heure de Montréal, la route et l'erreur, en échappant le HTML", () => {
    const mail = buildErrorAlertEmail(base);
    expect(mail.subject).toBe(
      'AI Help Desk — Erreur serveur 500 sur POST /api/v1/tickets',
    );
    expect(mail.text).toContain('14 h 42');
    expect(mail.html).toContain('&lt;script&gt;');
    expect(mail.html).not.toContain('<script>');
    expect(mail.text).toContain('req-42');
  });

  it('annonce les erreurs tues seulement quand il y en a', () => {
    expect(buildErrorAlertEmail(base).text).not.toContain('autre(s) erreur(s)');
    expect(
      buildErrorAlertEmail({ ...base, suppressedCount: 3 }).text,
    ).toContain('3 autre(s) erreur(s)');
  });
});
