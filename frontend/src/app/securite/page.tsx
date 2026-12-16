"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import QRCode from "qrcode";
import {
  ApiError,
  confirmMfaSetup,
  disableMfa,
  getMfaStatus,
  regenerateMfaRecoveryCodes,
  startMfaSetup,
  type MfaStatus,
} from "@/lib/api";
import { clearSession, getToken } from "@/lib/session";
import { homePathForRole } from "@/lib/roles";
import { useSessionUser } from "@/lib/use-session-user";
import { AppHeader } from "@/components/app-header";
import { PasswordInput } from "@/components/password-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";

// Étape 5 : page Sécurité du compte connecté. Elle sert à activer la double
// authentification (application d'authentification + codes de secours), à
// régénérer les codes de secours et à la désactiver quand elle n'est pas
// obligatoire. Un admin à qui elle est imposée est renvoyé ici tant qu'il ne
// l'a pas activée.

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.status === 429) {
    return "Trop d'essais. Patientez une minute avant de réessayer.";
  }
  return err instanceof ApiError ? err.message : fallback;
}

function onlyDigits(value: string): string {
  return value.replace(/\D/g, "").slice(0, 6);
}

function CodeInput({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Input
      id={id}
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={6}
      placeholder="123456"
      className="max-w-40 font-mono tracking-widest"
      value={value}
      onChange={(event) => onChange(onlyDigits(event.target.value))}
    />
  );
}

// Code QR dessiné dans le navigateur à partir du lien otpauth:// : la clé
// ne quitte jamais la page (aucun service externe).
function OtpauthQrCode({ uri }: { uri: string }) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(uri, { margin: 2, width: 208, errorCorrectionLevel: "M" })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {
        // Sans code QR, la clé et le lien restent affichés.
        if (!cancelled) setDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [uri]);

  if (!dataUrl) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- image générée localement (data URL), rien à optimiser
    <img
      src={dataUrl}
      width={208}
      height={208}
      alt="Code QR à scanner avec l'application d'authentification"
      className="rounded-md border border-border bg-white p-1"
    />
  );
}

function RecoveryCodesPanel({
  codes,
  onDone,
}: {
  codes: string[];
  onDone: () => void;
}) {
  const [saved, setSaved] = useState(false);
  const text = `AI Help Desk : codes de secours\nChaque code ne sert qu'une fois.\n\n${codes.join("\n")}\n`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Codes copiés.");
    } catch {
      toast.error("Copie impossible : sélectionnez les codes à la main.");
    }
  }

  function download() {
    const url = URL.createObjectURL(
      new Blob([text], { type: "text/plain;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "ai-help-desk-codes-de-secours.txt";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <Alert>
        <AlertDescription>
          Gardez ces codes dans un endroit sûr (gestionnaire de mots de passe,
          papier rangé). Ils vous permettent de vous connecter si vous perdez
          votre téléphone. Ils ne seront plus affichés.
        </AlertDescription>
      </Alert>
      <ul className="grid grid-cols-2 gap-2 rounded-md border border-border bg-muted/40 p-4 font-mono text-sm">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={copy}>
          Copier
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={download}>
          Télécharger (.txt)
        </Button>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="size-4"
          checked={saved}
          onChange={(event) => setSaved(event.target.checked)}
        />
        J&apos;ai mis ces codes à l&apos;abri.
      </label>
      <Button type="button" size="sm" disabled={!saved} onClick={onDone}>
        Terminé
      </Button>
    </div>
  );
}

export default function SecurityPage() {
  const router = useRouter();
  const user = useSessionUser();

  const [status, setStatus] = useState<MfaStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Activation
  const [setup, setSetup] = useState<{
    secret: string;
    otpauthUri: string;
  } | null>(null);
  const [setupCode, setSetupCode] = useState("");
  const [newCodes, setNewCodes] = useState<string[] | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  // Gestion une fois activée
  const [regenCode, setRegenCode] = useState("");
  const [disablePassword, setDisablePassword] = useState("");
  const [disableCode, setDisableCode] = useState("");

  const load = useCallback(
    (token: string) =>
      getMfaStatus(token)
        .then((data) => {
          setStatus(data);
          setLoadError(null);
        })
        .catch((err) => {
          if (err instanceof ApiError && err.status === 401) {
            clearSession();
            router.replace("/login");
            return;
          }
          setLoadError(
            "Impossible de charger la sécurité du compte pour le moment.",
          );
        }),
    [router],
  );

  useEffect(() => {
    const token = getToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    if (!user || user.isReadOnly) return;
    void load(token);
  }, [router, user, load]);

  function requireToken(): string | null {
    const token = getToken();
    if (!token) router.replace("/login");
    return token;
  }

  async function handleStart() {
    const token = requireToken();
    if (!token) return;
    setActionError(null);
    setIsBusy(true);
    try {
      setSetup(await startMfaSetup(token));
      setSetupCode("");
    } catch (err) {
      setActionError(
        errorMessage(
          err,
          "Impossible de démarrer l'activation pour le moment.",
        ),
      );
    } finally {
      setIsBusy(false);
    }
  }

  async function handleConfirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = requireToken();
    if (!token) return;
    setActionError(null);
    setIsBusy(true);
    try {
      const { recoveryCodes } = await confirmMfaSetup(token, setupCode);
      setSetup(null);
      setNewCodes(recoveryCodes);
      toast.success("Double authentification activée.");
    } catch (err) {
      setActionError(
        err instanceof ApiError && err.status === 401
          ? "Code incorrect. Vérifiez que l'heure de votre téléphone est automatique, puis réessayez."
          : errorMessage(err, "Impossible de vérifier le code pour le moment."),
      );
    } finally {
      setIsBusy(false);
    }
  }

  async function handleRegenerate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = requireToken();
    if (!token) return;
    setActionError(null);
    setIsBusy(true);
    try {
      const { recoveryCodes } = await regenerateMfaRecoveryCodes(
        token,
        regenCode,
      );
      setRegenCode("");
      setNewCodes(recoveryCodes);
    } catch (err) {
      setActionError(
        errorMessage(
          err,
          "Impossible de générer de nouveaux codes pour le moment.",
        ),
      );
    } finally {
      setIsBusy(false);
    }
  }

  async function handleDisable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = requireToken();
    if (!token) return;
    setActionError(null);
    setIsBusy(true);
    try {
      await disableMfa(token, disablePassword, disableCode);
      setDisablePassword("");
      setDisableCode("");
      toast.success("Double authentification désactivée.");
      await load(token);
    } catch (err) {
      setActionError(
        errorMessage(err, "Impossible de désactiver pour le moment."),
      );
    } finally {
      setIsBusy(false);
    }
  }

  async function handleCodesSaved() {
    const wasRequired = status?.required && !status.enabled;
    setNewCodes(null);
    const token = requireToken();
    if (!token) return;
    await load(token);
    if (wasRequired && user) router.push(homePathForRole(user.role));
  }

  if (user?.isReadOnly) {
    return (
      <div className="min-h-screen bg-background">
        <AppHeader title="Sécurité" />
        <main className="mx-auto max-w-lg px-6 py-16">
          <Alert>
            <AlertDescription>
              Les comptes de démonstration ne peuvent pas activer la double
              authentification.
            </AlertDescription>
          </Alert>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <AppHeader title="Sécurité" />

      <main className="mx-auto max-w-2xl px-6 py-8">
        {loadError ? (
          <Alert variant="destructive" className="mb-6">
            <AlertDescription>{loadError}</AlertDescription>
          </Alert>
        ) : null}

        {status?.required && !status.enabled && !newCodes ? (
          <Alert className="mb-6">
            <AlertDescription>
              La double authentification est obligatoire pour les
              administrateurs. Activez-la ci-dessous pour retrouver l&apos;accès
              au reste de l&apos;application.
            </AlertDescription>
          </Alert>
        ) : null}

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <CardTitle className="text-xl">Double authentification</CardTitle>
              {status ? (
                <Badge variant={status.enabled ? "secondary" : "outline"}>
                  {status.enabled ? "Activée" : "Désactivée"}
                </Badge>
              ) : null}
            </div>
            <CardDescription>
              En plus du mot de passe, un code à 6 chiffres donné par une
              application sur votre téléphone est demandé à chaque connexion. Un
              mot de passe volé ne suffit plus.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {actionError ? (
              <Alert variant="destructive">
                <AlertDescription>{actionError}</AlertDescription>
              </Alert>
            ) : null}

            {status === null ? (
              <p className="text-sm text-muted-foreground">Chargement...</p>
            ) : newCodes ? (
              <RecoveryCodesPanel codes={newCodes} onDone={handleCodesSaved} />
            ) : !status.enabled && !setup ? (
              <div className="space-y-4 text-sm">
                <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
                  <li>
                    Installez une application d&apos;authentification sur votre
                    téléphone (Microsoft Authenticator, Google Authenticator ou
                    une autre).
                  </li>
                  <li>
                    Ajoutez-y AI Help Desk en scannant le code QR affiché à
                    l&apos;étape suivante.
                  </li>
                  <li>Entrez le code à 6 chiffres pour confirmer.</li>
                </ol>
                <Button
                  type="button"
                  size="sm"
                  disabled={isBusy}
                  onClick={handleStart}
                >
                  {isBusy
                    ? "Préparation..."
                    : "Activer la double authentification"}
                </Button>
              </div>
            ) : !status.enabled && setup ? (
              <form className="space-y-4" onSubmit={handleConfirm} noValidate>
                <div className="space-y-2 text-sm">
                  <p>
                    Dans l&apos;application, choisissez{" "}
                    <strong>Ajouter un compte</strong>, puis scannez ce code QR
                    :
                  </p>
                  <OtpauthQrCode uri={setup.otpauthUri} />
                  <p>
                    Pas de caméra ? Choisissez plutôt{" "}
                    <strong>Saisir une clé</strong> et entrez celle-ci :
                  </p>
                  <p
                    className="select-all rounded-md border border-border bg-muted/40 px-3 py-2 font-mono text-base tracking-wider"
                    aria-label="Clé à saisir dans l'application"
                  >
                    {setup.secret}
                  </p>
                  <p className="text-muted-foreground">
                    Sur le téléphone lui-même, ce lien ouvre directement
                    l&apos;application :{" "}
                    <a
                      className="underline underline-offset-4"
                      href={setup.otpauthUri}
                    >
                      ajouter AI Help Desk à mon application
                    </a>
                    .
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="setup-code">
                    Code affiché par l&apos;application
                  </Label>
                  <CodeInput
                    id="setup-code"
                    value={setupCode}
                    onChange={setSetupCode}
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="submit"
                    size="sm"
                    disabled={isBusy || setupCode.length !== 6}
                  >
                    {isBusy ? "Vérification..." : "Confirmer"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isBusy}
                    onClick={() => setSetup(null)}
                  >
                    Annuler
                  </Button>
                </div>
              </form>
            ) : (
              <div className="space-y-8">
                <p className="text-sm text-muted-foreground">
                  Activée
                  {status.enabledAt
                    ? ` depuis le ${new Date(status.enabledAt).toLocaleDateString("fr-CA")}`
                    : ""}
                  . Codes de secours restants :{" "}
                  <strong>{status.recoveryCodesLeft}</strong> sur 10.
                </p>

                <form
                  className="space-y-3"
                  onSubmit={handleRegenerate}
                  noValidate
                >
                  <h3 className="text-sm font-semibold">
                    Nouveaux codes de secours
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    Les anciens codes cessent de fonctionner. Entrez le code
                    actuel de votre application pour confirmer.
                  </p>
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="space-y-2">
                      <Label htmlFor="regen-code">Code à 6 chiffres</Label>
                      <CodeInput
                        id="regen-code"
                        value={regenCode}
                        onChange={setRegenCode}
                      />
                    </div>
                    <Button
                      type="submit"
                      variant="outline"
                      size="sm"
                      disabled={isBusy || regenCode.length !== 6}
                    >
                      Générer de nouveaux codes
                    </Button>
                  </div>
                </form>

                {status.required ? (
                  <p className="text-sm text-muted-foreground">
                    La double authentification est obligatoire pour les
                    administrateurs : elle ne peut pas être désactivée. En cas
                    de téléphone perdu, un autre administrateur peut la
                    réinitialiser depuis la page Utilisateurs.
                  </p>
                ) : (
                  <form
                    className="space-y-3"
                    onSubmit={handleDisable}
                    noValidate
                  >
                    <h3 className="text-sm font-semibold">Désactiver</h3>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="disable-password">Mot de passe</Label>
                        <PasswordInput
                          id="disable-password"
                          autoComplete="current-password"
                          value={disablePassword}
                          onChange={(event) =>
                            setDisablePassword(event.target.value)
                          }
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="disable-code">Code à 6 chiffres</Label>
                        <CodeInput
                          id="disable-code"
                          value={disableCode}
                          onChange={setDisableCode}
                        />
                      </div>
                    </div>
                    <Button
                      type="submit"
                      variant="destructive"
                      size="sm"
                      disabled={
                        isBusy || !disablePassword || disableCode.length !== 6
                      }
                    >
                      Désactiver la double authentification
                    </Button>
                  </form>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
