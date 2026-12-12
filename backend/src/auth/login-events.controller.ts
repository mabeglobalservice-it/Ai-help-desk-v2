import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '../../generated/prisma/client';
import { DenyReadOnly } from './decorators/read-only.decorator';
import { Roles } from './decorators/roles.decorator';
import { FindLoginEventsQueryDto } from './dto/find-login-events-query.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { LoginEventsService } from './login-events.service';

// Étape 4.3 : journal des connexions. Réservé à l'admin et refusé au compte
// de démonstration en lecture seule : il contient des adresses IP.
@ApiTags('admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@DenyReadOnly()
@Controller('admin/login-events')
export class LoginEventsController {
  constructor(private readonly loginEventsService: LoginEventsService) {}

  @ApiOperation({
    summary: 'Journal des connexions réussies et échouées',
    description:
      'Réservé au rôle ADMIN. Les 200 tentatives les plus récentes selon les filtres, et un résumé des 24 dernières heures (réussites, échecs, comptes et adresses IP qui accumulent les échecs).',
  })
  @Get()
  findAll(@Query() query: FindLoginEventsQueryDto) {
    return this.loginEventsService.findAll(query);
  }
}
