import { Injectable, Logger } from '@nestjs/common';
import { Resend } from 'resend';
import { PrismaService } from '../prisma/prisma.service';
import {
  IntegrationName,
  NotificationType,
} from '../../generated/prisma/client';
import { NOTIFICATION_TEMPLATES } from '../notifications/notification-templates';

// EMAIL_FROM : adresse d'expédition, sur un domaine vérifié dans Resend
// (ex. "AI Help Desk <support@mondomaine.com>"). L'adresse de test
// onboarding@resend.dev n'envoie qu'à l'adresse du propriétaire du compte
// Resend : suffisant pour essayer, pas pour de vrais utilisateurs.
const DEFAULT_FROM_ADDRESS = 'onboarding@resend.dev';
const DEFAULT_ORGANIZATION_NAME = 'AI Help Desk';

export interface SendNotificationEmailInput {
  to: string;
  displayName: string;
  type: NotificationType;
  message: string;
  ticketUrl?: string;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly resend = process.env.RESEND_API_KEY
    ? new Resend(process.env.RESEND_API_KEY)
    : null;

  constructor(private readonly prisma: PrismaService) {}

  private fromAddress(): string {
    return process.env.EMAIL_FROM?.trim() || DEFAULT_FROM_ADDRESS;
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Vrai si un envoi réel est possible (clé présente et intégration Email
  // non désactivée par l'Admin). Utilisé par « mot de passe oublié » pour
  // indiquer à l'utilisateur de contacter son administrateur sinon.
  async isEnabled(): Promise<boolean> {
    if (!this.resend) return false;
    const integrationConfig = await this.prisma.integrationConfig.findUnique({
      where: { name: IntegrationName.EMAIL },
    });
    return integrationConfig?.isEnabled !== false;
  }

  async sendPasswordResetEmail(input: {
    to: string;
    displayName: string;
    resetUrl: string;
    expiresInMinutes: number;
  }): Promise<void> {
    if (!this.resend || !(await this.isEnabled())) {
      this.logger.warn(
        'Envoi de courriel indisponible : lien de réinitialisation non envoyé',
      );
      return;
    }

    const organizationName = await this.getOrganizationName();
    const name = this.escapeHtml(input.displayName);
    const org = this.escapeHtml(organizationName);
    const url = this.escapeHtml(input.resetUrl);

    const { error } = await this.resend.emails.send({
      from: this.fromAddress(),
      to: input.to,
      subject: `${organizationName} — Réinitialisation de votre mot de passe`,
      html: `
      <div style="font-family: -apple-system, Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #1f2933;">
        <p>Bonjour ${name},</p>
        <p>Vous avez demandé à réinitialiser votre mot de passe ${org}. Ce lien est valable ${input.expiresInMinutes} minutes et ne fonctionne qu'une fois.</p>
        <p><a href="${url}" style="display:inline-block;padding:10px 18px;background:#4f46e5;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600;">Choisir un nouveau mot de passe</a></p>
        <p>Si vous n'êtes pas à l'origine de cette demande, ignorez ce courriel : votre mot de passe actuel reste valide.</p>
        <p style="color:#8a97a3;font-size:12px;margin-top:32px;">${org} — courriel automatique, merci de ne pas y répondre.</p>
      </div>`,
      text: `Bonjour ${input.displayName},\n\nPour choisir un nouveau mot de passe ${organizationName}, ouvrez ce lien (valable ${input.expiresInMinutes} minutes, une seule fois) :\n${input.resetUrl}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez ce courriel.`,
    });

    if (error) {
      throw new Error(
        `Échec de l'envoi du courriel de réinitialisation : ${error.message}`,
      );
    }
  }

  // Ne rend jamais silencieusement un échec réel d'envoi (voir plus bas) :
  // NotificationsService.deliverEmail() (via NotificationsDeliveryService,
  // src/notifications-delivery/) s'appuie sur cette méthode à la fois comme
  // job BullMQ (où une exception déclenche le retry avec backoff) et comme
  // repli synchrone si Redis est indisponible (où l'appelant l'entoure
  // lui-même d'un try/catch pour ne jamais casser la création de la
  // notification). Seuls les cas "intentionnellement désactivé" (pas de clé,
  // intégration coupée par l'Admin) restent des no-op silencieux — ce ne sont
  // pas des échecs à retenter.
  async sendNotificationEmail(
    input: SendNotificationEmailInput,
  ): Promise<void> {
    if (!this.resend) {
      this.logger.warn('RESEND_API_KEY absente : email de notification ignoré');
      return;
    }

    // docs/11-documentation-api.md §12 (GET/PATCH /admin/integrations) :
    // absence de ligne = activé par défaut.
    const integrationConfig = await this.prisma.integrationConfig.findUnique({
      where: { name: IntegrationName.EMAIL },
    });
    if (integrationConfig?.isEnabled === false) {
      this.logger.warn(
        "Intégration Email désactivée par l'Admin : envoi ignoré",
      );
      return;
    }

    const organizationName = await this.getOrganizationName();

    const { error } = await this.resend.emails.send({
      from: this.fromAddress(),
      to: input.to,
      subject: `${organizationName} — ${NOTIFICATION_TEMPLATES[input.type].emailSubject}`,
      html: this.buildHtml(input, organizationName),
    });

    // The Resend SDK reports API-level failures (invalid recipient, quota, ...)
    // via this `error` field rather than throwing — normalisé ici en
    // exception pour que les deux appelants (job BullMQ, repli synchrone)
    // n'aient qu'un seul mécanisme d'échec à gérer.
    if (error) {
      throw new Error(
        `Échec de l'envoi de l'email de notification à ${input.to} : ${error.message}`,
      );
    }
  }

  // Alerte d'erreur serveur (voir src/error-alerts/). Rend false quand l'envoi
  // est volontairement désactivé (pas de clé, intégration coupée) ; lève sur
  // un vrai échec de Resend, que l'appelant consigne sans le propager.
  async sendAlertEmail(input: {
    to: string[];
    subject: string;
    html: string;
    text: string;
  }): Promise<boolean> {
    if (!this.resend || !(await this.isEnabled())) {
      this.logger.warn(
        "Envoi de courriel indisponible : alerte d'erreur non envoyée",
      );
      return false;
    }
    const { error } = await this.resend.emails.send({
      from: this.fromAddress(),
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
    });
    if (error) {
      throw new Error(
        `Échec de l'envoi de l'alerte d'erreur : ${error.message}`,
      );
    }
    return true;
  }

  // docs/11-documentation-api.md §12 (GET/PATCH /admin/settings) : nom
  // d'organisation utilisé pour le branding des emails de notification.
  // Repli sur la valeur par défaut si la table n'a pas encore été seedée
  // (ex. base fraîchement déployée avant tout `prisma db seed`).
  private async getOrganizationName(): Promise<string> {
    const settings = await this.prisma.systemSettings.findUnique({
      where: { id: 'singleton' },
    });
    return settings?.organizationName ?? DEFAULT_ORGANIZATION_NAME;
  }

  private buildHtml(
    { displayName, message, ticketUrl }: SendNotificationEmailInput,
    organizationName: string,
  ): string {
    // Le message contient des données saisies par les utilisateurs (titre
    // de ticket, commentaire) : échappé pour qu'aucun HTML ne soit injecté
    // dans le courriel.
    const safeName = this.escapeHtml(displayName);
    const safeMessage = this.escapeHtml(message);
    const safeOrg = this.escapeHtml(organizationName);
    const safeUrl = ticketUrl ? this.escapeHtml(ticketUrl) : undefined;
    return `
      <div style="font-family: -apple-system, Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #1f2933;">
        <p>Bonjour ${safeName},</p>
        <p>${safeMessage}</p>
        ${
          safeUrl
            ? `<p><a href="${safeUrl}" style="display:inline-block;padding:10px 18px;background:#4f46e5;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600;">Voir le ticket</a></p>`
            : ''
        }
        <p style="color:#8a97a3;font-size:12px;margin-top:32px;">${safeOrg} — notification automatique, merci de ne pas répondre à cet email.</p>
      </div>
    `;
  }
}
