import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../prisma/prisma.service';
import { isDemoStaffLoginBlocked } from '../demo-accounts';
import { MfaService } from '../mfa.service';

export interface JwtPayload {
  sub: string;
  email: string;
  role: string;
  // Absent des tokens émis avant l'ajout de User.isReadOnly.
  isReadOnly?: boolean;
  // Ajouté par @nestjs/jwt à la signature (secondes depuis l'epoch).
  iat?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly mfaService: MfaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET') as string,
    });
  }

  // Relit l'utilisateur à chaque requête (recherche par clé primaire) : une
  // désactivation, un changement de rôle ou de mot de passe s'applique
  // immédiatement, sans attendre l'expiration du jeton d'accès (1 h).
  async validate(payload: JwtPayload) {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        isReadOnly: true,
        passwordChangedAt: true,
        mfaEnabledAt: true,
      },
    });

    if (!user || !user.isActive || isDemoStaffLoginBlocked(user)) {
      throw new UnauthorizedException('Session invalide');
    }

    if (
      user.passwordChangedAt &&
      typeof payload.iat === 'number' &&
      // iat est en secondes : un jeton émis la même seconde que le
      // changement reste accepté (celui de la reconnexion qui suit).
      payload.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)
    ) {
      throw new UnauthorizedException('Session expirée, reconnectez-vous');
    }

    return {
      userId: user.id,
      email: user.email,
      role: user.role,
      isReadOnly: user.isReadOnly,
      // Étape 5 : admin sans double authentification alors qu'elle est
      // exigée. JwtAuthGuard ne lui laisse alors que les routes marquées
      // @AllowWithoutMfa() (activer la double authentification, se
      // déconnecter). Le réglage n'est lu que pour un admin sans MFA.
      mfaSetupRequired: await this.mfaService.needsSetup(user),
    };
  }
}
