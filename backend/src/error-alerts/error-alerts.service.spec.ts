import { ErrorAlertsService, normalizePath } from './error-alerts.service';

describe('ErrorAlertsService', () => {
  const ENV_KEYS = [
    'NODE_ENV',
    'ERROR_ALERTS_ENABLED',
    'ERROR_ALERTS_TO',
    'ERROR_ALERTS_COOLDOWN_MINUTES',
    'ERROR_ALERTS_MAX_PER_HOUR',
    'ERROR_ALERTS_MAX_PER_DAY',
  ];
  const saved: Record<string, string | undefined> = {};
  let email: { sendAlertEmail: jest.Mock };
  let prisma: {
    user: { findMany: jest.Mock };
    systemSettings: { findUnique: jest.Mock };
  };
  let service: ErrorAlertsService;

  const report = (
    overrides: Partial<Parameters<ErrorAlertsService['report']>[0]> = {},
  ) => ({
    error: new Error('connexion à la base perdue'),
    statusCode: 500,
    method: 'GET',
    path: '/api/v1/tickets/3f2b6c1e-8a4d-4f0e-9b2a-1c3d5e7f9a0b?token=secret',
    ...overrides,
  });

  beforeEach(() => {
    for (const key of ENV_KEYS) saved[key] = process.env[key];
    for (const key of ENV_KEYS) delete process.env[key];
    process.env.ERROR_ALERTS_ENABLED = 'true';
    email = { sendAlertEmail: jest.fn().mockResolvedValue(true) };
    prisma = {
      user: {
        findMany: jest.fn().mockResolvedValue([{ email: 'admin@example.com' }]),
      },
      systemSettings: {
        findUnique: jest.fn().mockResolvedValue({ organizationName: 'Acme' }),
      },
    };
    service = new ErrorAlertsService(email as never, prisma as never);
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  it('envoie une alerte aux admins actifs pour une erreur 500', async () => {
    await expect(service.report(report())).resolves.toBe(true);
    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ isActive: true, isReadOnly: false }),
      }),
    );
    const mail = email.sendAlertEmail.mock.calls[0][0];
    expect(mail.to).toEqual(['admin@example.com']);
    expect(mail.subject).toContain('Acme');
    expect(mail.subject).toContain('GET /api/v1/tickets/:id');
    expect(mail.html).not.toContain('token=secret');
    expect(mail.text).toContain('connexion à la base perdue');
  });

  it('ignore les erreurs sous 500', async () => {
    await expect(service.report(report({ statusCode: 404 }))).resolves.toBe(
      false,
    );
    expect(email.sendAlertEmail).not.toHaveBeenCalled();
  });

  it('est coupé par ERROR_ALERTS_ENABLED=false', async () => {
    process.env.ERROR_ALERTS_ENABLED = 'false';
    await expect(service.report(report())).resolves.toBe(false);
    expect(email.sendAlertEmail).not.toHaveBeenCalled();
  });

  it('reste coupé pendant les tests automatisés, sauf demande explicite', () => {
    delete process.env.ERROR_ALERTS_ENABLED;
    process.env.NODE_ENV = 'test';
    expect(service.isEnabled()).toBe(false);
    process.env.ERROR_ALERTS_ENABLED = 'true';
    expect(service.isEnabled()).toBe(true);
  });

  it('utilise ERROR_ALERTS_TO quand il est défini', async () => {
    process.env.ERROR_ALERTS_TO = 'ops@example.com, , dev@example.com';
    await service.report(report());
    expect(prisma.user.findMany).not.toHaveBeenCalled();
    expect(email.sendAlertEmail.mock.calls[0][0].to).toEqual([
      'ops@example.com',
      'dev@example.com',
    ]);
  });

  it("ne signale la même erreur qu'une fois par période, puis annonce les erreurs tues", async () => {
    const t0 = Date.UTC(2026, 11, 16, 15, 0, 0);
    await service.report(report(), t0);
    await service.report(report(), t0 + 60_000);
    await service.report(report(), t0 + 2 * 60_000);
    expect(email.sendAlertEmail).toHaveBeenCalledTimes(1);

    await service.report(report(), t0 + 31 * 60_000);
    expect(email.sendAlertEmail).toHaveBeenCalledTimes(2);
    expect(email.sendAlertEmail.mock.calls[1][0].text).toContain(
      '2 autre(s) erreur(s)',
    );
  });

  it('plafonne le nombre d’alertes par heure, toutes erreurs confondues', async () => {
    process.env.ERROR_ALERTS_MAX_PER_HOUR = '2';
    const t0 = Date.UTC(2026, 11, 16, 15, 0, 0);
    for (let i = 0; i < 5; i += 1) {
      await service.report(
        report({ path: `/api/v1/route-${i}` }),
        t0 + i * 1000,
      );
    }
    expect(email.sendAlertEmail).toHaveBeenCalledTimes(2);
    await service.report(report({ path: '/api/v1/autre' }), t0 + 61 * 60_000);
    expect(email.sendAlertEmail).toHaveBeenCalledTimes(3);
  });

  it('ne lève jamais, même si l’envoi échoue', async () => {
    email.sendAlertEmail.mockRejectedValue(new Error('quota Resend atteint'));
    await expect(service.report(report())).resolves.toBe(false);
  });

  it("n'envoie rien sans destinataire", async () => {
    prisma.user.findMany.mockResolvedValue([]);
    await expect(service.report(report())).resolves.toBe(false);
    expect(email.sendAlertEmail).not.toHaveBeenCalled();
  });
});

describe('normalizePath', () => {
  it('regroupe les identifiants et retire la chaîne de requête', () => {
    expect(
      normalizePath(
        '/api/v1/tickets/3f2b6c1e-8a4d-4f0e-9b2a-1c3d5e7f9a0b/comments/12?x=1',
      ),
    ).toBe('/api/v1/tickets/:id/comments/:n');
  });
});
