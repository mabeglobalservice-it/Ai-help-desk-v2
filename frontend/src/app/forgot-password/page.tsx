"use client";

import { type FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { ApiError, getPasswordResetStatus, requestPasswordReset } from "@/lib/api";
import { AuthPageShell } from "@/components/auth-page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [emailEnabled, setEmailEnabled] = useState<boolean | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    getPasswordResetStatus()
      .then((status) => setEmailEnabled(status.emailEnabled))
      // Statut inconnu (serveur qui démarre) : on affiche le formulaire.
      .catch(() => setEmailEnabled(true));
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const { message } = await requestPasswordReset(email.trim());
      setConfirmation(message);
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 429
          ? "Trop de demandes. Patientez quelques minutes avant de réessayer."
          : err instanceof ApiError && err.status === 400
            ? "Entrez une adresse courriel valide."
            : "La demande n'a pas pu être envoyée. Le serveur peut mettre jusqu'à une minute à démarrer : réessayez.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthPageShell
      title="Mot de passe oublié"
      description="Entrez l'adresse de votre compte. Vous recevrez un lien pour choisir un nouveau mot de passe."
    >
      {emailEnabled === false ? (
        <div className="space-y-4">
          <Alert>
            <AlertDescription>
              L&apos;envoi de courriels n&apos;est pas activé sur ce service. Demandez à votre administrateur de
              réinitialiser votre mot de passe depuis la page Utilisateurs.
            </AlertDescription>
          </Alert>
          <Button variant="outline" className="w-full" nativeButton={false} render={<Link href="/login" />}>
            Retour à la connexion
          </Button>
        </div>
      ) : confirmation ? (
        <div className="space-y-4">
          <Alert>
            <AlertDescription>{confirmation}</AlertDescription>
          </Alert>
          <p className="text-sm text-muted-foreground">Le lien est valable 30 minutes et ne sert qu&apos;une fois.</p>
          <Button variant="outline" className="w-full" nativeButton={false} render={<Link href="/login" />}>
            Retour à la connexion
          </Button>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              autoFocus
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>

          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <Button type="submit" className="w-full" disabled={isSubmitting || !email.trim()}>
            {isSubmitting ? "Envoi..." : "Recevoir le lien"}
          </Button>
          <p className="text-center text-sm">
            <Link href="/login" className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
              Retour à la connexion
            </Link>
          </p>
        </form>
      )}
    </AuthPageShell>
  );
}
