import { Test, TestingModule } from '@nestjs/testing';
import { HttpException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { AuthService, LoginResult, MFA_MAX_FAILURES } from './auth.service';
import { MfaService } from './mfa.service';
import { LoginEventsService } from './login-events.service';
import { PrismaService } from '../prisma/prisma.service';
import { LoginEventReason, Role } from '../../generated/prisma/client';

jest.mock('bcrypt', () => ({ compare: jest.fn() }));

// Connexion terminée (pas d'étape de double authentification en attente).
function completed(result: LoginResult) {
  if (result.mfaRequired) {
    throw new Error('connexion en attente du code de double authentification');
  }
  return result;
}

describe('AuthService', () => {
  let service: AuthService;
  let prisma: {
    user: { findUnique: jest.Mock };
    loginEvent: { count: jest.Mock };
    refreshToken: {
      create: jest.Mock;
      findFirst: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
      deleteMany: jest.Mock;
    };
  };
  let jwtService: { signAsync: jest.Mock; verifyAsync: jest.Mock };
  let loginEvents: { record: jest.Mock };
  let mfaService: { needsSetup: jest.Mock; verifySecondFactor: jest.Mock };

  const activeUser = {
    id: 'user-1',
    email: 'employee@test.com',
    displayName: 'Test Employee',
    role: Role.EMPLOYEE,
    passwordHash: 'hashed',
    isActive: true,
  };

  beforeEach(async () => {
    prisma = {
      user: { findUnique: jest.fn() },
      loginEvent: { count: jest.fn().mockResolvedValue(0) },
      refreshToken: {
        create: jest.fn().mockResolvedValue({}),
        findFirst: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    jwtService = {
      signAsync: jest.fn().mockResolvedValue('signed.jwt.token'),
      verifyAsync: jest.fn(),
    };
    loginEvents = { record: jest.fn().mockResolvedValue(undefined) };
    mfaService = {
      needsSetup: jest.fn().mockResolvedValue(false),
      verifySecondFactor: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: jwtService },
        { provide: LoginEventsService, useValue: loginEvents },
        { provide: MfaService, useValue: mfaService },
        {
          provide: ConfigService,
          useValue: { get: jest.fn().mockReturnValue('30') },
        },
      ],
    }).compile();

    service = module.get(AuthService);
    jest.clearAllMocks();
    (bcrypt.compare as jest.Mock).mockResolvedValue(true);
    prisma.loginEvent.count.mockResolvedValue(0);
    mfaService.needsSetup.mockResolvedValue(false);
    jwtService.signAsync.mockResolvedValue('signed.jwt.token');
  });

  describe('login', () => {
    it('rejects an unknown email', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.login('nobody@test.com', 'whatever'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('rejects a user with no password set (SSO-only account)', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...activeUser,
        passwordHash: null,
      });

      await expect(service.login(activeUser.email, 'whatever')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('rejects an inactive user', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...activeUser,
        isActive: false,
      });

      await expect(service.login(activeUser.email, 'whatever')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('rejects a wrong password', async () => {
      prisma.user.findUnique.mockResolvedValue(activeUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(service.login(activeUser.email, 'wrong')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('returns tokens and the safe user profile on success', async () => {
      prisma.user.findUnique.mockResolvedValue(activeUser);

      const result = completed(
        await service.login(activeUser.email, 'correct'),
      );

      expect(result.accessToken).toBe('signed.jwt.token');
      expect(typeof result.refreshToken).toBe('string');
      expect(result.user).toEqual({
        id: activeUser.id,
        email: activeUser.email,
        displayName: activeUser.displayName,
        role: activeUser.role,
      });
      // the raw password hash must never leak into the response
      expect(result.user).not.toHaveProperty('passwordHash');
      expect(prisma.refreshToken.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ userId: activeUser.id }),
        }),
      );
    });
  });

  // Étape 4.3 : journal des connexions.
  describe('login — journal des connexions', () => {
    const context = { ipAddress: '203.0.113.7', userAgent: 'Jest' };

    it('inscrit une connexion réussie avec le compte, l’IP et le navigateur', async () => {
      prisma.user.findUnique.mockResolvedValue(activeUser);

      await service.login(activeUser.email, 'correct', context);

      expect(loginEvents.record).toHaveBeenCalledWith({
        email: activeUser.email,
        userId: activeUser.id,
        success: true,
        reason: 'SUCCESS',
        ...context,
      });
    });

    it('masque l’email tapé quand le compte est inconnu', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.login('Nobody@Test.com', 'whatever', context),
      ).rejects.toThrow('Identifiants invalides');

      expect(loginEvents.record).toHaveBeenCalledWith({
        email: 'n***@test.com',
        userId: null,
        success: false,
        reason: 'UNKNOWN_EMAIL',
        ...context,
      });
    });

    it.each([
      ['WRONG_PASSWORD', {}, false],
      ['ACCOUNT_DISABLED', { isActive: false }, true],
      ['NO_PASSWORD', { passwordHash: null }, true],
    ])(
      'inscrit la raison %s sans la révéler à la personne',
      async (reason, override, passwordOk) => {
        prisma.user.findUnique.mockResolvedValue({
          ...activeUser,
          ...override,
        });
        (bcrypt.compare as jest.Mock).mockResolvedValue(passwordOk);

        await expect(
          service.login(activeUser.email, 'x', context),
        ).rejects.toThrow('Identifiants invalides');

        expect(loginEvents.record).toHaveBeenCalledWith(
          expect.objectContaining({
            userId: activeUser.id,
            success: false,
            reason,
          }),
        );
        expect(prisma.refreshToken.create).not.toHaveBeenCalled();
      },
    );
  });

  describe('login — comptes de démonstration', () => {
    const originalFlag = process.env.DEMO_STAFF_LOGIN_ENABLED;
    afterEach(() => {
      if (originalFlag === undefined)
        delete process.env.DEMO_STAFF_LOGIN_ENABLED;
      else process.env.DEMO_STAFF_LOGIN_ENABLED = originalFlag;
    });

    it('refuse un compte de démo non lecture seule, même avec le bon mot de passe', async () => {
      delete process.env.DEMO_STAFF_LOGIN_ENABLED;
      prisma.user.findUnique.mockResolvedValue({
        ...activeUser,
        email: 'superviseur@demo.example',
        isReadOnly: false,
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      await expect(
        service.login('superviseur@demo.example', 'correct'),
      ).rejects.toThrow(UnauthorizedException);
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('accepte le visiteur en lecture seule', async () => {
      delete process.env.DEMO_STAFF_LOGIN_ENABLED;
      prisma.user.findUnique.mockResolvedValue({
        ...activeUser,
        email: 'visiteur@demo.example',
        isReadOnly: true,
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      const result = completed(
        await service.login('visiteur@demo.example', 'correct'),
      );
      expect(result.accessToken).toBe('signed.jwt.token');
    });

    it('accepte les comptes de démo quand DEMO_STAFF_LOGIN_ENABLED=true', async () => {
      process.env.DEMO_STAFF_LOGIN_ENABLED = 'true';
      prisma.user.findUnique.mockResolvedValue({
        ...activeUser,
        email: 'superviseur@demo.example',
        isReadOnly: false,
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      const result = completed(
        await service.login('superviseur@demo.example', 'correct'),
      );
      expect(result.accessToken).toBe('signed.jwt.token');
    });
  });

  describe('double authentification (étape 5)', () => {
    const mfaUser = {
      ...activeUser,
      role: Role.ADMIN,
      isReadOnly: false,
      mfaSecret: 'v1:chiffré',
      mfaEnabledAt: new Date('2026-12-15T10:00:00Z'),
      mfaLastUsedStep: null,
      mfaRecoveryCodes: [],
    };
    const context = { ipAddress: '203.0.113.7', userAgent: 'Jest' };

    it('demande le code après le bon mot de passe, sans session ni entrée au journal', async () => {
      prisma.user.findUnique.mockResolvedValue(mfaUser);
      jwtService.signAsync.mockResolvedValue('mfa.step.token');

      const result = await service.login(mfaUser.email, 'correct', context);

      expect(result).toEqual({ mfaRequired: true, mfaToken: 'mfa.step.token' });
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
      expect(loginEvents.record).not.toHaveBeenCalled();
      // Jeton d'étape signé avec une clé distincte des jetons d'accès.
      const [payload, options] = jwtService.signAsync.mock.calls[0];
      expect(payload).toEqual({ sub: mfaUser.id, purpose: 'mfa-login' });
      expect(options.secret).toMatch(/:mfa-login$/);
      expect(options.expiresIn).toBe('5m');
    });

    it("refuse un jeton d'étape invalide ou expiré", async () => {
      jwtService.verifyAsync.mockRejectedValue(new Error('jwt expired'));

      await expect(
        service.loginWithMfa('expired', '123456', context),
      ).rejects.toThrow(UnauthorizedException);
      expect(mfaService.verifySecondFactor).not.toHaveBeenCalled();
    });

    it('refuse un jeton signé pour un autre usage', async () => {
      jwtService.verifyAsync.mockResolvedValue({ sub: mfaUser.id });

      await expect(
        service.loginWithMfa('access.token', '123456', context),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('inscrit un code faux au journal et refuse la connexion', async () => {
      jwtService.verifyAsync.mockResolvedValue({
        sub: mfaUser.id,
        purpose: 'mfa-login',
      });
      prisma.user.findUnique.mockResolvedValue(mfaUser);
      mfaService.verifySecondFactor.mockResolvedValue(null);

      await expect(
        service.loginWithMfa('step', '000000', context),
      ).rejects.toThrow(UnauthorizedException);
      expect(loginEvents.record).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: mfaUser.id,
          success: false,
          reason: LoginEventReason.WRONG_MFA_CODE,
          ipAddress: '203.0.113.7',
        }),
      );
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('bloque les essais après trop de codes faux en 15 minutes', async () => {
      jwtService.verifyAsync.mockResolvedValue({
        sub: mfaUser.id,
        purpose: 'mfa-login',
      });
      prisma.user.findUnique.mockResolvedValue(mfaUser);
      prisma.loginEvent.count.mockResolvedValue(MFA_MAX_FAILURES);

      const attempt = service.loginWithMfa('step', '123456', context);
      await expect(attempt).rejects.toThrow(HttpException);
      await expect(attempt).rejects.toMatchObject({ status: 429 });
      expect(mfaService.verifySecondFactor).not.toHaveBeenCalled();
      expect(loginEvents.record).toHaveBeenCalledWith(
        expect.objectContaining({
          reason: LoginEventReason.MFA_TOO_MANY_ATTEMPTS,
        }),
      );
    });

    it('ouvre la session avec le bon code', async () => {
      jwtService.verifyAsync.mockResolvedValue({
        sub: mfaUser.id,
        purpose: 'mfa-login',
      });
      prisma.user.findUnique.mockResolvedValue(mfaUser);
      mfaService.verifySecondFactor.mockResolvedValue('totp');

      const result = completed(
        await service.loginWithMfa('step', '123456', context),
      );

      expect(result.accessToken).toBe('signed.jwt.token');
      expect(prisma.refreshToken.create).toHaveBeenCalled();
      expect(loginEvents.record).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          reason: LoginEventReason.SUCCESS,
        }),
      );
    });

    it('distingue au journal une connexion par code de secours', async () => {
      jwtService.verifyAsync.mockResolvedValue({
        sub: mfaUser.id,
        purpose: 'mfa-login',
      });
      prisma.user.findUnique.mockResolvedValue(mfaUser);
      mfaService.verifySecondFactor.mockResolvedValue('recovery');

      await service.loginWithMfa('step', 'ABCD-EFGH', context);

      expect(loginEvents.record).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          reason: LoginEventReason.SUCCESS_RECOVERY_CODE,
        }),
      );
    });

    it("signale à l'admin sans double authentification qu'il doit l'activer", async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...activeUser,
        role: Role.ADMIN,
        mfaSecret: null,
        mfaEnabledAt: null,
      });
      mfaService.needsSetup.mockResolvedValue(true);

      const result = completed(
        await service.login(activeUser.email, 'correct'),
      );

      expect(result.mfaSetupRequired).toBe(true);
      expect(result.accessToken).toBe('signed.jwt.token');
    });
  });

  describe('revokeAllSessions', () => {
    it("révoque tous les refresh tokens actifs de l'utilisateur", async () => {
      await service.revokeAllSessions('user-1');
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', revoked: false },
        data: { revoked: true },
      });
    });
  });

  describe('refresh', () => {
    const storedToken = {
      id: 'rt-1',
      revoked: false,
      expiresAt: new Date(Date.now() + 60_000),
      user: activeUser,
    };

    it('rejects an unknown token', async () => {
      prisma.refreshToken.findFirst.mockResolvedValue(null);

      await expect(service.refresh('bogus')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('rejects an already-revoked token', async () => {
      prisma.refreshToken.findFirst.mockResolvedValue({
        ...storedToken,
        revoked: true,
      });

      await expect(service.refresh('used-already')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('rejects an expired token', async () => {
      prisma.refreshToken.findFirst.mockResolvedValue({
        ...storedToken,
        expiresAt: new Date(Date.now() - 1_000),
      });

      await expect(service.refresh('expired')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('rejects a token belonging to a now-inactive user', async () => {
      prisma.refreshToken.findFirst.mockResolvedValue({
        ...storedToken,
        user: { ...activeUser, isActive: false },
      });

      await expect(service.refresh('valid-but-deactivated')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('rotates the token: revokes the presented one and issues a fresh pair', async () => {
      prisma.refreshToken.findFirst.mockResolvedValue(storedToken);

      const result = await service.refresh('valid-token');

      expect(prisma.refreshToken.update).toHaveBeenCalledWith({
        where: { id: 'rt-1' },
        data: { revoked: true },
      });
      expect(result.accessToken).toBe('signed.jwt.token');
      expect(typeof result.refreshToken).toBe('string');
    });
  });

  describe('logout', () => {
    it('revokes only the matching token for that user, and never throws', async () => {
      await expect(
        service.logout('user-1', 'some-token'),
      ).resolves.toBeUndefined();

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { tokenHash: expect.any(String), userId: 'user-1' },
        data: { revoked: true },
      });
    });
  });

  // docs/08-schema-base-de-donnees.md §7: purge automatique des sessions/
  // refresh_tokens expirés
  describe('purgeExpiredRefreshTokens', () => {
    it('deletes tokens that are revoked or past their expiry', async () => {
      await service.purgeExpiredRefreshTokens();

      expect(prisma.refreshToken.deleteMany).toHaveBeenCalledWith({
        where: {
          OR: [{ revoked: true }, { expiresAt: { lt: expect.any(Date) } }],
        },
      });
    });

    it('never throws, even if nothing needed purging', async () => {
      prisma.refreshToken.deleteMany.mockResolvedValue({ count: 0 });

      await expect(
        service.purgeExpiredRefreshTokens(),
      ).resolves.toBeUndefined();
    });
  });
});
