import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AllowWithoutMfa } from '../decorators/mfa.decorator';
import { MFA_SETUP_REQUIRED_CODE } from '../mfa.service';
import { enforceAdminMfaSetup } from './jwt-auth.guard';

describe('enforceAdminMfaSetup (étape 5)', () => {
  const reflector = new Reflector();

  const contextFor = (
    user: { mfaSetupRequired?: boolean } | undefined,
    decorate?: MethodDecorator,
  ): ExecutionContext => {
    class TestController {
      handler(this: void) {}
    }
    if (decorate) {
      decorate(
        TestController.prototype,
        'handler',
        Object.getOwnPropertyDescriptor(TestController.prototype, 'handler')!,
      );
    }
    return {
      getHandler: () => TestController.prototype.handler,
      getClass: () => TestController,
      switchToHttp: () => ({ getRequest: () => ({ method: 'GET', user }) }),
    } as unknown as ExecutionContext;
  };

  it("laisse passer tout compte qui n'a rien à activer", () => {
    expect(() =>
      enforceAdminMfaSetup(reflector, contextFor({ mfaSetupRequired: false })),
    ).not.toThrow();
    expect(() =>
      enforceAdminMfaSetup(reflector, contextFor(undefined)),
    ).not.toThrow();
  });

  it("bloque un admin qui doit l'activer, avec un code que le site reconnaît", () => {
    try {
      enforceAdminMfaSetup(reflector, contextFor({ mfaSetupRequired: true }));
      throw new Error('aurait dû être refusé');
    } catch (error) {
      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getResponse()).toMatchObject({
        error: MFA_SETUP_REQUIRED_CODE,
      });
    }
  });

  it("le laisse accéder aux routes d'activation", () => {
    expect(() =>
      enforceAdminMfaSetup(
        reflector,
        contextFor({ mfaSetupRequired: true }, AllowWithoutMfa()),
      ),
    ).not.toThrow();
  });
});
