import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { LoginEventReason } from '../../generated/prisma/client';
import { FindLoginEventsQueryDto } from './dto/find-login-events-query.dto';

const DEFAULT_RETENTION_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_EMAIL_LENGTH = 254;
const MAX_USER_AGENT_LENGTH = 300;
// Au-delà de ce nombre d'échecs sur 24 heures pour un même compte ou une
// même adresse IP, l'entrée est signalée « à surveiller » à l'admin.
const SUSPICIOUS_FAILURE_THRESHOLD = 5;

export interface RecordLoginEventInput {
  email: string;
  userId: string | null;
  success: boolean;
  reason: LoginEventReason;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface LoginContext {
  ipAddress?: string | null;
  userAgent?: string | null;
}

// Masque l'email d'un compte inconnu : une faute de frappe (mot de passe
// tapé dans le champ email, par exemple) ne doit pas finir en clair dans le
// journal. On garde la première lettre et le domaine, assez pour repérer une
// attaque visant un domaine sans exposer ce qui a été tapé.
export function maskEmail(raw: string): string {
  const email = raw.trim().toLowerCase();
  const at = email.lastIndexOf('@');
  if (at <= 0 || at === email.length - 1) return '***';
  const domain = email.slice(at + 1).slice(0, 100);
  return `${email[0]}***@${domain}`;
}

function retentionDays(): number {
  const raw = process.env.LOGIN_EVENTS_RETENTION_DAYS;
  if (raw === undefined || raw.trim() === '') return DEFAULT_RETENTION_DAYS;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1 ? value : DEFAULT_RETENTION_DAYS;
}

@Injectable()
export class LoginEventsService {
  private readonly logger = new Logger(LoginEventsService.name);

  constructor(private readonly prisma: PrismaService) {}

  // Best-effort : un échec d'écriture du journal ne doit jamais empêcher
  // quelqu'un de se connecter, ni changer la réponse d'un échec.
  async record(input: RecordLoginEventInput): Promise<void> {
    try {
      await this.prisma.loginEvent.create({
        data: {
          userId: input.userId,
          email: input.email.trim().toLowerCase().slice(0, MAX_EMAIL_LENGTH),
          success: input.success,
          reason: input.reason,
          ipAddress: input.ipAddress?.slice(0, 64) ?? null,
          userAgent: input.userAgent?.slice(0, MAX_USER_AGENT_LENGTH) ?? null,
        },
      });
    } catch (error) {
      this.logger.error('Échec de l’écriture du journal des connexions', error);
    }
  }

  async findAll(query: FindLoginEventsQueryDto) {
    const success =
      query.result === 'success'
        ? true
        : query.result === 'failure'
          ? false
          : undefined;
    const email = query.email?.trim().toLowerCase();

    const entries = await this.prisma.loginEvent.findMany({
      where: {
        success,
        email: email ? { contains: email } : undefined,
        createdAt: {
          gte: query.from ? new Date(query.from) : undefined,
          lte: query.to ? new Date(`${query.to}T23:59:59.999Z`) : undefined,
        },
      },
      include: { user: { select: { displayName: true, role: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    return { entries, summary: await this.summary() };
  }

  // Vue d'ensemble des 24 dernières heures, indépendante des filtres :
  // connexions réussies, échecs, et comptes ou adresses IP qui accumulent
  // les échecs (signe possible d'une attaque par essais successifs).
  private async summary() {
    const since = new Date(Date.now() - DAY_MS);
    const [successes, failures, byEmail, byIp] = await Promise.all([
      this.prisma.loginEvent.count({
        where: { success: true, createdAt: { gte: since } },
      }),
      this.prisma.loginEvent.count({
        where: { success: false, createdAt: { gte: since } },
      }),
      this.prisma.loginEvent.groupBy({
        by: ['email'],
        where: { success: false, createdAt: { gte: since } },
        _count: { _all: true },
        having: { email: { _count: { gte: SUSPICIOUS_FAILURE_THRESHOLD } } },
        orderBy: { _count: { email: 'desc' } },
        take: 5,
      }),
      this.prisma.loginEvent.groupBy({
        by: ['ipAddress'],
        where: {
          success: false,
          createdAt: { gte: since },
          ipAddress: { not: null },
        },
        _count: { _all: true },
        having: {
          ipAddress: { _count: { gte: SUSPICIOUS_FAILURE_THRESHOLD } },
        },
        orderBy: { _count: { ipAddress: 'desc' } },
        take: 5,
      }),
    ]);

    return {
      windowHours: 24,
      successes,
      failures,
      threshold: SUSPICIOUS_FAILURE_THRESHOLD,
      suspiciousEmails: byEmail.map((row) => ({
        email: row.email,
        failures: row._count._all,
      })),
      suspiciousIps: byIp.map((row) => ({
        ipAddress: row.ipAddress,
        failures: row._count._all,
      })),
    };
  }

  // Les adresses IP et les navigateurs sont des données personnelles : on ne
  // les garde pas plus longtemps que nécessaire pour enquêter.
  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async purgeOldEvents(): Promise<void> {
    const cutoff = new Date(Date.now() - retentionDays() * DAY_MS);
    const { count } = await this.prisma.loginEvent.deleteMany({
      where: { createdAt: { lt: cutoff } },
    });
    if (count > 0) {
      this.logger.log(`Journal des connexions : ${count} entrée(s) purgée(s)`);
    }
  }
}
