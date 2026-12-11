import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { readFile } from 'fs/promises';
import { basename, extname, join } from 'path';
import { PrismaService } from '../prisma/prisma.service';
import { Role } from '../../generated/prisma/client';
import {
  contentMatchesMimeType,
  LEGACY_ATTACHMENTS_ROOT,
} from './attachments.constants';

const UPLOADER_SELECT = {
  id: true,
  email: true,
  displayName: true,
  role: true,
} as const;

interface Requester {
  userId: string;
  role: Role;
}

@Injectable()
export class AttachmentsService {
  constructor(private readonly prisma: PrismaService) {}

  private async findTicketOrThrow(ticketId: string) {
    const ticket = await this.prisma.ticket.findUnique({
      where: { id: ticketId },
    });

    if (!ticket) {
      throw new NotFoundException(`Ticket ${ticketId} introuvable`);
    }

    return ticket;
  }

  // RM-04: memes bornes de visibilite que le ticket lui-meme (voir
  // TicketsService.assertTicketVisible) — sinon un employe ou technicien
  // pourrait lister/telecharger les pieces jointes d'un ticket auquel il
  // n'a pas acces.
  private canAccessTicket(
    ticket: { employeeId: string; technicianId: string | null },
    requester: Requester,
  ) {
    const isOwner = ticket.employeeId === requester.userId;
    const isAssignedTechnician = ticket.technicianId === requester.userId;
    const isPrivileged =
      requester.role === Role.SUPERVISOR || requester.role === Role.ADMIN;
    return isOwner || isAssignedTechnician || isPrivileged;
  }

  async findAllForTicket(ticketId: string, requester: Requester) {
    const ticket = await this.findTicketOrThrow(ticketId);

    if (!this.canAccessTicket(ticket, requester)) {
      throw new ForbiddenException("Vous n'avez pas accès à ce ticket");
    }

    return this.prisma.ticketAttachment.findMany({
      where: { ticketId },
      omit: { content: true },
      include: { uploadedBy: { select: UPLOADER_SELECT } },
      orderBy: { createdAt: 'asc' },
    });
  }

  async findOneOrThrow(
    ticketId: string,
    attachmentId: string,
    requester: Requester,
  ) {
    const ticket = await this.findTicketOrThrow(ticketId);

    if (!this.canAccessTicket(ticket, requester)) {
      throw new ForbiddenException("Vous n'avez pas accès à ce ticket");
    }

    const attachment = await this.prisma.ticketAttachment.findUnique({
      where: { id: attachmentId },
      omit: { content: true },
      include: { uploadedBy: { select: UPLOADER_SELECT } },
    });

    if (!attachment || attachment.ticketId !== ticketId) {
      throw new NotFoundException(`Pièce jointe ${attachmentId} introuvable`);
    }

    return attachment;
  }

  // docs/11-documentation-api.md, module Tickets: POST /tickets/:id/attachments
  // reserve a l'employe proprietaire et au technicien assigne (meme regle que les commentaires)
  async create(
    ticketId: string,
    requester: Requester,
    file: Express.Multer.File,
  ) {
    // Droits vérifiés avant tout stockage : le fichier n'est encore qu'en
    // mémoire, rien n'a été écrit.
    const ticket = await this.findTicketOrThrow(ticketId);

    if (!this.canAccessTicket(ticket, requester)) {
      throw new ForbiddenException(
        "Vous n'êtes pas autorisé à joindre un fichier à ce ticket",
      );
    }

    if (!file.buffer || !contentMatchesMimeType(file.buffer, file.mimetype)) {
      throw new BadRequestException(
        'Le contenu du fichier ne correspond pas à son type. Vérifiez le fichier et réessayez.',
      );
    }

    return this.prisma.ticketAttachment.create({
      data: {
        ticketId,
        uploadedById: requester.userId,
        fileName: basename(file.originalname).slice(0, 255),
        storedFileName: `${randomUUID()}${extname(file.originalname).slice(0, 16)}`,
        mimeType: file.mimetype,
        size: file.size,
        content: new Uint8Array(file.buffer),
      },
      omit: { content: true },
      include: { uploadedBy: { select: UPLOADER_SELECT } },
    });
  }

  // Contenu stocké en base ; repli sur l'ancien emplacement disque pour les
  // pièces jointes créées avant la migration (perdues si le service a
  // redémarré depuis).
  async readContent(attachment: {
    id: string;
    ticketId: string;
    storedFileName: string;
  }): Promise<Buffer> {
    const row = await this.prisma.ticketAttachment.findUnique({
      where: { id: attachment.id },
      select: { content: true },
    });
    if (row?.content) {
      return Buffer.from(row.content);
    }

    try {
      return await readFile(
        join(
          LEGACY_ATTACHMENTS_ROOT,
          basename(attachment.ticketId),
          basename(attachment.storedFileName),
        ),
      );
    } catch {
      throw new NotFoundException(
        "Le fichier de cette pièce jointe n'est plus disponible sur le serveur.",
      );
    }
  }
}
