import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class FindLoginEventsQueryDto {
  @ApiPropertyOptional({
    enum: ['success', 'failure'],
    description: 'Seulement les connexions réussies ou seulement les échecs',
  })
  @IsOptional()
  @IsIn(['success', 'failure'])
  result?: 'success' | 'failure';

  @ApiPropertyOptional({
    example: 'nathalie@',
    description: "Partie de l'adresse email recherchée",
  })
  @IsOptional()
  @IsString()
  @MaxLength(254)
  email?: string;

  @ApiPropertyOptional({
    format: 'date',
    description: 'Depuis cette date (incluse)',
  })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({
    format: 'date',
    description: "Jusqu'à cette date (incluse)",
  })
  @IsOptional()
  @IsDateString()
  to?: string;
}
