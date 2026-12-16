import {
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import type { Request } from 'express';
import { ALLOW_WITHOUT_MFA_KEY } from '../decorators/mfa.decorator';
import {
  MFA_SETUP_REQUIRED_CODE,
  MFA_SETUP_REQUIRED_MESSAGE,
} from '../mfa.service';
import { ReadOnlyGuard } from './read-only.guard';

// Étape 5 : un admin qui doit encore activer la double authentification
// n'a accès qu'aux routes marquées @AllowWithoutMfa().
export function enforceAdminMfaSetup(
  reflector: Reflector,
  context: ExecutionContext,
): void {
  const request = context.switchToHttp().getRequest<Request>();
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- même cas que roles.guard.ts : le cast est requis par `nest build`.
  const user = request.user as { mfaSetupRequired?: boolean } | undefined;
  if (!user?.mfaSetupRequired) return;

  const allowed = reflector.getAllAndOverride<boolean>(ALLOW_WITHOUT_MFA_KEY, [
    context.getHandler(),
    context.getClass(),
  ]);
  if (!allowed) {
    throw new ForbiddenException({
      statusCode: 403,
      error: MFA_SETUP_REQUIRED_CODE,
      message: MFA_SETUP_REQUIRED_MESSAGE,
    });
  }
}

// Toute route authentifiée passe par ce garde : la restriction des comptes
// en lecture seule y est donc appliquée partout, sans dépendre d'un
// @UseGuards() supplémentaire sur chaque contrôleur. Il en va de même pour
// l'obligation de double authentification des admins (étape 5).
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  private readonly readOnlyGuard: ReadOnlyGuard;

  constructor(private readonly reflector: Reflector) {
    super();
    this.readOnlyGuard = new ReadOnlyGuard(reflector);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const authenticated = (await super.canActivate(context)) as boolean;
    if (!authenticated || !this.readOnlyGuard.canActivate(context)) {
      return false;
    }

    enforceAdminMfaSetup(this.reflector, context);
    return true;
  }
}
