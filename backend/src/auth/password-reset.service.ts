import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';
import { AuditLogService } from '../audit-log/audit-log.service';
import { EmailService } from '../email/email.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { isDemoEmail } from './demo-accounts';

const RESET_TOKEN_BYTES = 32;
const SALT_ROUNDS = 10;
// Une demande déjà en cours pour ce compte depuis moins de ce délai ne
// déclenche pas de nouveau courriel (évite de bombarder une boîte).
const RESEND_COOLDOWN_MS = 2 * 60 * 1000;
// Au plus ce nombre de liens par compte et par heure.
const MAX_REQUESTS_PER_HOUR = 5;

export const INVALID_RESET_TOKEN_MESSAGE =
  'Ce lien de réinitialisation est invalide ou a expiré. Faites une nouvelle demande.';

@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly emailService: EmailService,
    private readonly authService: AuthService,
    private readonly auditLogService: AuditLogService,
  ) {}

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private ttlMinutes(): number {
    const minutes = Number(
      this.configService.get<string>('PASSWORD_RESET_TOKEN_TTL_MINUTES', '30'),
    );
    return Number.isFinite(minutes) && minutes > 0 && minutes <= 120
      ? minutes
      : 30;
  }

  private frontendUrl(): string {
    return (
      this.configService.get<string>('FRONTEND_URL') ?? 'http://localhost:3002'
    ).replace(/\/+$/, '');
  }

  async isEmailDeliveryAvailable(): Promise<boolean> {
    return this.emailService.isEnabled();
  }

  // Réponse identique que le compte existe ou non (pas d'énumération des
  // comptes) : l'appelant renvoie toujours le même message. Le traitement
  // et l'envoi se font en arrière-plan pour que le temps de réponse ne
  // trahisse pas non plus l'existence du compte.
  requestReset(email: string): void {
    void this.processRequest(email).catch((error: unknown) => {
      this.logger.error(
        'Échec du traitement de la demande de réinitialisation',
        error instanceof Error ? error.message : String(error),
      );
    });
  }

  private async processRequest(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });

    // Comptes exclus : inexistants, désactivés, sans mot de passe local
    // (ex. Entra ID), en lecture seule (visiteur) ou de démonstration.
    if (
      !user ||
      !user.isActive ||
      !user.passwordHash ||
      user.isReadOnly ||
      isDemoEmail(user.email)
    ) {
      return;
    }

    const now = Date.now();
    const recent = await this.prisma.passwordResetToken.findMany({
      where: { userId: user.id, createdAt: { gt: new Date(now - 3600_000) } },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    if (
      recent.length >= MAX_REQUESTS_PER_HOUR ||
      (recent[0] && now - recent[0].createdAt.getTime() < RESEND_COOLDOWN_MS)
    ) {
      return;
    }

    if (!(await this.emailService.isEnabled())) {
      this.logger.warn(
        "Mot de passe oublié demandé alors qu'aucun envoi de courriel n'est configuré : l'Admin doit réinitialiser le mot de passe depuis Utilisateurs",
      );
      return;
    }

    const rawToken = randomBytes(RESET_TOKEN_BYTES).toString('hex');
    const ttlMinutes = this.ttlMinutes();

    // Un seul lien valide à la fois : les précédents non utilisés sont
    // invalidés.
    await this.prisma.$transaction([
      this.prisma.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date(now) },
      }),
      this.prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: this.hashToken(rawToken),
          expiresAt: new Date(now + ttlMinutes * 60_000),
        },
      }),
    ]);

    // Jeton dans le fragment (#) : jamais envoyé au serveur ni journalisé
    // par les proxys, ni transmis dans l'en-tête Referer.
    const resetUrl = `${this.frontendUrl()}/reset-password#token=${rawToken}`;

    await this.emailService.sendPasswordResetEmail({
      to: user.email,
      displayName: user.displayName,
      resetUrl,
      expiresInMinutes: ttlMinutes,
    });

    await this.auditLogService.record({
      actorId: user.id,
      action: 'PASSWORD_RESET_REQUESTED',
      targetType: 'User',
      targetId: user.id,
    });
  }

  async resetPassword(rawToken: string, newPassword: string): Promise<void> {
    const tokenHash = this.hashToken(rawToken);
    const stored = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (
      !stored ||
      stored.usedAt ||
      stored.expiresAt < new Date() ||
      !stored.user.isActive ||
      stored.user.isReadOnly ||
      isDemoEmail(stored.user.email)
    ) {
      throw new BadRequestException(INVALID_RESET_TOKEN_MESSAGE);
    }

    // Consommation atomique : si deux requêtes arrivent en même temps avec
    // le même jeton, une seule passe.
    const consumed = await this.prisma.passwordResetToken.updateMany({
      where: { id: stored.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (consumed.count !== 1) {
      throw new BadRequestException(INVALID_RESET_TOKEN_MESSAGE);
    }

    const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    await this.prisma.user.update({
      where: { id: stored.userId },
      data: { passwordHash, passwordChangedAt: new Date() },
    });
    await this.prisma.passwordResetToken.updateMany({
      where: { userId: stored.userId, usedAt: null },
      data: { usedAt: new Date() },
    });
    await this.authService.revokeAllSessions(stored.userId);

    await this.auditLogService.record({
      actorId: stored.userId,
      action: 'PASSWORD_RESET_COMPLETED',
      targetType: 'User',
      targetId: stored.userId,
    });
  }

  @Cron(CronExpression.EVERY_DAY_AT_1AM)
  async purgeOldTokens(): Promise<void> {
    const { count } = await this.prisma.passwordResetToken.deleteMany({
      where: { createdAt: { lt: new Date(Date.now() - 7 * 24 * 3600_000) } },
    });
    if (count > 0) {
      this.logger.log(`Purged ${count} old password reset token(s)`);
    }
  }
}
