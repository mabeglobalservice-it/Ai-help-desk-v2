import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { ForgotPasswordDto, ResetPasswordDto } from './dto/password-reset.dto';
import { PasswordResetService } from './password-reset.service';
import { AllowReadOnly } from './decorators/read-only.decorator';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

const REFRESH_TOKEN_COOKIE = 'refreshToken';
// docs/07 §9 : le refresh token ne doit jamais etre lisible par du JS
// (cookie httpOnly). Le path est restreint au prefixe /auth (sous /api/v1,
// docs/11 §1) pour ne pas etre renvoye sur chaque requete API.
const REFRESH_TOKEN_PATH = '/api/v1/auth';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
    private readonly passwordResetService: PasswordResetService,
  ) {}

  private refreshTokenMaxAgeMs(): number {
    const days = Number(
      this.configService.get<string>('REFRESH_TOKEN_EXPIRES_IN_DAYS', '30'),
    );
    return days * 24 * 60 * 60 * 1000;
  }

  private setRefreshTokenCookie(res: Response, refreshToken: string): void {
    const isProduction = process.env.NODE_ENV === 'production';
    res.cookie(REFRESH_TOKEN_COOKIE, refreshToken, {
      httpOnly: true,
      secure: isProduction,
      // docs/14-plan-deploiement-cloud.md §2 : en production, frontend et
      // backend sont deux services distincts sur des sous-domaines
      // *.onrender.com (Render) — des "sites" differents au sens moderne du
      // terme (Public Suffix List), pas juste des ports differents comme en
      // local. `sameSite: 'lax'` n'est envoye que sur navigation top-level,
      // jamais sur un fetch()/XHR credentialed cross-site : le refresh
      // token ne reviendrait jamais au backend, cassant silencieusement
      // POST /auth/refresh. `'none'` (qui exige `secure: true`, deja le cas
      // en production) est necessaire ici ; `'lax'` reste correct et plus
      // strict en local (meme "site" localhost, http non securise).
      sameSite: isProduction ? 'none' : 'lax',
      path: REFRESH_TOKEN_PATH,
      maxAge: this.refreshTokenMaxAgeMs(),
    });
  }

  // docs/11-documentation-api.md §14: rate limiting en priorite sur /auth/*
  // — surtout ici, seule route non authentifiee et devinable par bruteforce
  // (email + mot de passe).
  @ApiOperation({ summary: "S'authentifier avec email et mot de passe" })
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @Post('login')
  async login(
    @Body() loginDto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const userAgent = req.headers['user-agent'];
    const { refreshToken, ...result } = await this.authService.login(
      loginDto.email,
      loginDto.password,
      {
        ipAddress: req.ip ?? null,
        userAgent: typeof userAgent === 'string' ? userAgent : null,
      },
    );
    this.setRefreshTokenCookie(res, refreshToken);
    return result;
  }

  @ApiOperation({ summary: "Retourne l'identité de l'utilisateur courant" })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@Req() req: Request) {
    return req.user;
  }

  // Refresh tokens are high-entropy (unguessable by brute force), so this
  // is a moderate cap against abuse rather than a strict anti-bruteforce
  // limit like login's.
  @ApiOperation({
    summary:
      'Émet un nouveau JWT à partir du refresh token stocké en cookie httpOnly',
  })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @Post('refresh')
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookies = req.cookies as Record<string, string> | undefined;
    const refreshToken = cookies?.[REFRESH_TOKEN_COOKIE];
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token manquant');
    }
    const { refreshToken: rotated, ...result } =
      await this.authService.refresh(refreshToken);
    this.setRefreshTokenCookie(res, rotated);
    return result;
  }

  @ApiOperation({ summary: 'Révoque le refresh token courant' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @AllowReadOnly()
  @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const requester = req.user as { userId: string };
    const cookies = req.cookies as Record<string, string> | undefined;
    const refreshToken = cookies?.[REFRESH_TOKEN_COOKIE];
    if (refreshToken) {
      await this.authService.logout(requester.userId, refreshToken);
    }
    res.clearCookie(REFRESH_TOKEN_COOKIE, { path: REFRESH_TOKEN_PATH });
  }

  // Indique au formulaire « mot de passe oublié » si l'envoi de courriel
  // est configuré ; sinon il invite à contacter l'administrateur.
  @ApiOperation({
    summary: 'Disponibilité de la réinitialisation par courriel',
  })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get('password-reset/status')
  async passwordResetStatus() {
    return {
      emailEnabled: await this.passwordResetService.isEmailDeliveryAvailable(),
    };
  }

  // Même réponse que le compte existe ou non. Limite stricte par adresse
  // IP en plus des limites par compte du service.
  @ApiOperation({
    summary: 'Demander un lien de réinitialisation du mot de passe',
  })
  @Throttle({ default: { limit: 3, ttl: 15 * 60_000 } })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post('forgot-password')
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    this.passwordResetService.requestReset(dto.email);
    return {
      message:
        "Si un compte actif correspond à cette adresse, un lien de réinitialisation vient d'être envoyé. Pensez à vérifier vos courriels indésirables.",
    };
  }

  @ApiOperation({
    summary: 'Choisir un nouveau mot de passe avec le jeton reçu par courriel',
  })
  @Throttle({ default: { limit: 5, ttl: 15 * 60_000 } })
  @HttpCode(HttpStatus.OK)
  @Post('reset-password')
  async resetPassword(@Body() dto: ResetPasswordDto) {
    await this.passwordResetService.resetPassword(dto.token, dto.newPassword);
    return {
      message:
        'Votre mot de passe a été modifié. Vous pouvez maintenant vous connecter.',
    };
  }
}
