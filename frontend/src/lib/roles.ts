import type { Role } from "./api";

// Libellés affichés à l'utilisateur : jamais le nom technique du rôle.
export const ROLE_LABELS: Record<Role, string> = {
  EMPLOYEE: "Employé",
  TECHNICIAN: "Technicien",
  SUPERVISOR: "Superviseur",
  ADMIN: "Admin",
};

export function roleLabel(role: string | undefined | null): string {
  return role && role in ROLE_LABELS ? ROLE_LABELS[role as Role] : "";
}

// Première page après la connexion : le superviseur et l'admin pilotent
// depuis le tableau de bord, l'employé et le technicien travaillent depuis
// leur liste de tickets.
export function homePathForRole(role: string | undefined | null): string {
  return role === "SUPERVISOR" || role === "ADMIN" ? "/dashboard" : "/tickets";
}
