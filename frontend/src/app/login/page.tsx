"use client";

import { type FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ApiError,
  SECURITY_PAGE,
  login,
  loginWithMfa,
  type LoginSuccess,
} from "@/lib/api";
import { saveSession } from "@/lib/session";
import { homePathForRole } from "@/lib/roles";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/password-input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";

const STATUS_LINES = ["AUTH · EN LIGNE", "TICKETS · SYNCHRONISÉ", "AGENT IA · PRÊT"];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Étape 5 : deuxième étape (code de l'application d'authentification).
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [useRecoveryCode, setUseRecoveryCode] = useState(false);

  function finishLogin({ accessToken, user, mfaSetupRequired }: LoginSuccess) {
    saveSession(accessToken, user);
    router.push(
      mfaSetupRequired
        ? `${SECURITY_PAGE}?obligatoire=1`
        : homePathForRole(user.role),
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const result = await login(email.trim(), password);
      if (result.mfaRequired) {
        setMfaToken(result.mfaToken);
        setCode("");
        setUseRecoveryCode(false);
        setIsSubmitting(false);
        return;
      }
      finishLogin(result);
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401
          ? "Email ou mot de passe incorrect."
          : err instanceof ApiError && err.status === 429
            ? "Trop de tentatives. Patientez une minute avant de réessayer."
            : "Impossible de se connecter pour le moment. Le serveur peut mettre jusqu'à une minute à démarrer : réessayez.",
      );
      setIsSubmitting(false);
    }
  }

  async function handleMfaSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mfaToken) return;
    setError(null);
    setIsSubmitting(true);

    try {
      finishLogin(await loginWithMfa(mfaToken, code.trim()));
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.status === 401 &&
        /expir/i.test(err.message)
      ) {
        // Les 5 minutes sont passées : on repart du mot de passe.
        setMfaToken(null);
        setPassword("");
      }
      setError(
        err instanceof ApiError && err.status === 429
          ? "Trop de codes incorrects. Patientez quelques minutes avant de réessayer."
          : err instanceof ApiError &&
              err.status === 401 &&
              /expir/i.test(err.message)
            ? err.message
            : err instanceof ApiError && err.status === 401
              ? "Code incorrect. Vérifiez que l'heure de votre téléphone est automatique, puis réessayez."
              : "Impossible de vérifier le code pour le moment. Réessayez dans un instant.",
      );
      setIsSubmitting(false);
    }
  }

  function backToPassword() {
    setMfaToken(null);
    setCode("");
    setPassword("");
    setError(null);
  }

  return (
    <div className="grid min-h-screen md:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-ink px-12 py-10 text-ink-foreground md:flex md:flex-col md:justify-between">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,transparent,rgba(0,0,0,0.4))]"
        />
        <div className="relative">
          <p className="font-mono text-xs tracking-[0.25em] text-signal-slate">SYSTÈME</p>
          <h1 className="mt-3 font-sans text-3xl font-semibold tracking-tight">
            AI Help Desk
          </h1>
          <p className="mt-2 max-w-xs text-sm text-ink-foreground/70">
            Support IT interne assisté par IA — diagnostic, tickets et automatisation supervisée.
          </p>
        </div>

        <ul className="relative space-y-2 font-mono text-xs text-signal-slate">
          {STATUS_LINES.map((line, index) => (
            <li
              key={line}
              className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-left-2 flex items-center gap-2 border-t border-ink-line pt-2 first:border-t-0 first:pt-0"
              style={{ animationDelay: `${index * 150}ms`, animationDuration: "500ms", animationFillMode: "backwards" }}
            >
              <span className="size-1.5 rounded-full bg-signal-moss" />
              {line}
            </li>
          ))}
        </ul>
      </aside>

      <main className="flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-sm">
          <div className="mb-8 md:hidden">
            <p className="font-mono text-xs tracking-[0.25em] text-muted-foreground">SYSTÈME</p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight">AI Help Desk</h1>
          </div>

          <Card className="border-border/80">
            {mfaToken ? (
              <>
                <CardHeader>
                  <CardTitle className="text-xl">Vérification en deux étapes</CardTitle>
                  <CardDescription>
                    {useRecoveryCode
                      ? "Entrez un de vos codes de secours (format XXXX-XXXX). Chaque code ne sert qu'une fois."
                      : "Ouvrez votre application d'authentification et entrez le code à 6 chiffres affiché pour AI Help Desk."}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form className="space-y-4" onSubmit={handleMfaSubmit} noValidate>
                    <div className="space-y-2">
                      <Label htmlFor="mfa-code">{useRecoveryCode ? "Code de secours" : "Code à 6 chiffres"}</Label>
                      <Input
                        id="mfa-code"
                        name="mfa-code"
                        autoFocus
                        required
                        autoComplete="one-time-code"
                        inputMode={useRecoveryCode ? "text" : "numeric"}
                        maxLength={useRecoveryCode ? 20 : 6}
                        placeholder={useRecoveryCode ? "XXXX-XXXX" : "123456"}
                        className="font-mono tracking-widest"
                        value={code}
                        onChange={(event) =>
                          setCode(
                            useRecoveryCode
                              ? event.target.value.toUpperCase()
                              : event.target.value.replace(/\D/g, "").slice(0, 6),
                          )
                        }
                      />
                    </div>

                    {error ? (
                      <Alert variant="destructive">
                        <AlertDescription>{error}</AlertDescription>
                      </Alert>
                    ) : null}

                    <Button
                      type="submit"
                      className="w-full"
                      disabled={isSubmitting || (useRecoveryCode ? code.trim().length < 8 : code.length !== 6)}
                    >
                      {isSubmitting ? "Vérification..." : "Vérifier"}
                    </Button>
                    <div className="flex flex-col gap-2 text-sm">
                      <button
                        type="button"
                        className="text-left text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:underline"
                        onClick={() => {
                          setUseRecoveryCode((value) => !value);
                          setCode("");
                          setError(null);
                        }}
                      >
                        {useRecoveryCode
                          ? "Utiliser plutôt le code de l'application"
                          : "Téléphone perdu ? Utiliser un code de secours"}
                      </button>
                      <button
                        type="button"
                        className="text-left text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:underline"
                        onClick={backToPassword}
                      >
                        Revenir au mot de passe
                      </button>
                    </div>
                  </form>
                </CardContent>
              </>
            ) : (
              <>
                <CardHeader>
                  <CardTitle className="text-xl">Se connecter</CardTitle>
                  <CardDescription>Accédez à votre espace de support IT.</CardDescription>
                </CardHeader>
                <CardContent>
                  <form className="space-y-4" onSubmit={handleSubmit} noValidate>
                    <div className="space-y-2">
                      <Label htmlFor="email">Email</Label>
                      <Input
                        id="email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="password">Mot de passe</Label>
                        <Link
                          href="/forgot-password"
                          className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:underline"
                        >
                          Mot de passe oublié ?
                        </Link>
                      </div>
                      <PasswordInput
                        id="password"
                        name="password"
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                      />
                    </div>

                    {error ? (
                      <Alert variant="destructive">
                        <AlertDescription>{error}</AlertDescription>
                      </Alert>
                    ) : null}

                    <Button type="submit" className="w-full" disabled={isSubmitting}>
                      {isSubmitting ? "Connexion..." : "Se connecter"}
                    </Button>
                  </form>
                </CardContent>
              </>
            )}
          </Card>
        </div>
      </main>
    </div>
  );
}
