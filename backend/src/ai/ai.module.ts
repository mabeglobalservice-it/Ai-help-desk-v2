import { Module } from '@nestjs/common';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { AiService } from './ai.service';
import { AiAgentsService } from './ai-agents.service';
import { AiAgentsController } from './ai-agents.controller';
import { AiQuotaController } from './ai-quota.controller';

@Module({
  imports: [RealtimeModule, AuditLogModule],
  controllers: [AiAgentsController, AiQuotaController],
  providers: [AiService, AiAgentsService],
  exports: [AiService],
})
export class AiModule {}
