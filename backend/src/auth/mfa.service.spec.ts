import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { AuditLogService } from '../audit-log/audit-log.service';
import { PrismaService } from '../prisma/prisma.service';
import { Role } from '../../generated/prisma/client';
import {
  decryptMfaSecret,
  deriveMfaEncryptionKey,
  encryptMfaSecret,
  hashRecoveryCode,
} from './mfa-crypto';
import { MfaService } from './mfa.service';
import { base32Decode, currentTotpStep, generateTotpCode } from './totp';

jest.mock('bcrypt', () => ({ compare: jest.fn() }));

const JWT_SECRET = 'jwt-secret-de-test';
const KEY = deriveMfaEncryptionKey(undefined, JWT_SECRET);
const SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

describe('MfaService', () => {
  let service: MfaService;
  let prisma: {
    user: { findUnique: jest.Mock; update: jest.Mock; updateMany: jest.Mock };
    systemSettings: { findUnique: jest.Mock };
    refreshToken: { updateMany: jest.Mock };
  };
  let audit: { record: jest.Mock };

  const baseUser = {
    id: 'admin-1',
    email: 'admin@exemple.ca',
    role: Role.ADMIN,
    isReadOnly: false,
    passwordHash: 'hash',
    mfaSecret: null as string | null,
    mfaPendingSecret: null as string | null,
    mfaEnabledAt: null as Date | null,
    mfaLastUsedStep: null as number | null,
    mfaRecoveryCodes: [] as string[],
  };
  const enabledUser = () => ({
    ...baseUser,
    mfaSecret: encryptMfaSecret(SECRET, KEY),
    mfaEnabledAt: new Date('2026-12-15T10:00:00Z'),
    mfaRecoveryCodes: [
      hashRecoveryCode('ABCDEFGH'),
      hashRecoveryCode('JKMNPQRS'),
    ],
  });

  beforeEach(async () => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      systemSettings: {
        findUnique: jest.fn().mockResolvedValue({ requireAdminMfa: false }),
      },
      refreshToken: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
    };
    audit = { record: jest.fn().mockResolvedValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MfaService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditLogService, useValue: audit },
        {
          provide: ConfigService,
          useValue: {
            get: (name: string, fallback?: string) =>
              name === 'JWT_SECRET' ? JWT_SECRET : fallback,
          },
        },
      ],
    }).compile();
    service = module.get(MfaService);
    (bcrypt.compare as jest.Mock).mockResolvedValue(true);
  });

  describe('activation', () => {
    it("prépare une clé chiffrée et un lien pour l'application", async () => {
      prisma.user.findUnique.mockResolvedValue(baseUser);

      const result = await service.startSetup('admin-1');

      expect(result.otpauthUri).toMatch(/^otpauth:\/\/totp\//);
      const stored = prisma.user.update.mock.calls[0][0].data.mfaPendingSecret;
      const plain = decryptMfaSecret(stored, KEY);
      expect(result.secret.replace(/ /g, '')).toBe(plain);
      expect(stored).not.toContain(plain);
      expect(base32Decode(plain)).toHaveLength(20);
    });

    it('refuse de recommencer quand elle est déjà active', async () => {
      prisma.user.findUnique.mockResolvedValue(enabledUser());
      await expect(service.startSetup('admin-1')).rejects.toThrow(
        ConflictException,
      );
    });

    it('active avec le bon code et rend 10 codes de secours, stockés hachés', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...baseUser,
        mfaPendingSecret: encryptMfaSecret(SECRET, KEY),
      });
      const code = generateTotpCode(SECRET, currentTotpStep());

      const { recoveryCodes } = await service.confirmSetup('admin-1', code);

      expect(recoveryCodes).toHaveLength(10);
      const data = prisma.user.update.mock.calls[0][0].data;
      expect(data.mfaEnabledAt).toBeInstanceOf(Date);
      expect(data.mfaPendingSecret).toBeNull();
      expect(decryptMfaSecret(data.mfaSecret, KEY)).toBe(SECRET);
      expect(data.mfaRecoveryCodes).toHaveLength(10);
      expect(data.mfaRecoveryCodes).not.toContain(recoveryCodes[0]);
      expect(data.mfaRecoveryCodes[0]).toMatch(/^[0-9a-f]{64}$/);
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'MFA_ENABLED' }),
      );
    });

    it("n'active pas avec un code faux", async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...baseUser,
        mfaPendingSecret: encryptMfaSecret(SECRET, KEY),
      });
      await expect(service.confirmSetup('admin-1', '000000')).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.user.update).not.toHaveBeenCalled();
    });
  });

  describe('vérification du deuxième facteur', () => {
    it("accepte le code de l'application et retient son pas", async () => {
      const user = enabledUser();
      const step = currentTotpStep();
      const method = await service.verifySecondFactor(
        user,
        generateTotpCode(SECRET, step),
      );
      expect(method).toBe('totp');
      expect(prisma.user.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: { mfaLastUsedStep: step } }),
      );
    });

    it('refuse un code rejoué par une requête simultanée', async () => {
      prisma.user.updateMany.mockResolvedValue({ count: 0 });
      const method = await service.verifySecondFactor(
        enabledUser(),
        generateTotpCode(SECRET, currentTotpStep()),
      );
      expect(method).toBeNull();
    });

    it("accepte un code de secours une seule fois et l'enlève de la liste", async () => {
      const user = enabledUser();
      const method = await service.verifySecondFactor(user, 'abcd-efgh');
      expect(method).toBe('recovery');
      expect(prisma.user.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'admin-1',
          mfaRecoveryCodes: { has: hashRecoveryCode('ABCDEFGH') },
        },
        data: { mfaRecoveryCodes: [hashRecoveryCode('JKMNPQRS')] },
      });
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'MFA_RECOVERY_CODE_USED' }),
      );
    });

    it('refuse un code de secours inconnu', async () => {
      expect(
        await service.verifySecondFactor(enabledUser(), 'ZZZZ-ZZZZ'),
      ).toBeNull();
      expect(prisma.user.updateMany).not.toHaveBeenCalled();
    });

    it("refuse le code de l'application sans erreur quand la clé de chiffrement a changé, mais garde les codes de secours", async () => {
      const otherKey = deriveMfaEncryptionKey('une-autre-cle', JWT_SECRET);
      const user = {
        ...enabledUser(),
        mfaSecret: encryptMfaSecret(SECRET, otherKey),
      };
      const code = generateTotpCode(SECRET, currentTotpStep());
      expect(await service.verifySecondFactor(user, code)).toBeNull();
      expect(await service.verifySecondFactor(user, 'ABCD-EFGH')).toBe(
        'recovery',
      );
    });

    it("refuse tout code quand la double authentification n'est pas active", async () => {
      expect(await service.verifySecondFactor(baseUser, '123456')).toBeNull();
    });
  });

  describe('désactivation', () => {
    it('demande le mot de passe et un code, puis efface tout', async () => {
      prisma.user.findUnique.mockResolvedValue(enabledUser());
      await service.disable(
        'admin-1',
        'mot-de-passe',
        generateTotpCode(SECRET, currentTotpStep()),
      );
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'admin-1' },
        data: expect.objectContaining({
          mfaSecret: null,
          mfaEnabledAt: null,
          mfaRecoveryCodes: [],
        }),
      });
    });

    it('refuse avec un mauvais mot de passe', async () => {
      prisma.user.findUnique.mockResolvedValue(enabledUser());
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);
      await expect(
        service.disable(
          'admin-1',
          'faux',
          generateTotpCode(SECRET, currentTotpStep()),
        ),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('refuse pour un admin quand elle est exigée', async () => {
      prisma.user.findUnique.mockResolvedValue(enabledUser());
      prisma.systemSettings.findUnique.mockResolvedValue({
        requireAdminMfa: true,
      });
      await expect(
        service.disable('admin-1', 'mot-de-passe', '123456'),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('obligation pour les admins', () => {
    it("ne concerne qu'un admin sans double authentification quand le réglage est actif", async () => {
      prisma.systemSettings.findUnique.mockResolvedValue({
        requireAdminMfa: true,
      });
      expect(await service.needsSetup(baseUser)).toBe(true);
      expect(await service.needsSetup(enabledUser())).toBe(false);
      expect(
        await service.needsSetup({ ...baseUser, role: Role.TECHNICIAN }),
      ).toBe(false);
      expect(await service.needsSetup({ ...baseUser, isReadOnly: true })).toBe(
        false,
      );
    });

    it('ne bloque personne quand le réglage est désactivé', async () => {
      expect(await service.needsSetup(baseUser)).toBe(false);
    });
  });

  describe('remise à zéro par un admin', () => {
    it('efface la double authentification et déconnecte la personne', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'tech-1',
        mfaEnabledAt: new Date(),
      });
      await service.adminReset('tech-1', 'admin-1');
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'tech-1' },
        data: expect.objectContaining({ mfaSecret: null, mfaEnabledAt: null }),
      });
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'tech-1', revoked: false },
        data: { revoked: true },
      });
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'MFA_RESET_BY_ADMIN',
          actorId: 'admin-1',
          targetId: 'tech-1',
        }),
      );
    });

    it('refuse sur son propre compte', async () => {
      await expect(service.adminReset('admin-1', 'admin-1')).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});
