import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { Prisma, Role } from '../../generated/prisma/client';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

const SALT_ROUNDS = 10;

const USER_SELECT = {
  id: true,
  email: true,
  displayName: true,
  role: true,
  entraId: true,
  departmentId: true,
  department: true,
  teamId: true,
  team: true,
  isActive: true,
  canApproveAutomations: true,
  // Étape 5 : date d'activation de la double authentification (jamais la
  // clé ni les codes de secours).
  mfaEnabledAt: true,
  createdAt: true,
  // docs/06-cas-utilisation.md UC-031 étape 3 : spécialités du technicien,
  // indépendantes de l'équipe (teamId ci-dessus).
  specialties: { include: { category: true } },
} as const;

// docs/06-cas-utilisation.md UC-031: seuls ces champs sont "administratifs"
// (role, rattachement) — email/displayName ne sont pas du ressort de la
// journalisation d'audit au meme titre.
function adminSnapshot(user: {
  role: string;
  isActive: boolean;
  departmentId: string | null;
  teamId: string | null;
  canApproveAutomations: boolean;
}) {
  return {
    role: user.role,
    isActive: user.isActive,
    departmentId: user.departmentId,
    teamId: user.teamId,
    canApproveAutomations: user.canApproveAutomations,
  };
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogService: AuditLogService,
  ) {}

  private async createUserRecord(dto: CreateUserDto, passwordHash: string) {
    try {
      return await this.prisma.user.create({
        data: {
          email: dto.email,
          passwordHash,
          displayName: dto.displayName,
          role: dto.role,
          departmentId: dto.departmentId,
          teamId: dto.teamId,
        },
        select: USER_SELECT,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Un utilisateur avec cet email existe déjà',
        );
      }
      throw error;
    }
  }

  private async updateUserRecord(
    id: string,
    dto: UpdateUserDto,
    passwordHash: string | undefined,
  ) {
    try {
      return await this.prisma.user.update({
        where: { id },
        data: {
          email: dto.email,
          passwordHash,
          // Un nouveau mot de passe invalide les jetons d'accès déjà émis
          // (voir auth/strategies/jwt.strategy.ts).
          passwordChangedAt: passwordHash ? new Date() : undefined,
          displayName: dto.displayName,
          role: dto.role,
          departmentId: dto.departmentId,
          teamId: dto.teamId,
          isActive: dto.isActive,
          canApproveAutomations: dto.canApproveAutomations,
        },
        select: USER_SELECT,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Un utilisateur avec cet email existe déjà',
        );
      }
      throw error;
    }
  }

  async create(dto: CreateUserDto, actorId: string) {
    const passwordHash = await bcrypt.hash(dto.password, SALT_ROUNDS);
    const user = await this.createUserRecord(dto, passwordHash);

    await this.auditLogService.record({
      actorId,
      action: 'USER_CREATED',
      targetType: 'User',
      targetId: user.id,
      afterState: {
        email: user.email,
        displayName: user.displayName,
        ...adminSnapshot(user),
      },
    });

    return user;
  }

  async findAll() {
    return this.prisma.user.findMany({
      select: USER_SELECT,
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: USER_SELECT,
    });

    if (!user) {
      throw new NotFoundException(`Utilisateur ${id} introuvable`);
    }

    return user;
  }

  async update(id: string, dto: UpdateUserDto, actorId: string) {
    const before = await this.findOne(id);

    const passwordHash = dto.password
      ? await bcrypt.hash(dto.password, SALT_ROUNDS)
      : undefined;

    const updated = await this.updateUserRecord(id, dto, passwordHash);

    // Mot de passe changé par l'Admin (ex. « mot de passe oublié » sans
    // service courriel) ou compte désactivé : toutes les sessions ouvertes
    // de cet utilisateur sont fermées.
    if (passwordHash || dto.isActive === false) {
      await this.prisma.refreshToken.updateMany({
        where: { userId: id, revoked: false },
        data: { revoked: true },
      });
    }

    await this.auditLogService.record({
      actorId,
      action: 'USER_UPDATED',
      targetType: 'User',
      targetId: id,
      beforeState: adminSnapshot(before),
      afterState: adminSnapshot(updated),
      // Jamais le mot de passe lui-même : seulement le fait qu'il a changé.
      reason: passwordHash
        ? 'Mot de passe réinitialisé par un Admin'
        : undefined,
    });

    return updated;
  }

  // docs/06-cas-utilisation.md UC-031 étape 3, docs/05-user-stories.md
  // US-13 : remplace intégralement l'ensemble des spécialités du
  // technicien (comme un PATCH complet, pas un ajout incrémental) — les
  // catégories inconnues sont rejetées explicitement plutôt que de
  // provoquer une violation de contrainte de clé étrangère brute.
  async updateSpecialties(id: string, categoryIds: string[], actorId: string) {
    const user = await this.findOne(id);
    if (user.role !== Role.TECHNICIAN) {
      throw new BadRequestException(
        'Seul un utilisateur avec le rôle TECHNICIAN peut avoir des spécialités',
      );
    }

    if (categoryIds.length > 0) {
      const existingCategories = await this.prisma.ticketCategory.findMany({
        where: { id: { in: categoryIds } },
        select: { id: true },
      });
      if (existingCategories.length !== new Set(categoryIds).size) {
        throw new BadRequestException(
          'Une ou plusieurs catégories spécifiées sont introuvables',
        );
      }
    }

    const beforeCategoryIds = user.specialties.map((s) => s.categoryId);

    await this.prisma.$transaction([
      this.prisma.technicianSpecialty.deleteMany({ where: { userId: id } }),
      this.prisma.technicianSpecialty.createMany({
        data: categoryIds.map((categoryId) => ({ userId: id, categoryId })),
      }),
    ]);

    await this.auditLogService.record({
      actorId,
      action: 'USER_SPECIALTIES_UPDATED',
      targetType: 'User',
      targetId: id,
      beforeState: { categoryIds: beforeCategoryIds },
      afterState: { categoryIds },
    });

    return this.findOne(id);
  }
}
