import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

// docs/11-documentation-api.md §12 (PATCH /admin/settings).
export class UpdateSystemSettingsDto {
  @ApiPropertyOptional({ example: 'Acme Corp' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  organizationName?: string;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: 10,
    description:
      "Nombre maximal de questions de clarification posées par l'Agent Help Desk avant diagnostic forcé (docs/09 §3.2)",
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  maxClarifyingTurns?: number;

  @ApiPropertyOptional({
    minimum: 0,
    maximum: 1000,
    description:
      "Quota d'IA par utilisateur : nombre maximal de demandes IA facturées sur 24 heures glissantes (0 = illimité)",
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000)
  aiDailyQuotaPerUser?: number;

  @ApiPropertyOptional({
    example: true,
    description:
      "Exiger la double authentification pour tous les admins. Ne peut être activé que par un admin qui l'a déjà activée sur son propre compte.",
  })
  @IsOptional()
  @IsBoolean()
  requireAdminMfa?: boolean;
}
