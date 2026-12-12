import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AiService } from './ai.service';

// Étape 4.2 : chaque utilisateur connecté peut consulter son propre quota
// d'IA (limite, demandes utilisées sur 24 h, moment où une demande se
// libère). Lecture seule, donc permise aussi au compte de démonstration.
@ApiTags('ai')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('ai/quota')
export class AiQuotaController {
  constructor(private readonly aiService: AiService) {}

  @ApiOperation({
    summary: "Quota d'IA de l'utilisateur connecté",
    description:
      'Renvoie la limite (0 = illimité), le nombre de demandes IA facturées sur 24 heures glissantes, le nombre restant et, si la limite est atteinte, le moment où une demande se libère.',
  })
  @Get('me')
  getMyQuota(@Req() req: Request) {
    const requester = req.user as { userId: string };
    return this.aiService.getQuotaStatus(requester.userId);
  }
}
