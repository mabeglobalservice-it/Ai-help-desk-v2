import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
import {
  buildOtpauthUri,
  formatSecretForDisplay,
  generateRecoveryCodes,
  generateTotpSecret,
  normalizeRecoveryCode,
  verifyTotpCode,
} from './totp';

const SETTINGS_ID = 'singleton';

export const MFA_SETUP_REQUIRED_CODE = 'MFA_SETUP_REQUIRED';
export const MFA_SETUP_REQUIRED_MESSAGE =
  'La double authentification est obligatoire pour les administrateurs. Activez-la pour continuer.';

// Champs MFA d'un compte, lus seulement ici et dans AuthService : ils ne
// font partie d'aucune sélection renvoyée au navigateur.
export interface MfaUserFields {
  id: string;
  mfaSecret: string | null;
  mfaEnabledAt: Date | null;
  mfaLastUsedStep: number | null;
  mfaRecoveryCodes: string[];
}

export type SecondFactorMethod = 'totp' | 'recovery';

const MFA_FIELDS = {
  id: true,
  email: true,
  role: true,
  isReadOnly: true,
  passwordHash: true,
  mfaSecret: true,
  mfaPendingSecret: true,
  mfaEnabledAt: true,
  mfaLastUsedStep: true,
  mfaRecoveryCodes: true,
} as const;

@Injectable()
export class MfaService {
  private readonly logger = new Logger(MfaService.name);
  private readonly encryptionKey: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly auditLogService: AuditLogService,
  ) {
    this.encryptionKey = deriveMfaEncryptionKey(
      this.configService.get<string>('MFA_ENCRYPTION_KEY'),
      this.configService.get<string>('JWT_SECRET'),
    );
  }

  // Clé illisible (MFA_ENCRYPTION_KEY ou JWT_SECRET changés depuis
  // l'activation) : le code de l'application est refusé comme un code faux,
  // au lieu d'une erreur 500. Les codes de secours, hachés et non chiffrés,
  // continuent de fonctionner.
  private readSecret(stored: string): string | null {
    try {
      return decryptMfaSecret(stored, this.encryptionKey);
    } catch {
      this.logger.warn(
        'Clé de double authentification illisible : la clé de chiffrement a changé depuis son activation.',
      );
      return null;
    }
  }

  private issuer(): string {
    return this.configService.get<string>('MFA_ISSUER', 'AI Help Desk');
  }

  async isAdminMfaRequired(): Promise<boolean> {
    const settings = await this.prisma.systemSettings.findUnique({
      where: { id: SETTINGS_ID },
      select: { requireAdminMfa: true },
    });
    return settings?.requireAdminMfa ?? false;
  }

  // Un admin (hors compte de démonstration en lecture seule) qui n'a pas
  // encore activé la double authentification alors qu'elle est exigée.
  async needsSetup(user: {
    role: string;
    isReadOnly: boolean;
    mfaEnabledAt: Date | null;
  }): Promise<boolean> {
    if (user.role !== Role.ADMIN || user.isReadOnly || user.mfaEnabledAt) {
      return false;
    }
    return this.isAdminMfaRequired();
  }

  private async loadUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: MFA_FIELDS,
    });
    if (!user) throw new NotFoundException('Utilisateur introuvable');
    return user;
  }

  async getStatus(userId: string) {
    const user = await this.loadUser(userId);
    const required =
      user.role === Role.ADMIN && !user.isReadOnly
        ? await this.isAdminMfaRequired()
        : false;
    return {
      enabled: Boolean(user.mfaEnabledAt),
      enabledAt: user.mfaEnabledAt,
      recoveryCodesLeft: user.mfaEnabledAt ? user.mfaRecoveryCodes.length : 0,
      required,
    };
  }

  async startSetup(userId: string) {
    const user = await this.loadUser(userId);
    if (user.mfaEnabledAt) {
      throw new ConflictException(
        'La double authentification est déjà activée sur ce compte.',
      );
    }
    const secret = generateTotpSecret();
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaPendingSecret: encryptMfaSecret(secret, this.encryptionKey) },
    });
    return {
      secret: formatSecretForDisplay(secret),
      otpauthUri: buildOtpauthUri(secret, user.email, this.issuer()),
    };
  }

  private newRecoveryCodes() {
    const codes = generateRecoveryCodes();
    return {
      codes,
      hashes: codes.map((code) =>
        hashRecoveryCode(normalizeRecoveryCode(code)),
      ),
    };
  }

  async confirmSetup(userId: string, code: string) {
    const user = await this.loadUser(userId);
    if (user.mfaEnabledAt) {
      throw new ConflictException(
        'La double authentification est déjà activée sur ce compte.',
      );
    }
    if (!user.mfaPendingSecret) {
      throw new BadRequestException(
        "Commencez par afficher la clé à ajouter dans votre application d'authentification.",
      );
    }
    const secret = this.readSecret(user.mfaPendingSecret);
    const step = secret === null ? null : verifyTotpCode(secret, code);
    if (step === null) {
      throw new BadRequestException(
        "Code incorrect. Vérifiez que l'heure de votre téléphone est automatique, puis tapez le code affiché en ce moment.",
      );
    }

    const { codes, hashes } = this.newRecoveryCodes();
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        mfaSecret: user.mfaPendingSecret,
        mfaPendingSecret: null,
        mfaEnabledAt: new Date(),
        mfaLastUsedStep: step,
        mfaRecoveryCodes: hashes,
      },
    });
    await this.auditLogService.record({
      actorId: userId,
      action: 'MFA_ENABLED',
      targetType: 'User',
      targetId: userId,
    });
    return { recoveryCodes: codes };
  }

  async regenerateRecoveryCodes(userId: string, code: string) {
    const user = await this.loadUser(userId);
    if (!user.mfaEnabledAt || !user.mfaSecret) {
      throw new BadRequestException(
        "La double authentification n'est pas activée sur ce compte.",
      );
    }
    const secret = this.readSecret(user.mfaSecret);
    const step =
      secret === null
        ? null
        : verifyTotpCode(secret, code, {
            lastUsedStep: user.mfaLastUsedStep,
          });
    if (step === null) {
      throw new BadRequestException(
        "Code incorrect. Tapez le code affiché en ce moment dans votre application d'authentification.",
      );
    }
    const { codes, hashes } = this.newRecoveryCodes();
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaRecoveryCodes: hashes, mfaLastUsedStep: step },
    });
    await this.auditLogService.record({
      actorId: userId,
      action: 'MFA_RECOVERY_CODES_REGENERATED',
      targetType: 'User',
      targetId: userId,
    });
    return { recoveryCodes: codes };
  }

  async disable(userId: string, password: string, code: string) {
    const user = await this.loadUser(userId);
    if (!user.mfaEnabledAt) {
      throw new BadRequestException(
        "La double authentification n'est pas activée sur ce compte.",
      );
    }
    if (user.role === Role.ADMIN && (await this.isAdminMfaRequired())) {
      throw new ForbiddenException(
        'La double authentification est obligatoire pour les administrateurs : elle ne peut pas être désactivée tant que ce réglage est actif.',
      );
    }
    const passwordMatches = user.passwordHash
      ? await bcrypt.compare(password, user.passwordHash)
      : false;
    if (!passwordMatches) {
      throw new BadRequestException('Mot de passe incorrect.');
    }
    if (!(await this.verifySecondFactor(user, code))) {
      throw new BadRequestException('Code incorrect.');
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        mfaSecret: null,
        mfaPendingSecret: null,
        mfaEnabledAt: null,
        mfaLastUsedStep: null,
        mfaRecoveryCodes: [],
      },
    });
    await this.auditLogService.record({
      actorId: userId,
      action: 'MFA_DISABLED',
      targetType: 'User',
      targetId: userId,
    });
  }

  // Code à 6 chiffres de l'application, ou code de secours (usage unique).
  async verifySecondFactor(
    user: MfaUserFields,
    code: string,
  ): Promise<SecondFactorMethod | null> {
    if (!user.mfaEnabledAt || !user.mfaSecret) return null;
    const compact = code.replace(/\s/g, '');

    if (/^\d{6}$/.test(compact)) {
      const secret = this.readSecret(user.mfaSecret);
      if (secret === null) return null;
      const step = verifyTotpCode(secret, compact, {
        lastUsedStep: user.mfaLastUsedStep,
      });
      if (step === null) return null;
      // Condition sur l'ancien pas : deux requêtes simultanées avec le même
      // code ne peuvent pas réussir toutes les deux.
      const { count } = await this.prisma.user.updateMany({
        where: {
          id: user.id,
          OR: [{ mfaLastUsedStep: null }, { mfaLastUsedStep: { lt: step } }],
        },
        data: { mfaLastUsedStep: step },
      });
      return count === 1 ? 'totp' : null;
    }

    const normalized = normalizeRecoveryCode(code);
    if (normalized.length !== 8) return null;
    const hash = hashRecoveryCode(normalized);
    if (!user.mfaRecoveryCodes.includes(hash)) return null;
    const { count } = await this.prisma.user.updateMany({
      where: { id: user.id, mfaRecoveryCodes: { has: hash } },
      data: {
        mfaRecoveryCodes: user.mfaRecoveryCodes.filter((h) => h !== hash),
      },
    });
    if (count !== 1) return null;
    await this.auditLogService.record({
      actorId: user.id,
      action: 'MFA_RECOVERY_CODE_USED',
      targetType: 'User',
      targetId: user.id,
      afterState: { recoveryCodesLeft: user.mfaRecoveryCodes.length - 1 },
    });
    return 'recovery';
  }

  // Téléphone perdu et plus de codes de secours : un autre admin remet la
  // double authentification à zéro. La personne est déconnectée partout et
  // l'active de nouveau à sa prochaine connexion.
  async adminReset(targetId: string, actorId: string) {
    if (targetId === actorId) {
      throw new BadRequestException(
        'Pour votre propre compte, passez par la page Sécurité.',
      );
    }
    const target = await this.prisma.user.findUnique({
      where: { id: targetId },
      select: { id: true, mfaEnabledAt: true },
    });
    if (!target) throw new NotFoundException('Utilisateur introuvable');

    await this.prisma.user.update({
      where: { id: targetId },
      data: {
        mfaSecret: null,
        mfaPendingSecret: null,
        mfaEnabledAt: null,
        mfaLastUsedStep: null,
        mfaRecoveryCodes: [],
      },
    });
    await this.prisma.refreshToken.updateMany({
      where: { userId: targetId, revoked: false },
      data: { revoked: true },
    });
    await this.auditLogService.record({
      actorId,
      action: 'MFA_RESET_BY_ADMIN',
      targetType: 'User',
      targetId,
      beforeState: { mfaEnabled: Boolean(target.mfaEnabledAt) },
      afterState: { mfaEnabled: false },
    });
    return { mfaEnabled: false };
  }
}
