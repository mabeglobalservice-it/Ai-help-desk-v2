import { BadRequestException } from '@nestjs/common';
import { createHash } from 'crypto';
import * as bcrypt from 'bcrypt';
import { PasswordResetService } from './password-reset.service';

jest.mock('bcrypt', () => ({ hash: jest.fn().mockResolvedValue('new-hash') }));

const flush = () => new Promise((resolve) => setImmediate(resolve));
const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

describe('PasswordResetService', () => {
  let prisma: {
    user: { findUnique: jest.Mock; update: jest.Mock };
    passwordResetToken: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      updateMany: jest.Mock;
      create: jest.Mock;
      deleteMany: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let emailService: { isEnabled: jest.Mock; sendPasswordResetEmail: jest.Mock };
  let authService: { revokeAllSessions: jest.Mock };
  let auditLogService: { record: jest.Mock };
  let service: PasswordResetService;

  const user = {
    id: 'user-1',
    email: 'nathalie@example.com',
    displayName: 'Nathalie',
    passwordHash: 'old-hash',
    isActive: true,
    isReadOnly: false,
  };

  beforeEach(() => {
    prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue(user),
        update: jest.fn().mockResolvedValue({}),
      },
      passwordResetToken: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        create: jest.fn().mockResolvedValue({}),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      $transaction: jest.fn().mockImplementation((ops) => Promise.all(ops)),
    };
    emailService = {
      isEnabled: jest.fn().mockResolvedValue(true),
      sendPasswordResetEmail: jest.fn().mockResolvedValue(undefined),
    };
    authService = { revokeAllSessions: jest.fn().mockResolvedValue(undefined) };
    auditLogService = { record: jest.fn().mockResolvedValue(undefined) };
    const config = {
      get: jest.fn((key: string, fallback?: string) =>
        key === 'FRONTEND_URL' ? 'https://app.example.com/' : fallback,
      ),
    };
    service = new PasswordResetService(
      prisma as any,
      config as any,
      emailService as any,
      authService as any,
      auditLogService as any,
    );
  });

  describe('requestReset', () => {
    it('envoie un lien dont seul le hash du jeton est stocké', async () => {
      service.requestReset(user.email);
      await flush();
      await flush();

      expect(emailService.sendPasswordResetEmail).toHaveBeenCalledTimes(1);
      const { resetUrl } = emailService.sendPasswordResetEmail.mock.calls[0][0];
      expect(resetUrl).toMatch(
        /^https:\/\/app\.example\.com\/reset-password#token=[0-9a-f]{64}$/,
      );
      const rawToken = resetUrl.split('#token=')[1];
      const created = prisma.passwordResetToken.create.mock.calls[0][0].data;
      expect(created.tokenHash).toBe(sha256(rawToken));
      expect(created.tokenHash).not.toBe(rawToken);
      expect(created.expiresAt.getTime()).toBeGreaterThan(Date.now());
    });

    it.each([
      ['inconnu', null],
      ['désactivé', { ...user, isActive: false }],
      ['visiteur en lecture seule', { ...user, isReadOnly: true }],
      ['de démonstration', { ...user, email: 'superviseur@demo.example' }],
      ['sans mot de passe local', { ...user, passwordHash: null }],
    ])("n'envoie rien pour un compte %s", async (_label, found) => {
      prisma.user.findUnique.mockResolvedValue(found);
      service.requestReset('quelquun@example.com');
      await flush();
      await flush();
      expect(emailService.sendPasswordResetEmail).not.toHaveBeenCalled();
      expect(prisma.passwordResetToken.create).not.toHaveBeenCalled();
    });

    it('ne renvoie pas de courriel si une demande date de moins de 2 minutes', async () => {
      prisma.passwordResetToken.findMany.mockResolvedValue([
        { createdAt: new Date(Date.now() - 30_000) },
      ]);
      service.requestReset(user.email);
      await flush();
      await flush();
      expect(emailService.sendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it("ne crée aucun jeton si l'envoi de courriel n'est pas configuré", async () => {
      emailService.isEnabled.mockResolvedValue(false);
      service.requestReset(user.email);
      await flush();
      await flush();
      expect(prisma.passwordResetToken.create).not.toHaveBeenCalled();
    });
  });

  describe('resetPassword', () => {
    const rawToken = 'a'.repeat(64);
    const validToken = {
      id: 'token-1',
      userId: user.id,
      usedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user,
    };

    it('change le mot de passe, consomme le jeton et ferme toutes les sessions', async () => {
      prisma.passwordResetToken.findUnique.mockResolvedValue(validToken);

      await service.resetPassword(rawToken, 'nouveau-mot-de-passe');

      expect(prisma.passwordResetToken.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { tokenHash: sha256(rawToken) } }),
      );
      expect(bcrypt.hash).toHaveBeenCalledWith('nouveau-mot-de-passe', 10);
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: user.id },
        data: { passwordHash: 'new-hash', passwordChangedAt: expect.any(Date) },
      });
      expect(authService.revokeAllSessions).toHaveBeenCalledWith(user.id);
      expect(auditLogService.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'PASSWORD_RESET_COMPLETED' }),
      );
    });

    it.each([
      ['inconnu', null],
      ['déjà utilisé', { ...validToken, usedAt: new Date() }],
      ['expiré', { ...validToken, expiresAt: new Date(Date.now() - 1000) }],
      ['du visiteur', { ...validToken, user: { ...user, isReadOnly: true } }],
    ])('refuse un jeton %s', async (_label, stored) => {
      prisma.passwordResetToken.findUnique.mockResolvedValue(stored);
      await expect(
        service.resetPassword(rawToken, 'nouveau-mot-de-passe'),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('refuse un second usage concurrent du même jeton', async () => {
      prisma.passwordResetToken.findUnique.mockResolvedValue(validToken);
      prisma.passwordResetToken.updateMany.mockResolvedValueOnce({ count: 0 });
      await expect(
        service.resetPassword(rawToken, 'nouveau-mot-de-passe'),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });
  });
});
