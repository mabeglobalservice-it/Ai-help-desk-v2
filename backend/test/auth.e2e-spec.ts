import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { SchedulerRegistry } from '@nestjs/schedule';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types';
import * as bcrypt from 'bcrypt';
import { createHash } from 'crypto';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { Role } from '../generated/prisma/client';
import { apiRequest } from './support/api-request';

// docs/07 §9 : le refresh token voyage exclusivement via un cookie httpOnly
// scope a /auth, jamais dans le corps JSON ni lisible par du JS cote client.
function extractRefreshTokenCookie(res: request.Response): string {
  const setCookie = res.headers['set-cookie'] as unknown as
    string[] | undefined;
  const raw = setCookie?.find((c) => c.startsWith('refreshToken='));
  if (!raw) throw new Error('refreshToken cookie not set');
  return raw;
}

// Critical-path e2e coverage for auth: real HTTP round-trip through the
// JwtAuthGuard/RolesGuard/ThrottlerGuard stack registered on AppModule,
// which unit tests on AuthService alone can't exercise.
describe('Auth (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const activeEmail = 'e2e-active-employee@test.com';
  const inactiveEmail = 'e2e-inactive-employee@test.com';
  const password = 'CorrectHorseBattery1!';

  let activeUserId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    await app.init();

    prisma = app.get(PrismaService);
    const passwordHash = await bcrypt.hash(password, 10);

    const activeUser = await prisma.user.create({
      data: {
        email: activeEmail,
        passwordHash,
        displayName: 'E2E Active Employee',
        role: Role.EMPLOYEE,
        isActive: true,
      },
    });
    activeUserId = activeUser.id;

    await prisma.user.create({
      data: {
        email: inactiveEmail,
        passwordHash,
        displayName: 'E2E Inactive Employee',
        role: Role.EMPLOYEE,
        isActive: false,
      },
    });
  });

  afterAll(async () => {
    await prisma.refreshToken.deleteMany({
      where: { user: { email: { in: [activeEmail, inactiveEmail] } } },
    });
    await prisma.user.deleteMany({
      where: { email: { in: [activeEmail, inactiveEmail] } },
    });
    // @nestjs/schedule never stops its registered cron jobs on app.close()
    // (SLA breach check, refresh-token purge) — their timers otherwise keep
    // the process alive past teardown, which can make Jest force-exit a
    // worker mid-test and corrupt shared DB state for whichever e2e file
    // was running at the time.
    for (const job of app.get(SchedulerRegistry).getCronJobs().values()) {
      await job.stop();
    }
    await app.close();
  });

  it('rejects a login with the wrong password', async () => {
    await apiRequest(app)
      .post('/auth/login')
      .send({ email: activeEmail, password: 'wrong-password' })
      .expect(401);
  });

  it('rejects a login for a deactivated account', async () => {
    await apiRequest(app)
      .post('/auth/login')
      .send({ email: inactiveEmail, password })
      .expect(401);
  });

  let accessToken: string;
  let refreshTokenCookie: string;

  it('logs in successfully, returns an access token and sets an httpOnly refresh cookie', async () => {
    const res = await apiRequest(app)
      .post('/auth/login')
      .send({ email: activeEmail, password })
      .expect(200);

    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.refreshToken).toBeUndefined();
    expect(res.body.user).toEqual(
      expect.objectContaining({ id: activeUserId, email: activeEmail }),
    );

    refreshTokenCookie = extractRefreshTokenCookie(res);
    expect(refreshTokenCookie).toContain('HttpOnly');
    expect(refreshTokenCookie).toContain('Path=/api/v1/auth');

    accessToken = res.body.accessToken;
  });

  it('rejects /auth/me without a bearer token', async () => {
    await apiRequest(app).get('/auth/me').expect(401);
  });

  it('returns the current user for /auth/me with a valid bearer token', async () => {
    const res = await apiRequest(app)
      .get('/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(res.body).toEqual(
      expect.objectContaining({ userId: activeUserId, role: Role.EMPLOYEE }),
    );
  });

  it('rejects /auth/refresh without a refresh cookie', async () => {
    await apiRequest(app).post('/auth/refresh').expect(401);
  });

  let rotatedRefreshTokenCookie: string;

  it('rotates the refresh token cookie on /auth/refresh', async () => {
    const res = await apiRequest(app)
      .post('/auth/refresh')
      .set('Cookie', refreshTokenCookie)
      .expect(200);

    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.refreshToken).toBeUndefined();

    rotatedRefreshTokenCookie = extractRefreshTokenCookie(res);
    expect(rotatedRefreshTokenCookie).not.toBe(refreshTokenCookie);
  });

  it('rejects reusing a refresh token that was already rotated', async () => {
    await apiRequest(app)
      .post('/auth/refresh')
      .set('Cookie', refreshTokenCookie)
      .expect(401);
  });

  it('revokes the refresh token on logout, after which it can no longer be used', async () => {
    await apiRequest(app)
      .post('/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Cookie', rotatedRefreshTokenCookie)
      .expect(200);

    await apiRequest(app)
      .post('/auth/refresh')
      .set('Cookie', rotatedRefreshTokenCookie)
      .expect(401);
  });

  // Limite de 5 connexions par minute : le test de désactivation réutilise
  // le jeton obtenu après la réinitialisation.
  let accessTokenAfterReset: string;

  describe('mot de passe oublié', () => {
    const newPassword = 'NouveauMotDePasse-2026';
    const rawToken = 'b'.repeat(64);

    it("répond pareil que l'adresse existe ou non", async () => {
      const known = await apiRequest(app)
        .post('/auth/forgot-password')
        .send({ email: activeEmail })
        .expect(202);
      const unknown = await apiRequest(app)
        .post('/auth/forgot-password')
        .send({ email: 'personne-e2e@test.com' })
        .expect(202);
      expect(known.body).toEqual(unknown.body);
    });

    it("indique si l'envoi de courriel est configuré", async () => {
      const res = await apiRequest(app)
        .get('/auth/password-reset/status')
        .expect(200);
      // Pas de RESEND_API_KEY en test : repli « contactez l'administrateur ».
      expect(res.body).toEqual({ emailEnabled: false });
    });

    it('refuse un jeton inconnu', async () => {
      await apiRequest(app)
        .post('/auth/reset-password')
        .send({ token: 'c'.repeat(64), newPassword })
        .expect(400);
    });

    it('change le mot de passe avec un jeton valide et ferme les sessions ouvertes', async () => {
      const login = await apiRequest(app)
        .post('/auth/login')
        .send({ email: activeEmail, password })
        .expect(200);
      const oldAccessToken = login.body.accessToken as string;
      const oldRefreshCookie = extractRefreshTokenCookie(login);

      await prisma.passwordResetToken.create({
        data: {
          userId: activeUserId,
          tokenHash: createHash('sha256').update(rawToken).digest('hex'),
          expiresAt: new Date(Date.now() + 10 * 60_000),
        },
      });
      // iat a une précision d'une seconde.
      await new Promise((resolve) => setTimeout(resolve, 1100));

      await apiRequest(app)
        .post('/auth/reset-password')
        .send({ token: rawToken, newPassword })
        .expect(200);

      await apiRequest(app)
        .get('/auth/me')
        .set('Authorization', `Bearer ${oldAccessToken}`)
        .expect(401);
      await apiRequest(app)
        .post('/auth/refresh')
        .set('Cookie', oldRefreshCookie)
        .expect(401);
      const relogin = await apiRequest(app)
        .post('/auth/login')
        .send({ email: activeEmail, password: newPassword })
        .expect(200);
      accessTokenAfterReset = relogin.body.accessToken as string;
    });

    it('refuse de réutiliser le même jeton', async () => {
      await apiRequest(app)
        .post('/auth/reset-password')
        .send({ token: rawToken, newPassword: 'EncoreUnAutre-2026' })
        .expect(400);
    });
  });

  it('applique une désactivation immédiatement, sans attendre la fin du jeton', async () => {
    await apiRequest(app)
      .get('/auth/me')
      .set('Authorization', `Bearer ${accessTokenAfterReset}`)
      .expect(200);
    await prisma.user.update({
      where: { id: activeUserId },
      data: { isActive: false },
    });
    await apiRequest(app)
      .get('/auth/me')
      .set('Authorization', `Bearer ${accessTokenAfterReset}`)
      .expect(401);
  });
});
