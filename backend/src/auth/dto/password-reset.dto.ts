import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail,
  IsHexadecimal,
  IsString,
  Length,
  MaxLength,
  MinLength,
} from 'class-validator';

export class ForgotPasswordDto {
  @ApiProperty({ example: 'nathalie@example.com' })
  @IsEmail()
  @MaxLength(254)
  email: string;
}

export class ResetPasswordDto {
  @ApiProperty({ description: 'Jeton reçu par courriel (64 caractères)' })
  @IsString()
  @IsHexadecimal()
  @Length(64, 64)
  token: string;

  // bcrypt ignore tout ce qui dépasse 72 octets : refusé plutôt que tronqué
  // en silence.
  @ApiProperty({ minLength: 8, maxLength: 72 })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  newPassword: string;
}
