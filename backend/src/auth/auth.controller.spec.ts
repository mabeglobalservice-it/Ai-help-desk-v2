import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { MfaService } from './mfa.service';
import { PasswordResetService } from './password-reset.service';

// docs/14-plan-deploiement-cloud.md §2 : en production (Render), frontend
// et backend sont deux sous-domaines *.onrender.com distincts — des "sites"
// différents au sens moderne (Public Suffix List), contrairement au dev
// local où les deux tournent sur localhost. Le cookie refreshToken doit
// donc avoir des attributs SameSite/Secure différents selon l'environnement
// pour continuer à être envoyé sur les appels credentialed cross-site vers
// /auth/refresh, sans quoi le rafraîchissement du token échoue
// silencieusement en production (voir setRefreshTokenCookie).
describe('AuthController — attributs du cookie refreshToken', () => {
  let controller: AuthController;
  let authService: { login: jest.Mock; loginWithMfa: jest.Mock };
  let res: { cookie: jest.Mock };
  let fakeReq: { ip: string; headers: Record<string, string> };
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(async () => {
    authService = {
      login: jest.fn().mockResolvedValue({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
        user: { id: 'user-1' },
      }),
      loginWithMfa: jest.fn().mockResolvedValue({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
        mfaSetupRequired: false,
        user: { id: 'user-1' },
      }),
    };
    res = { cookie: jest.fn() };
    fakeReq = { ip: '203.0.113.7', headers: { 'user-agent': 'Jest' } };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: PasswordResetService, useValue: {} },
        { provide: MfaService, useValue: {} },
        {
          provide: ConfigService,
          useValue: { get: jest.fn().mockReturnValue('30') },
        },
      ],
    }).compile();

    controller = module.get(AuthController);
  });

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
  });

  it('uses SameSite=lax and Secure=false in development (same-site localhost)', async () => {
    process.env.NODE_ENV = 'development';

    await controller.login(
      { email: 'a@test.com', password: 'x' },
      fakeReq as any,
      res as any,
    );

    expect(res.cookie).toHaveBeenCalledWith(
      'refreshToken',
      'refresh-token',
      expect.objectContaining({ sameSite: 'lax', secure: false }),
    );
  });

  it('uses SameSite=none and Secure=true in production (cross-site *.onrender.com)', async () => {
    process.env.NODE_ENV = 'production';

    await controller.login(
      { email: 'a@test.com', password: 'x' },
      fakeReq as any,
      res as any,
    );

    expect(res.cookie).toHaveBeenCalledWith(
      'refreshToken',
      'refresh-token',
      expect.objectContaining({ sameSite: 'none', secure: true }),
    );
  });

  it("passes the caller's IP address and browser to the login journal", async () => {
    await controller.login(
      { email: 'a@test.com', password: 'x' },
      fakeReq as any,
      res as any,
    );

    expect(authService.login).toHaveBeenCalledWith('a@test.com', 'x', {
      ipAddress: '203.0.113.7',
      userAgent: 'Jest',
    });
  });

  describe('double authentification (étape 5)', () => {
    it("ne pose aucun cookie tant que le code n'est pas validé", async () => {
      authService.login.mockResolvedValue({
        mfaRequired: true,
        mfaToken: 'mfa.step.token',
      });

      const result = await controller.login(
        { email: 'admin@test.com', password: 'correct' },
        fakeReq as any,
        res as any,
      );

      expect(result).toEqual({ mfaRequired: true, mfaToken: 'mfa.step.token' });
      expect(res.cookie).not.toHaveBeenCalled();
    });

    it('pose le cookie après le bon code, sans renvoyer le refresh token', async () => {
      const result = await controller.loginWithMfa(
        { mfaToken: 'mfa.step.token', code: '123456' },
        fakeReq as any,
        res as any,
      );

      expect(authService.loginWithMfa).toHaveBeenCalledWith(
        'mfa.step.token',
        '123456',
        { ipAddress: '203.0.113.7', userAgent: 'Jest' },
      );
      expect(res.cookie).toHaveBeenCalledWith(
        'refreshToken',
        'refresh-token',
        expect.any(Object),
      );
      expect(result).not.toHaveProperty('refreshToken');
    });
  });
});
