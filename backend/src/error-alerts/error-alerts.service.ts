import { Injectable, Logger } from '@nestjs/common';
import { EmailService } from '../email/email.service';
import { PrismaService } from '../prisma/prisma.service';
import { Role } from '../../generated/prisma/client';
import { buildErrorAlertEmail } from './error-alert-email';

// Alertes d'erreurs gratuites : un courriel aux administrateurs quand le
// backend répond par une erreur 5xx, par le service de courriel déjà en place
// (Resend). Aucun compte externe de plus.
//
// Pour ne jamais inonder une boîte (ni épuiser le quota gratuit de Resend) :
// - une même erreur n'est signalée qu'une fois par période (30 min par défaut) ;
// - au plus 4 alertes par heure et 20 par jour, toutes erreurs confondues ;
// - les erreurs tues sont comptées et annoncées dans l'alerte suivante.
// Les compteurs sont en mémoire : un redémarrage les remet à zéro.
//
// Variables (toutes optionnelles) :
// - ERROR_ALERTS_ENABLED : "false" pour couper les alertes ;
// - ERROR_ALERTS_TO : adresses séparées par des virgules ; par défaut, les
//   administrateurs actifs (hors comptes en lecture seule) ;
// - ERROR_ALERTS_COOLDOWN_MINUTES, ERROR_ALERTS_MAX_PER_HOUR,
//   ERROR_ALERTS_MAX_PER_DAY : réglages des limites ci-dessus.

export interface ErrorReport {
  error: unknown;
  statusCode: number;
  method: string;
  path: string;
  requestId?: string;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const MAX_MESSAGE_LENGTH = 300;
const MAX_STACK_LINES = 6;
const UUID_PATTERN =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

function intFromEnv(name: string, fallback: number): number {
  const value = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

// Regroupe /tickets/<uuid> et /tickets/<autre uuid> sous la même route, et
// retire la chaîne de requête (elle peut contenir un jeton).
export function normalizePath(path: string): string {
  return (path.split('?')[0] ?? '')
    .replace(UUID_PATTERN, ':id')
    .replace(/\/\d+(?=\/|$)/g, '/:n');
}

@Injectable()
export class ErrorAlertsService {
  private readonly logger = new Logger(ErrorAlertsService.name);
  private readonly lastSentByFingerprint = new Map<string, number>();
  private sentAt: number[] = [];
  private suppressedCount = 0;

  constructor(
    private readonly email: EmailService,
    private readonly prisma: PrismaService,
  ) {}

  isEnabled(): boolean {
    const flag = process.env.ERROR_ALERTS_ENABLED?.trim().toLowerCase();
    if (flag === 'false') return false;
    // Les tests automatisés provoquent des erreurs exprès : pas d'alerte,
    // sauf si on la demande explicitement.
    if (process.env.NODE_ENV === 'test' && flag !== 'true') return false;
    return true;
  }

  // Ne lève jamais : une alerte ratée ne doit pas casser la réponse.
  async report(report: ErrorReport, now = Date.now()): Promise<boolean> {
    try {
      if (!this.isEnabled() || report.statusCode < 500) return false;
      const path = normalizePath(report.path);
      const { name, message, stack } = this.describe(report.error);
      const fingerprint = `${report.method} ${path}|${name}|${message.slice(0, 120)}`;

      if (!this.allow(fingerprint, now)) {
        this.suppressedCount += 1;
        return false;
      }

      const recipients = await this.recipients();
      if (recipients.length === 0) {
        this.logger.warn("Alerte d'erreur non envoyée : aucun destinataire");
        return false;
      }

      const suppressed = this.suppressedCount;
      const mail = buildErrorAlertEmail({
        organizationName: await this.organizationName(),
        occurredAt: new Date(now),
        method: report.method,
        path,
        statusCode: report.statusCode,
        errorName: name,
        errorMessage: message,
        stackLines: stack,
        requestId: report.requestId,
        suppressedCount: suppressed,
      });

      const sent = await this.email.sendAlertEmail({ to: recipients, ...mail });
      if (sent) this.suppressedCount -= suppressed;
      return sent;
    } catch (err) {
      this.logger.warn(
        `Alerte d'erreur non envoyée : ${err instanceof Error ? err.message : String(err)}`,
      );
      return false;
    }
  }

  private allow(fingerprint: string, now: number): boolean {
    const cooldownMs =
      intFromEnv('ERROR_ALERTS_COOLDOWN_MINUTES', 30) * 60 * 1000;
    const maxPerHour = intFromEnv('ERROR_ALERTS_MAX_PER_HOUR', 4);
    const maxPerDay = intFromEnv('ERROR_ALERTS_MAX_PER_DAY', 20);

    const last = this.lastSentByFingerprint.get(fingerprint);
    if (last !== undefined && now - last < cooldownMs) return false;

    this.sentAt = this.sentAt.filter((t) => now - t < DAY_MS);
    const lastHour = this.sentAt.filter((t) => now - t < HOUR_MS).length;
    if (lastHour >= maxPerHour || this.sentAt.length >= maxPerDay) return false;

    this.sentAt.push(now);
    this.lastSentByFingerprint.set(fingerprint, now);
    for (const [key, at] of this.lastSentByFingerprint) {
      if (now - at > DAY_MS) this.lastSentByFingerprint.delete(key);
    }
    return true;
  }

  private describe(error: unknown): {
    name: string;
    message: string;
    stack: string[];
  } {
    if (error instanceof Error) {
      const message = (error.message || '(sans message)').replace(/\s+/g, ' ');
      return {
        name: error.name || 'Error',
        message:
          message.length > MAX_MESSAGE_LENGTH
            ? `${message.slice(0, MAX_MESSAGE_LENGTH)}…`
            : message,
        stack: (error.stack ?? '')
          .split('\n')
          .slice(1, MAX_STACK_LINES + 1)
          .map((line) => line.trim())
          .filter(Boolean),
      };
    }
    return {
      name: 'Erreur',
      message: String(error).slice(0, MAX_MESSAGE_LENGTH),
      stack: [],
    };
  }

  private async recipients(): Promise<string[]> {
    const configured = (process.env.ERROR_ALERTS_TO ?? '')
      .split(',')
      .map((address) => address.trim())
      .filter((address) => address.includes('@'));
    if (configured.length) return configured;

    const admins = await this.prisma.user.findMany({
      where: { role: Role.ADMIN, isActive: true, isReadOnly: false },
      select: { email: true },
    });
    return admins.map((admin) => admin.email);
  }

  private async organizationName(): Promise<string> {
    const settings = await this.prisma.systemSettings.findUnique({
      where: { id: 'singleton' },
    });
    return settings?.organizationName ?? 'AI Help Desk';
  }
}
