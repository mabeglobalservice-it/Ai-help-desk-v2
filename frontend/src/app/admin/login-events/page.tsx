"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LogIn, ShieldAlert } from "lucide-react";
import {
  ApiError,
  getLoginEvents,
  type LoginEventEntry,
  type LoginEventReason,
  type LoginEventsSummary,
} from "@/lib/api";
import { clearSession, getToken } from "@/lib/session";
import { useSessionUser } from "@/lib/use-session-user";
import { AppHeader } from "@/components/app-header";
import { EmptyState } from "@/components/empty-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

const ALL_RESULTS = "ALL";
const RESULT_LABELS: Record<string, string> = {
  [ALL_RESULTS]: "Toutes",
  success: "Réussies",
  failure: "Échecs",
};

// Raison visible de l'admin seulement : la personne qui se connecte reçoit
// toujours « Identifiants invalides ».
const REASON_LABELS: Record<LoginEventReason, string> = {
  SUCCESS: "Connexion réussie",
  UNKNOWN_EMAIL: "Compte inconnu",
  WRONG_PASSWORD: "Mot de passe incorrect",
  ACCOUNT_DISABLED: "Compte désactivé",
  NO_PASSWORD: "Aucun mot de passe défini",
  DEMO_LOGIN_BLOCKED: "Compte de démonstration bloqué",
  WRONG_MFA_CODE: "Code de double authentification incorrect",
  MFA_TOO_MANY_ATTEMPTS: "Trop de codes incorrects",
  SUCCESS_RECOVERY_CODE: "Connexion avec un code de secours",
};

const dateTimeFormatter = new Intl.DateTimeFormat("fr-CA", {
  dateStyle: "medium",
  timeStyle: "short",
});

// Résumé lisible du navigateur (ex. « Chrome · Windows »), le texte complet
// restant disponible au survol.
function describeUserAgent(userAgent: string | null): string {
  if (!userAgent) return "—";
  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /OPR\//.test(userAgent)
      ? "Opera"
      : /Firefox\//.test(userAgent)
        ? "Firefox"
        : /Chrome\//.test(userAgent)
          ? "Chrome"
          : /Safari\//.test(userAgent)
            ? "Safari"
            : null;
  const system = /Windows/.test(userAgent)
    ? "Windows"
    : /Android/.test(userAgent)
      ? "Android"
      : /iPhone|iPad/.test(userAgent)
        ? "iOS"
        : /Mac OS X/.test(userAgent)
          ? "macOS"
          : /Linux/.test(userAgent)
            ? "Linux"
            : null;
  const parts = [browser, system].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "Autre";
}

export default function AdminLoginEventsPage() {
  const router = useRouter();
  const user = useSessionUser();

  const [entries, setEntries] = useState<LoginEventEntry[] | null>(null);
  const [summary, setSummary] = useState<LoginEventsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState(ALL_RESULTS);
  const [emailInput, setEmailInput] = useState("");
  const [email, setEmail] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const isAllowed = user?.role === "ADMIN" && !user.isReadOnly;
  const hasActiveFilter = result !== ALL_RESULTS || email || fromDate || toDate;

  // Attend une courte pause de frappe avant de relancer la recherche.
  useEffect(() => {
    const timer = setTimeout(() => setEmail(emailInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [emailInput]);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    if (!user || !isAllowed) return;

    getLoginEvents(token, {
      result: result === ALL_RESULTS ? undefined : (result as "success" | "failure"),
      email: email || undefined,
      from: fromDate || undefined,
      to: toDate || undefined,
    })
      .then((data) => {
        setEntries(data.entries);
        setSummary(data.summary);
        setError(null);
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          clearSession();
          router.replace("/login");
          return;
        }
        setError("Impossible de charger le journal des connexions pour le moment.");
      });
  }, [router, user, isAllowed, result, email, fromDate, toDate]);

  function resetFilters() {
    setResult(ALL_RESULTS);
    setEmailInput("");
    setEmail("");
    setFromDate("");
    setToDate("");
  }

  function showFailuresFor(value: string) {
    setResult("failure");
    setEmailInput(value);
  }

  if (user && !isAllowed) {
    return (
      <div className="min-h-screen bg-background">
        <AppHeader title="Journal des connexions" />
        <main className="mx-auto max-w-lg px-6 py-16">
          <Alert>
            <AlertDescription>Cette page est réservée aux administrateurs.</AlertDescription>
          </Alert>
        </main>
      </div>
    );
  }

  const suspicious = summary
    ? [
        ...summary.suspiciousEmails.map((row) => ({
          key: `email-${row.email}`,
          label: row.email,
          kind: "Compte",
          failures: row.failures,
          filterValue: row.email,
        })),
        ...summary.suspiciousIps.map((row) => ({
          key: `ip-${row.ipAddress}`,
          label: row.ipAddress ?? "—",
          kind: "Adresse IP",
          failures: row.failures,
          filterValue: null,
        })),
      ]
    : [];

  return (
    <div className="min-h-screen bg-background">
      <AppHeader title="Journal des connexions" />

      <main className="mx-auto max-w-5xl space-y-6 px-6 py-8">
        {summary ? (
          <section aria-label="Résumé des 24 dernières heures" className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardHeader>
                <CardDescription>Connexions réussies (24 h)</CardDescription>
                <CardTitle className="text-3xl tabular-nums">{summary.successes}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader>
                <CardDescription>Échecs (24 h)</CardDescription>
                <CardTitle className="text-3xl tabular-nums">{summary.failures}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader>
                <CardDescription>À surveiller</CardDescription>
                <CardTitle className="text-3xl tabular-nums">{suspicious.length}</CardTitle>
              </CardHeader>
            </Card>
          </section>
        ) : null}

        {suspicious.length > 0 && summary ? (
          <Alert variant="destructive">
            <ShieldAlert aria-hidden="true" />
            <AlertDescription>
              <p className="font-medium">
                {summary.threshold} échecs ou plus en 24 heures, ce qui peut signaler des essais
                de mots de passe :
              </p>
              <ul className="mt-2 space-y-1">
                {suspicious.map((row) => (
                  <li key={row.key} className="flex flex-wrap items-center gap-2">
                    <span>
                      {row.kind} <span className="font-mono">{row.label}</span> : {row.failures} échecs
                    </span>
                    {row.filterValue ? (
                      <Button
                        variant="link"
                        size="sm"
                        className="h-auto p-0"
                        onClick={() => showFailuresFor(row.filterValue)}
                      >
                        Voir ces échecs
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle className="text-xl">Journal des connexions</CardTitle>
            <CardDescription>
              Chaque tentative de connexion, réussie ou non, avec sa raison, son adresse IP et son
              navigateur. Les entrées sont conservées 90 jours.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="mb-6 flex flex-wrap items-end gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="login-result">Résultat</Label>
                <Select value={result} onValueChange={(value) => setResult(value ?? ALL_RESULTS)}>
                  <SelectTrigger id="login-result" className="w-36">
                    <SelectValue placeholder="Toutes">
                      {(value: string | null) => RESULT_LABELS[value ?? ALL_RESULTS] ?? "Toutes"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(RESULT_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="login-email">Email</Label>
                <Input
                  id="login-email"
                  type="search"
                  value={emailInput}
                  onChange={(event) => setEmailInput(event.target.value)}
                  placeholder="nom@domaine"
                  className="w-56"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="login-from-date">Du</Label>
                <Input
                  id="login-from-date"
                  type="date"
                  value={fromDate}
                  max={toDate || undefined}
                  onChange={(event) => setFromDate(event.target.value)}
                  className="w-40"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="login-to-date">Au</Label>
                <Input
                  id="login-to-date"
                  type="date"
                  value={toDate}
                  min={fromDate || undefined}
                  onChange={(event) => setToDate(event.target.value)}
                  className="w-40"
                />
              </div>
              {hasActiveFilter ? (
                <Button variant="ghost" size="sm" onClick={resetFilters}>
                  Réinitialiser
                </Button>
              ) : null}
            </div>

            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : entries === null ? (
              <p className="text-sm text-muted-foreground">Chargement du journal...</p>
            ) : entries.length === 0 ? (
              <EmptyState icon={LogIn} message="Aucune connexion pour ces filtres." />
            ) : (
              <div className="overflow-x-auto rounded-md border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Compte</TableHead>
                      <TableHead>Résultat</TableHead>
                      <TableHead>Adresse IP</TableHead>
                      <TableHead>Navigateur</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {entries.map((entry) => (
                      <TableRow key={entry.id}>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {dateTimeFormatter.format(new Date(entry.createdAt))}
                        </TableCell>
                        <TableCell>
                          {entry.user ? (
                            <div className="flex flex-col">
                              <span>{entry.user.displayName}</span>
                              <span className="text-xs text-muted-foreground">{entry.email}</span>
                            </div>
                          ) : (
                            <span className="font-mono text-xs text-muted-foreground">{entry.email}</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col gap-1">
                            <Badge variant={entry.success ? "secondary" : "destructive"}>
                              {entry.success ? "Réussie" : "Échec"}
                            </Badge>
                            {entry.success ? null : (
                              <span className="text-xs text-muted-foreground">
                                {REASON_LABELS[entry.reason] ?? entry.reason}
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {entry.ipAddress ?? "—"}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground" title={entry.userAgent ?? undefined}>
                          {describeUserAgent(entry.userAgent)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
