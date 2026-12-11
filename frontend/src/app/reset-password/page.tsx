"use client";

import { type FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { ApiError, resetPassword } from "@/lib/api";
import { AuthPageShell } from "@/components/auth-page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";

const MIN_LENGTH = 8;
const MAX_LENGTH = 72;

// Le jeton arrive dans le fragment (#token=...) du lien reçu par courriel :
// jamais envoyé au serveur web ni conservé dans l'historique après lecture.
function readTokenFromHash(): string | null {
  const match = window.location.hash.match(/token=([0-9a-f]{64})/i);
  return match ? match[1] : null;
}

export default function ResetPasswordPage() {
  // Rendu côté client uniquement (SessionBootstrap ne rend rien côté
  // serveur) : la lecture de l'adresse peut se faire à l'initialisation.
  const [token] = useState<string | null | undefined>(() =>
    typeof window === "undefined" ? undefined : readTokenFromHash(),
  );
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (token) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [token]);

  const tooShort = password.length > 0 && password.length < MIN_LENGTH;
  const mismatch = confirm.length > 0 && password !== confirm;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || tooShort || mismatch || !password) return;
    setError(null);
    setIsSubmitting(true);
    try {
      const { message } = await resetPassword(token, password);
      setDone(message);
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 400
          ? err.message
          : err instanceof ApiError && err.status === 429
            ? "Trop de tentatives. Patientez quelques minutes avant de réessayer."
            : "Le changement n'a pas pu être enregistré. Réessayez dans un instant.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  if (token === undefined) {
    return <AuthPageShell title="Nouveau mot de passe" description="Chargement..."> </AuthPageShell>;
  }

  if (done) {
    return (
      <AuthPageShell title="Mot de passe modifié" description="Vous avez été déconnecté de tous vos appareils.">
        <div className="space-y-4">
          <Alert>
            <AlertDescription>{done}</AlertDescription>
          </Alert>
          <Button className="w-full" nativeButton={false} render={<Link href="/login" />}>
            Se connecter
          </Button>
        </div>
      </AuthPageShell>
    );
  }

  if (!token) {
    return (
      <AuthPageShell title="Lien incomplet" description="Ce lien de réinitialisation est invalide.">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Ouvrez le lien complet reçu par courriel, ou faites une nouvelle demande.
          </p>
          <Button className="w-full" nativeButton={false} render={<Link href="/forgot-password" />}>
            Faire une nouvelle demande
          </Button>
        </div>
      </AuthPageShell>
    );
  }

  return (
    <AuthPageShell
      title="Nouveau mot de passe"
      description={`Choisissez un mot de passe d'au moins ${MIN_LENGTH} caractères.`}
    >
      <form className="space-y-4" onSubmit={handleSubmit}>
        <div className="space-y-2">
          <Label htmlFor="new-password">Nouveau mot de passe</Label>
          <Input
            id="new-password"
            name="new-password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            required
            autoFocus
            minLength={MIN_LENGTH}
            maxLength={MAX_LENGTH}
            aria-invalid={tooShort || undefined}
            aria-describedby="new-password-help"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <p id="new-password-help" className={`text-xs ${tooShort ? "text-destructive" : "text-muted-foreground"}`}>
            Au moins {MIN_LENGTH} caractères. Une courte phrase est plus facile à retenir.
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirm-password">Confirmer le mot de passe</Label>
          <Input
            id="confirm-password"
            name="confirm-password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            required
            maxLength={MAX_LENGTH}
            aria-invalid={mismatch || undefined}
            aria-describedby={mismatch ? "confirm-password-error" : undefined}
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
          />
          {mismatch ? (
            <p id="confirm-password-error" className="text-xs text-destructive">
              Les deux mots de passe ne sont pas identiques.
            </p>
          ) : null}
        </div>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <input
            type="checkbox"
            checked={showPassword}
            onChange={(event) => setShowPassword(event.target.checked)}
          />
          Afficher les mots de passe
        </label>

        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <Button
          type="submit"
          className="w-full"
          disabled={isSubmitting || !password || tooShort || mismatch || password !== confirm}
        >
          {isSubmitting ? "Enregistrement..." : "Enregistrer le mot de passe"}
        </Button>
      </form>
    </AuthPageShell>
  );
}
