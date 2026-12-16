import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class MfaCodeDto {
  @ApiProperty({
    example: '123456',
    description:
      "Code à 6 chiffres de l'application d'authentification (ou code de secours XXXX-XXXX là où il est accepté)",
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  code: string;
}

export class MfaLoginDto extends MfaCodeDto {
  @ApiProperty({ description: 'Jeton reçu de POST /auth/login' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  mfaToken: string;
}

export class MfaDisableDto extends MfaCodeDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  password: string;
}
