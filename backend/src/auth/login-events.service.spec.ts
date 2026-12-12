import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { LoginEventsService, maskEmail } from './login-events.service';

describe('LoginEventsService', () => {
  let service: LoginEventsService;
  let prisma: {
    loginEvent: {
      create: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      groupBy: jest.Mock;
      deleteMany: jest.Mock;
    };
  };
  const originalRetention = process.env.LOGIN_EVENTS_RETENTION_DAYS;

  beforeEach(async () => {
    prisma = {
      loginEvent: {
        create: jest.fn().mockResolvedValue({}),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        groupBy: jest.fn().mockResolvedValue([]),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LoginEventsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    service = module.get(LoginEventsService);
  });

  afterEach(() => {
    if (originalRetention === undefined)
      delete process.env.LOGIN_EVENTS_RETENTION_DAYS;
    else process.env.LOGIN_EVENTS_RETENTION_DAYS = originalRetention;
  });

  describe('maskEmail', () => {
    it('garde la première lettre et le domaine', () => {
      expect(maskEmail(' Jean.Tremblay@Exemple.CA ')).toBe('j***@exemple.ca');
    });

    it('masque tout ce qui ne ressemble pas à un email', () => {
      expect(maskEmail('MonMotDePasse123')).toBe('***');
      expect(maskEmail('@exemple.ca')).toBe('***');
      expect(maskEmail('jean@')).toBe('***');
    });
  });

  describe('record', () => {
    it('normalise l’email et coupe un navigateur trop long', async () => {
      await service.record({
        email: ' Admin@Test.com ',
        userId: 'user-1',
        success: true,
        reason: 'SUCCESS',
        ipAddress: '203.0.113.7',
        userAgent: 'x'.repeat(1000),
      });

      const data = prisma.loginEvent.create.mock.calls[0][0].data;
      expect(data.email).toBe('admin@test.com');
      expect(data.userAgent).toHaveLength(300);
      expect(data.ipAddress).toBe('203.0.113.7');
    });

    it('ne bloque jamais la connexion si le journal est indisponible', async () => {
      prisma.loginEvent.create.mockRejectedValue(new Error('db down'));

      await expect(
        service.record({
          email: 'a@test.com',
          userId: null,
          success: false,
          reason: 'UNKNOWN_EMAIL',
        }),
      ).resolves.toBeUndefined();
    });
  });

  describe('findAll', () => {
    it('filtre les échecs, l’email et les dates', async () => {
      await service.findAll({
        result: 'failure',
        email: ' Nathalie@ ',
        from: '2026-12-01',
        to: '2026-12-12',
      });

      const where = prisma.loginEvent.findMany.mock.calls[0][0].where;
      expect(where.success).toBe(false);
      expect(where.email).toEqual({ contains: 'nathalie@' });
      expect(where.createdAt.gte).toEqual(new Date('2026-12-01'));
      expect(where.createdAt.lte).toEqual(new Date('2026-12-12T23:59:59.999Z'));
    });

    it('résume les 24 dernières heures et signale les échecs répétés', async () => {
      prisma.loginEvent.count
        .mockResolvedValueOnce(12)
        .mockResolvedValueOnce(7);
      prisma.loginEvent.groupBy
        .mockResolvedValueOnce([
          { email: 'admin@test.com', _count: { _all: 6 } },
        ])
        .mockResolvedValueOnce([
          { ipAddress: '198.51.100.4', _count: { _all: 9 } },
        ]);

      const { summary } = await service.findAll({});

      expect(summary).toEqual({
        windowHours: 24,
        successes: 12,
        failures: 7,
        threshold: 5,
        suspiciousEmails: [{ email: 'admin@test.com', failures: 6 }],
        suspiciousIps: [{ ipAddress: '198.51.100.4', failures: 9 }],
      });
    });
  });

  describe('purgeOldEvents', () => {
    it('supprime les entrées plus vieilles que la durée de conservation', async () => {
      process.env.LOGIN_EVENTS_RETENTION_DAYS = '30';

      await service.purgeOldEvents();

      const cutoff: Date =
        prisma.loginEvent.deleteMany.mock.calls[0][0].where.createdAt.lt;
      const expected = Date.now() - 30 * 24 * 60 * 60 * 1000;
      expect(Math.abs(cutoff.getTime() - expected)).toBeLessThan(5_000);
    });
  });
});
