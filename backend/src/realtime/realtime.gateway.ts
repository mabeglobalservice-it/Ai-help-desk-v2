import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { PrismaService } from '../prisma/prisma.service';
import { isDemoStaffLoginBlocked } from '../auth/demo-accounts';

interface SocketJwtPayload {
  sub: string;
  role: string;
  isReadOnly?: boolean;
  iat?: number;
  exp?: number;
}

interface AuthenticatedSocketData {
  userId: string;
  role: string;
  expiryTimer?: ReturnType<typeof setTimeout>;
}

// docs/11-documentation-api.md §13: evenements temps reel (notification.new,
// ticket.statusChanged, ticket.assigned, ticket.created). Chaque socket
// authentifie rejoint une room par utilisateur (mises a jour ciblees, ex.
// notifications) et une room par role (diffusions, ex. nouveau ticket a
// tous les superviseurs).
@WebSocketGateway({
  cors: { origin: process.env.FRONTEND_URL ?? 'http://localhost:3002' },
})
export class RealtimeGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  private readonly server!: Server;

  private readonly logger = new Logger(RealtimeGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const token = this.extractToken(client);
      if (!token) {
        throw new Error('missing token');
      }

      const payload =
        await this.jwtService.verifyAsync<SocketJwtPayload>(token);

      // Mêmes contrôles que JwtStrategy : compte actif, rôle et lecture
      // seule relus en base, jeton antérieur à un changement de mot de passe
      // refusé.
      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: {
          id: true,
          email: true,
          role: true,
          isActive: true,
          isReadOnly: true,
          passwordChangedAt: true,
        },
      });
      if (!user || !user.isActive || isDemoStaffLoginBlocked(user)) {
        throw new Error('inactive user');
      }
      if (
        user.passwordChangedAt &&
        typeof payload.iat === 'number' &&
        // iat est en secondes : un jeton émis la même seconde que le
        // changement reste accepté (celui de la reconnexion qui suit).
        payload.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)
      ) {
        throw new Error('token issued before password change');
      }

      const data = client.data as AuthenticatedSocketData;
      data.userId = user.id;
      data.role = user.role;

      // Le socket ne vit pas plus longtemps que le jeton qui l'a ouvert : le
      // frontend se reconnecte avec le nouveau jeton après rafraîchissement.
      if (typeof payload.exp === 'number') {
        const remainingMs = payload.exp * 1000 - Date.now();
        data.expiryTimer = setTimeout(
          () => client.disconnect(true),
          Math.max(remainingMs, 0),
        );
      }

      await client.join(`user:${user.id}`);
      // Les diffusions par rôle (ex. ticket.created) transportent les emails
      // des utilisateurs : un compte en lecture seule ne les reçoit pas.
      if (!user.isReadOnly) {
        await client.join(`role:${user.role}`);
      }
    } catch (error) {
      this.logger.warn(
        `Rejecting unauthenticated socket connection: ${(error as Error).message}`,
      );
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    // Socket.IO retire le client de ses rooms automatiquement ; seul le
    // minuteur d'expiration est à nettoyer.
    const data = client.data as AuthenticatedSocketData | undefined;
    if (data?.expiryTimer) clearTimeout(data.expiryTimer);
  }

  private extractToken(client: Socket): string | undefined {
    const authToken = client.handshake.auth?.token as string | undefined;
    if (authToken) return authToken;

    const header = client.handshake.headers.authorization;
    if (header?.startsWith('Bearer ')) return header.slice(7);

    return undefined;
  }

  emitToUser(userId: string, event: string, payload: unknown) {
    this.server.to(`user:${userId}`).emit(event, payload);
  }

  emitToRole(role: string, event: string, payload: unknown) {
    this.server.to(`role:${role}`).emit(event, payload);
  }
}
