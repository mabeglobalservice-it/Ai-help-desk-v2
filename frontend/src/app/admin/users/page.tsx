"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ApiError,
  createUser,
  getDepartments,
  getTeams,
  getTicketCategories,
  getUsers,
  resetUserMfa,
  updateUser,
  updateUserSpecialties,
  type AdminUser,
  type Department,
  type Role,
  type Team,
  type TicketCategory,
} from "@/lib/api";
import { clearSession, getToken } from "@/lib/session";
import { useSessionUser } from "@/lib/use-session-user";
import { ROLE_LABELS } from "@/lib/roles";
import { normalizeSearch } from "@/lib/ticket-views";
import { AppHeader } from "@/components/app-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/password-input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Alert, AlertDescription } from "@/components/ui/alert";

const ROLES: Role[] = ["EMPLOYEE", "TECHNICIAN", "SUPERVISOR", "ADMIN"];
const NO_DEPARTMENT = "NONE";
const NO_TEAM = "NONE";

const dateFormatter = new Intl.DateTimeFormat("fr-CA", {
  dateStyle: "medium",
});

export default function AdminUsersPage() {
  const router = useRouter();
  const user = useSessionUser();

  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [categories, setCategories] = useState<TicketCategory[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("EMPLOYEE");
  const [departmentId, setDepartmentId] = useState(NO_DEPARTMENT);
  const [teamId, setTeamId] = useState(NO_TEAM);
  const [createError, setCreateError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  // Réinitialisation du mot de passe par l'Admin (repli quand aucun service
  // de courriel n'est configuré pour « Mot de passe oublié »).
  const [resetTarget, setResetTarget] = useState<AdminUser | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [resetConfirm, setResetConfirm] = useState("");
  const [resetError, setResetError] = useState<string | null>(null);
  const [isResetting, setIsResetting] = useState(false);
  const resetInputRef = useRef<HTMLInputElement>(null);

  // Recherche dans la liste : par nom, courriel, rôle, équipe ou département.
  const [userSearch, setUserSearch] = useState("");
  const userQuery = normalizeSearch(userSearch);
  const visibleUsers =
    users?.filter((candidate) => {
      if (!userQuery) return true;
      const haystack = normalizeSearch(
        [
          candidate.displayName,
          candidate.email,
          ROLE_LABELS[candidate.role],
          candidate.team?.name ?? "",
          candidate.department?.name ?? "",
          candidate.isActive ? "actif" : "inactif",
        ].join(" "),
      );
      return userQuery.split(/\s+/).every((word) => haystack.includes(word));
    }) ?? null;

  // Le formulaire s'ouvre au-dessus de la liste : on y amène le curseur pour
  // que l'admin le voie, même s'il a cliqué tout en bas du tableau.
  useEffect(() => {
    if (resetTarget) resetInputRef.current?.focus();
  }, [resetTarget]);

  const loadUsers = useCallback(
    (token: string) => {
      return getUsers(token)
        .then((data) => {
          setUsers(data);
          setLoadError(null);
        })
        .catch((err) => {
          if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
            clearSession();
            router.replace("/login");
            return;
          }
          setLoadError("Impossible de charger les utilisateurs pour le moment.");
        });
    },
    [router],
  );

  useEffect(() => {
    const token = getToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    if (user && user.role !== "ADMIN") return;
    if (!user) return;

    loadUsers(token);
    getDepartments(token)
      .then(setDepartments)
      .catch(() => {
        // best-effort: department dropdown just stays empty
      });
    getTeams(token)
      .then(setTeams)
      .catch(() => {
        // best-effort: team dropdown just stays empty
      });
    getTicketCategories(token)
      .then(setCategories)
      .catch(() => {
        // best-effort: specialty picker just stays empty
      });
  }, [router, user, loadUsers]);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = getToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    setCreateError(null);
    setIsSubmitting(true);
    try {
      await createUser(token, {
        email,
        password,
        displayName,
        role,
        departmentId: departmentId === NO_DEPARTMENT ? undefined : departmentId,
        teamId: teamId === NO_TEAM ? undefined : teamId,
      });
      setDisplayName("");
      setEmail("");
      setPassword("");
      setRole("EMPLOYEE");
      setDepartmentId(NO_DEPARTMENT);
      setTeamId(NO_TEAM);
      toast.success("Utilisateur créé avec succès");
      nameInputRef.current?.focus();
      await loadUsers(token);
    } catch (err) {
      setCreateError(
        err instanceof ApiError ? err.message : "Impossible de créer l'utilisateur pour le moment.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleRoleChange(targetUser: AdminUser, newRole: Role) {
    const token = getToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    setRowError(null);
    try {
      await updateUser(token, targetUser.id, { role: newRole });
      await loadUsers(token);
    } catch (err) {
      setRowError(err instanceof ApiError ? err.message : "Impossible de modifier le rôle pour le moment.");
    }
  }

  async function handleTeamChange(targetUser: AdminUser, newTeamId: string) {
    const token = getToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    setRowError(null);
    try {
      await updateUser(token, targetUser.id, { teamId: newTeamId === NO_TEAM ? null : newTeamId });
      await loadUsers(token);
    } catch (err) {
      setRowError(err instanceof ApiError ? err.message : "Impossible de modifier l'équipe pour le moment.");
    }
  }

  function openResetPassword(targetUser: AdminUser) {
    setResetTarget(targetUser);
    setResetPassword("");
    setResetConfirm("");
    setResetError(null);
  }

  async function handleResetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resetTarget) return;
    if (resetPassword !== resetConfirm) {
      setResetError("Les deux mots de passe ne sont pas identiques.");
      return;
    }
    const token = getToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    setIsResetting(true);
    setResetError(null);
    try {
      await updateUser(token, resetTarget.id, { password: resetPassword });
      toast.success(
        `Mot de passe de ${resetTarget.displayName} réinitialisé. Ses sessions ouvertes ont été fermées.`,
      );
      setResetTarget(null);
      setResetPassword("");
      setResetConfirm("");
    } catch (err) {
      setResetError(
        err instanceof ApiError ? err.message : "Impossible de réinitialiser le mot de passe pour le moment.",
      );
    } finally {
      setIsResetting(false);
    }
  }

  // Étape 5 : téléphone perdu. Un autre admin efface la double
  // authentification du compte ; la personne la réactive à sa prochaine
  // connexion (obligatoire si le réglage est actif pour les admins).
  async function handleResetMfa(targetUser: AdminUser) {
    if (
      !window.confirm(
        `Réinitialiser la double authentification de ${targetUser.displayName} ? Ses sessions ouvertes seront fermées et elle devra la réactiver.`,
      )
    ) {
      return;
    }
    const token = getToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    setRowError(null);
    try {
      await resetUserMfa(token, targetUser.id);
      toast.success(
        `Double authentification de ${targetUser.displayName} réinitialisée.`,
      );
      await loadUsers(token);
    } catch (err) {
      setRowError(
        err instanceof ApiError
          ? err.message
          : "Impossible de réinitialiser la double authentification pour le moment.",
      );
    }
  }

  async function handleToggleActive(targetUser: AdminUser) {
    const token = getToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    setRowError(null);
    try {
      await updateUser(token, targetUser.id, { isActive: !targetUser.isActive });
      await loadUsers(token);
    } catch (err) {
      setRowError(err instanceof ApiError ? err.message : "Impossible de modifier le statut pour le moment.");
    }
  }

  // docs/06-cas-utilisation.md UC-022: un TECHNICIAN "habilité" peut
  // approuver les actions sensibles du module Automation, au même titre
  // qu'un SUPERVISOR (qui l'est toujours, sans besoin de ce drapeau).
  async function handleToggleApproval(targetUser: AdminUser) {
    const token = getToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    setRowError(null);
    try {
      await updateUser(token, targetUser.id, {
        canApproveAutomations: !targetUser.canApproveAutomations,
      });
      await loadUsers(token);
    } catch (err) {
      setRowError(
        err instanceof ApiError ? err.message : "Impossible de modifier ce droit pour le moment.",
      );
    }
  }

  // docs/06-cas-utilisation.md UC-031 étape 3 : l'API remplace l'ensemble
  // complet des spécialités — l'ajout/retrait ci-dessous recalcule la liste
  // complète côté client avant d'appeler le PATCH.
  async function handleAddSpecialty(targetUser: AdminUser, categoryId: string) {
    const token = getToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    setRowError(null);
    try {
      const nextCategoryIds = [
        ...targetUser.specialties.map((s) => s.categoryId),
        categoryId,
      ];
      await updateUserSpecialties(token, targetUser.id, nextCategoryIds);
      await loadUsers(token);
    } catch (err) {
      setRowError(
        err instanceof ApiError ? err.message : "Impossible d'ajouter cette spécialité pour le moment.",
      );
    }
  }

  async function handleRemoveSpecialty(targetUser: AdminUser, categoryId: string) {
    const token = getToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    setRowError(null);
    try {
      const nextCategoryIds = targetUser.specialties
        .map((s) => s.categoryId)
        .filter((id) => id !== categoryId);
      await updateUserSpecialties(token, targetUser.id, nextCategoryIds);
      await loadUsers(token);
    } catch (err) {
      setRowError(
        err instanceof ApiError ? err.message : "Impossible de retirer cette spécialité pour le moment.",
      );
    }
  }

  if (user && user.role !== "ADMIN") {
    return (
      <div className="min-h-screen bg-background">
        <AppHeader title="Utilisateurs" />
        <main className="mx-auto max-w-lg px-6 py-16">
          <Alert>
            <AlertDescription>Cette page est réservée aux administrateurs.</AlertDescription>
          </Alert>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <AppHeader title="Utilisateurs" />

      <main className="mx-auto max-w-5xl px-6 py-8">
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-xl">Créer un utilisateur</CardTitle>
              <CardDescription>
                L&apos;utilisateur pourra se connecter immédiatement avec ces identifiants.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {createError ? (
                <Alert variant="destructive" className="mb-4">
                  <AlertDescription>{createError}</AlertDescription>
                </Alert>
              ) : null}
              <form className="grid grid-cols-1 gap-4 sm:grid-cols-2" onSubmit={handleCreate} noValidate>
                <div className="space-y-2">
                  <Label htmlFor="new-user-name">Nom</Label>
                  <Input
                    id="new-user-name"
                    ref={nameInputRef}
                    required
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    placeholder="Ex. Nathalie Tremblay"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="new-user-email">Email</Label>
                  <Input
                    id="new-user-email"
                    type="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="nathalie@example.com"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="new-user-password">Mot de passe</Label>
                  <PasswordInput
                    id="new-user-password"
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="8 caractères minimum"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="new-user-role">Rôle</Label>
                  <Select value={role} onValueChange={(value) => setRole((value ?? "EMPLOYEE") as Role)}>
                    <SelectTrigger id="new-user-role" className="w-full">
                      <SelectValue placeholder="Choisir un rôle">
                        {(value: string | null) => (value ? ROLE_LABELS[value as Role] : "Choisir un rôle")}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {ROLES.map((r) => (
                        <SelectItem key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="new-user-department">Département</Label>
                  <Select
                    value={departmentId}
                    onValueChange={(value) => setDepartmentId(value ?? NO_DEPARTMENT)}
                  >
                    <SelectTrigger id="new-user-department" className="w-full">
                      <SelectValue placeholder="Aucun département">
                        {(value: string | null) =>
                          value && value !== NO_DEPARTMENT
                            ? (departments.find((department) => department.id === value)?.name ??
                              "Aucun département")
                            : "Aucun département"
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_DEPARTMENT}>Aucun département</SelectItem>
                      {departments.map((department) => (
                        <SelectItem key={department.id} value={department.id}>
                          {department.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="new-user-team">Équipe</Label>
                  <Select value={teamId} onValueChange={(value) => setTeamId(value ?? NO_TEAM)}>
                    <SelectTrigger id="new-user-team" className="w-full">
                      <SelectValue placeholder="Aucune équipe">
                        {(value: string | null) =>
                          value && value !== NO_TEAM
                            ? (teams.find((team) => team.id === value)?.name ?? "Aucune équipe")
                            : "Aucune équipe"
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_TEAM}>Aucune équipe</SelectItem>
                      {teams.map((team) => (
                        <SelectItem key={team.id} value={team.id}>
                          {team.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit" disabled={isSubmitting}>
                    {isSubmitting ? "Création..." : "Créer l'utilisateur"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {resetTarget ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-xl">
                  Réinitialiser le mot de passe de {resetTarget.displayName}
                </CardTitle>
                <CardDescription>
                  Communiquez le nouveau mot de passe à la personne de vive voix, jamais par
                  courriel. Toutes ses sessions ouvertes seront fermées.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleResetPassword} className="grid gap-4 sm:max-w-md">
                  <div className="grid gap-2">
                    <Label htmlFor="reset-user-password">Nouveau mot de passe</Label>
                    <PasswordInput
                      id="reset-user-password"
                      ref={resetInputRef}
                      autoComplete="new-password"
                      minLength={8}
                      maxLength={72}
                      required
                      value={resetPassword}
                      onChange={(event) => setResetPassword(event.target.value)}
                    />
                    <p className="text-xs text-muted-foreground">8 caractères au minimum.</p>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="reset-user-password-confirm">Confirmer le mot de passe</Label>
                    <PasswordInput
                      id="reset-user-password-confirm"
                      autoComplete="new-password"
                      minLength={8}
                      maxLength={72}
                      required
                      value={resetConfirm}
                      onChange={(event) => setResetConfirm(event.target.value)}
                    />
                  </div>
                  {resetError ? (
                    <Alert variant="destructive">
                      <AlertDescription>{resetError}</AlertDescription>
                    </Alert>
                  ) : null}
                  <div className="flex gap-2">
                    <Button type="submit" disabled={isResetting}>
                      {isResetting ? "Enregistrement…" : "Enregistrer le mot de passe"}
                    </Button>
                    <Button type="button" variant="outline" onClick={() => setResetTarget(null)}>
                      Annuler
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle className="text-xl">Utilisateurs</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="w-full sm:max-w-sm">
                  <Label htmlFor="user-search" className="sr-only">
                    Rechercher un utilisateur
                  </Label>
                  <Input
                    id="user-search"
                    type="search"
                    value={userSearch}
                    onChange={(event) => setUserSearch(event.target.value)}
                    placeholder="Rechercher : nom, courriel, rôle, équipe…"
                    className="text-base sm:text-sm"
                  />
                </div>
                {users ? (
                  <p className="text-sm text-muted-foreground" aria-live="polite">
                    {visibleUsers?.length ?? 0} sur {users.length}
                  </p>
                ) : null}
              </div>
              {rowError ? (
                <Alert variant="destructive" className="mb-4">
                  <AlertDescription>{rowError}</AlertDescription>
                </Alert>
              ) : null}
              {loadError ? (
                <Alert variant="destructive">
                  <AlertDescription>{loadError}</AlertDescription>
                </Alert>
              ) : users === null ? (
                <p className="text-sm text-muted-foreground">Chargement des utilisateurs...</p>
              ) : (
                <div className="overflow-x-auto rounded-md border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Nom</TableHead>
                        <TableHead>Email</TableHead>
                        <TableHead>Rôle</TableHead>
                        <TableHead>Département</TableHead>
                        <TableHead>Équipe</TableHead>
                        <TableHead>Spécialités</TableHead>
                        <TableHead>Statut</TableHead>
                        <TableHead>Double auth.</TableHead>
                        <TableHead>Approbations</TableHead>
                        <TableHead>Créé le</TableHead>
                        <TableHead />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(visibleUsers ?? []).map((rowUser) => (
                        <TableRow key={rowUser.id}>
                          <TableCell className="font-medium">{rowUser.displayName}</TableCell>
                          <TableCell className="text-muted-foreground">{rowUser.email}</TableCell>
                          <TableCell>
                            <Select
                              value={rowUser.role}
                              onValueChange={(value) => value && handleRoleChange(rowUser, value as Role)}
                            >
                              <SelectTrigger className="w-36">
                                <SelectValue placeholder="Rôle">
                                  {(value: string | null) => (value ? ROLE_LABELS[value as Role] : "Rôle")}
                                </SelectValue>
                              </SelectTrigger>
                              <SelectContent>
                                {ROLES.map((r) => (
                                  <SelectItem key={r} value={r}>
                                    {ROLE_LABELS[r]}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {rowUser.department?.name ?? "—"}
                          </TableCell>
                          <TableCell>
                            <Select
                              value={rowUser.teamId ?? NO_TEAM}
                              onValueChange={(value) => value && handleTeamChange(rowUser, value)}
                            >
                              <SelectTrigger className="w-40">
                                <SelectValue placeholder="Aucune équipe">
                                  {(value: string | null) =>
                                    value && value !== NO_TEAM
                                      ? (teams.find((team) => team.id === value)?.name ?? "Aucune équipe")
                                      : "Aucune équipe"
                                  }
                                </SelectValue>
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value={NO_TEAM}>Aucune équipe</SelectItem>
                                {teams.map((team) => (
                                  <SelectItem key={team.id} value={team.id}>
                                    {team.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </TableCell>
                          <TableCell>
                            {rowUser.role === "TECHNICIAN" ? (
                              <div className="flex flex-col gap-1">
                                <div className="flex flex-wrap gap-1">
                                  {rowUser.specialties.length === 0 ? (
                                    <span className="text-xs text-muted-foreground">Aucune</span>
                                  ) : (
                                    rowUser.specialties.map((specialty) => (
                                      <Badge
                                        key={specialty.categoryId}
                                        variant="outline"
                                        className="cursor-pointer"
                                        onClick={() => handleRemoveSpecialty(rowUser, specialty.categoryId)}
                                        title="Cliquer pour retirer"
                                      >
                                        {specialty.category.name} ×
                                      </Badge>
                                    ))
                                  )}
                                </div>
                                {categories.some(
                                  (category) =>
                                    !rowUser.specialties.some((s) => s.categoryId === category.id),
                                ) ? (
                                  <Select
                                    value=""
                                    onValueChange={(value) => value && handleAddSpecialty(rowUser, value)}
                                  >
                                    <SelectTrigger className="h-7 w-40 text-xs">
                                      <SelectValue placeholder="+ Ajouter" />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {categories
                                        .filter(
                                          (category) =>
                                            !rowUser.specialties.some(
                                              (s) => s.categoryId === category.id,
                                            ),
                                        )
                                        .map((category) => (
                                          <SelectItem key={category.id} value={category.id}>
                                            {category.name}
                                          </SelectItem>
                                        ))}
                                    </SelectContent>
                                  </Select>
                                ) : null}
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <Badge variant={rowUser.isActive ? "secondary" : "destructive"}>
                              {rowUser.isActive ? "Actif" : "Inactif"}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {rowUser.mfaEnabledAt ? (
                              <Badge variant="secondary">Activée</Badge>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                —
                              </span>
                            )}
                          </TableCell>
                          <TableCell>
                            {rowUser.role === "TECHNICIAN" ? (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleToggleApproval(rowUser)}
                              >
                                {rowUser.canApproveAutomations ? "Habilité" : "Non habilité"}
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {dateFormatter.format(new Date(rowUser.createdAt))}
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-2">
                              <Button variant="outline" size="sm" onClick={() => handleToggleActive(rowUser)}>
                                {rowUser.isActive ? "Désactiver" : "Activer"}
                              </Button>
                              <Button variant="outline" size="sm" onClick={() => openResetPassword(rowUser)}>
                                Mot de passe
                              </Button>
                              {rowUser.mfaEnabledAt &&
                              rowUser.id !== user?.id ? (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleResetMfa(rowUser)}
                                >
                                  Réinit. double auth.
                                </Button>
                              ) : null}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
