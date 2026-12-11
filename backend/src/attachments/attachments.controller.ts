import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Role } from '../../generated/prisma/client';
import { AttachmentsService } from './attachments.service';
import {
  ALLOWED_ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENT_SIZE_BYTES,
} from './attachments.constants';

@ApiTags('ticket-attachments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('tickets/:ticketId/attachments')
export class AttachmentsController {
  constructor(private readonly attachmentsService: AttachmentsService) {}

  @ApiOperation({
    summary: "Lister les pièces jointes d'un ticket",
    description:
      "Réservé à l'employé propriétaire, au technicien assigné, ou aux rôles SUPERVISOR/ADMIN (RM-04)",
  })
  @Get()
  findAll(
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Req() req: Request,
  ) {
    const requester = req.user as { userId: string; role: Role };
    return this.attachmentsService.findAllForTicket(ticketId, requester);
  }

  @ApiOperation({
    summary: 'Joindre un fichier',
    description:
      "Réservé à l'employé propriétaire, au technicien assigné, ou aux rôles SUPERVISOR/ADMIN",
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      // En mémoire (10 Mo max) : rien n'est écrit tant que les droits sur
      // le ticket ne sont pas vérifiés (AttachmentsService.create), puis le
      // contenu est stocké en base (le disque Render est éphémère).
      storage: memoryStorage(),
      limits: { fileSize: MAX_ATTACHMENT_SIZE_BYTES, files: 1 },
      fileFilter: (_req, file, callback) => {
        if (!ALLOWED_ATTACHMENT_MIME_TYPES.includes(file.mimetype)) {
          callback(
            new BadRequestException(
              `Type de fichier non autorisé : ${file.mimetype}`,
            ),
            false,
          );
          return;
        }
        callback(null, true);
      },
    }),
  )
  async create(
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @UploadedFile() file: Express.Multer.File,
    @Req() req: Request,
  ) {
    if (!file) {
      throw new BadRequestException('Aucun fichier fourni');
    }

    const requester = req.user as { userId: string; role: Role };
    return this.attachmentsService.create(ticketId, requester, file);
  }

  @ApiOperation({
    summary: 'Télécharger une pièce jointe',
    description:
      "Réservé à l'employé propriétaire, au technicien assigné, ou aux rôles SUPERVISOR/ADMIN (RM-04)",
  })
  @Get(':attachmentId/download')
  async download(
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @Req() req: Request,
  ) {
    const requester = req.user as { userId: string; role: Role };
    const attachment = await this.attachmentsService.findOneOrThrow(
      ticketId,
      attachmentId,
      requester,
    );
    const content = await this.attachmentsService.readContent(attachment);

    return new StreamableFile(content, {
      type: attachment.mimeType,
      length: content.length,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(attachment.fileName)}`,
    });
  }
}
