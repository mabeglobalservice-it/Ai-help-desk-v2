import { SetMetadata } from '@nestjs/common';

// Étape 5 : route ouverte à un admin qui doit encore activer la double
// authentification (voir guards/jwt-auth.guard.ts) : les routes qui servent
// à l'activer, à lire sa propre identité et à se déconnecter.
export const ALLOW_WITHOUT_MFA_KEY = 'allowWithoutMfa';

export const AllowWithoutMfa = () => SetMetadata(ALLOW_WITHOUT_MFA_KEY, true);
