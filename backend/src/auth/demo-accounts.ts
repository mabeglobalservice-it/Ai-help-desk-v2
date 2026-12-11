// Comptes de démonstration créés par prisma/seed-demo.ts : adresses en
// @demo.example (domaine réservé, RFC 2606), visibles dans le code public.
// Seul le compte visiteur en lecture seule (users.is_read_only = true) peut
// s'y connecter par défaut : les autres comptes de démo (superviseur,
// techniciens, employés) partagent un même mot de passe et donneraient un
// accès en écriture à quiconque le devine. Ils restent en base pour que les
// tickets de démonstration gardent leurs auteurs et techniciens.
//
// DEMO_STAFF_LOGIN_ENABLED=true rouvre leur connexion (ex. présentation en
// direct), à refermer ensuite.
export const DEMO_EMAIL_DOMAIN = 'demo.example';

export function isDemoEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith(`@${DEMO_EMAIL_DOMAIN}`);
}

export function isDemoStaffLoginBlocked(user: {
  email: string;
  isReadOnly: boolean;
}): boolean {
  if (user.isReadOnly) return false;
  if (process.env.DEMO_STAFF_LOGIN_ENABLED === 'true') return false;
  return isDemoEmail(user.email);
}
