"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format, parseISO } from "date-fns";
import { fr } from "date-fns/locale";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  AlarmClock,
  BarChart3,
  CheckCircle2,
  Inbox,
  ListTodo,
  MessageSquareText,
  Star,
  type LucideIcon,
} from "lucide-react";
import { ApiError, getTickets, type Ticket } from "@/lib/api";
import { clearSession, getToken } from "@/lib/session";
import { useSessionUser } from "@/lib/use-session-user";
import { useRealtimeEvent } from "@/lib/use-realtime-event";
import { priorityDotClass } from "@/lib/ticket-display";
import {
  REQUEST_STAGES,
  requestStage,
  summarizeEmployee,
  summarizeTechnician,
  type EmployeeSummary,
  type TechnicianSummary,
} from "@/lib/my-space";
import { AppHeader } from "@/components/app-header";
import { EmptyState } from "@/components/empty-state";
import { SlaBadge } from "@/components/sla-badge";
import { KpiCard, KpiCardSkeleton, formatDecimal, formatInteger } from "@/components/dashboard/kpi-card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

// Espace personnel de l'employé et du technicien : ce qui le concerne, sans
// chercher. Le superviseur et l'admin ont déjà le tableau de bord.
const SPACE_ROLES = new Set(["EMPLOYEE", "TECHNICIAN"]);

const TOOLTIP_STYLE = {
  contentStyle: {
    background: "var(--color-popover)",
    border: "1px solid var(--color-border)",
    borderRadius: "var(--radius-md)",
    color: "var(--color-popover-foreground)",
    fontSize: 12,
  },
  labelStyle: { color: "var(--color-popover-foreground)" },
  itemStyle: { color: "var(--color-popover-foreground)" },
} as const;

const AXIS_TICK = { fill: "var(--color-muted-foreground)", fontSize: 12 };

function firstName(displayName: string | undefined): string {
  return displayName?.trim().split(/\s+/)[0] ?? "";
}

function SectionCard({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="min-w-0">
          <CardTitle className="text-lg font-semibold">
            <h2>{title}</h2>
          </CardTitle>
          {description ? <CardDescription>{description}</CardDescription> : null}
        </div>
        {action}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function SeeAll({ href, label }: { href: string; label: string }) {
  return (
    <Button variant="outline" size="sm" className="shrink-0" nativeButton={false} render={<Link href={href} />}>
      {label}
    </Button>
  );
}

interface Kpi {
  key: string;
  icon: LucideIcon;
  label: string;
  value: string | null;
  emptyMessage: string;
  hint?: string;
  href?: string;
}

function KpiRow({ kpis }: { kpis: Kpi[] }) {
  return (
    <ul className={cn("grid grid-cols-2 gap-3 md:gap-4", kpis.length === 4 ? "@3xl:grid-cols-4" : "@3xl:grid-cols-3")}>
      {kpis.map((kpi) => {
        const card = (
          <KpiCard
            icon={kpi.icon}
            label={kpi.label}
            value={kpi.value}
            emptyMessage={kpi.emptyMessage}
            hint={kpi.hint}
          />
        );
        return (
          <li key={kpi.key} className="min-w-0">
            {kpi.href ? (
              <Link
                href={kpi.href}
                className="block h-full rounded-xl transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                {card}
              </Link>
            ) : (
              card
            )}
          </li>
        );
      })}
    </ul>
  );
}

function TicketLine({ ticket, children }: { ticket: Ticket; children?: ReactNode }) {
  return (
    <li>
      <Link
        href={`/tickets/${ticket.id}`}
        className="flex flex-col gap-2 rounded-lg border px-3 py-3 transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-foreground">{ticket.title}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="font-mono">{ticket.reference}</span>
            <span aria-hidden="true">·</span>
            <span className={cn("size-2 rounded-full", priorityDotClass(ticket.priority.level))} aria-hidden="true" />
            <span>{ticket.priority.name}</span>
          </p>
        </div>
        {children ? <div className="flex shrink-0 items-center gap-2">{children}</div> : null}
      </Link>
    </li>
  );
}

// Suivi en trois étapes, lisible sans connaître les statuts internes.
function StageTracker({ ticket }: { ticket: Ticket }) {
  const stage = requestStage(ticket);
  return (
    <ol className="flex items-center gap-1" aria-label={`Étape : ${REQUEST_STAGES[stage]}`}>
      {REQUEST_STAGES.map((label, index) => (
        <li key={label} className="flex items-center gap-1">
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-xs whitespace-nowrap",
              index === stage
                ? "bg-primary font-medium text-primary-foreground"
                : index < stage
                  ? "bg-signal-moss/15 text-signal-moss-fg"
                  : "bg-muted text-muted-foreground",
            )}
            aria-current={index === stage ? "step" : undefined}
          >
            {label}
          </span>
          {index < REQUEST_STAGES.length - 1 ? (
            <span className="h-px w-2 bg-border" aria-hidden="true" />
          ) : null}
        </li>
      ))}
    </ol>
  );
}

function EmployeeSpace({ summary, canCreate }: { summary: EmployeeSummary; canCreate: boolean }) {
  const monthly = summary.monthly.map((entry) => ({
    ...entry,
    label: format(parseISO(`${entry.month}-01`), "MMM", { locale: fr }),
  }));
  const hasHistory = monthly.some((entry) => entry.created > 0 || entry.resolved > 0);

  const kpis: Kpi[] = [
    {
      key: "open",
      icon: Inbox,
      label: "En cours",
      value: formatInteger(summary.open.length),
      emptyMessage: "",
      hint: "Demandes pas encore résolues",
      href: "/tickets?vue=OPEN",
    },
    {
      key: "resolved",
      icon: CheckCircle2,
      label: "Résolues (30 j)",
      value: formatInteger(summary.resolvedLast30Days),
      emptyMessage: "",
      hint: "Sur les 30 derniers jours",
      href: "/tickets?vue=RESOLVED",
    },
    {
      key: "rate",
      icon: Star,
      label: "À évaluer",
      value: formatInteger(summary.toRate.length),
      emptyMessage: "",
      hint: "Votre avis aide l'équipe",
    },
  ];

  return (
    <>
      <KpiRow kpis={kpis} />

      <SectionCard
        title="Où en sont mes demandes"
        description="Chaque demande passe par trois étapes"
        action={summary.open.length > 0 ? <SeeAll href="/tickets?vue=OPEN" label="Tout voir" /> : undefined}
      >
        {summary.open.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            message="Aucune demande en cours"
            description="Tout est réglé de votre côté."
            action={
              canCreate ? (
                <Button size="sm" nativeButton={false} render={<Link href="/tickets/new" />}>
                  Signaler un problème
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul className="flex flex-col gap-2">
            {summary.open.slice(0, 5).map((ticket) => (
              <TicketLine key={ticket.id} ticket={ticket}>
                <span className="hidden text-xs text-muted-foreground md:inline">
                  {ticket.technician ? `Avec ${ticket.technician.displayName}` : "En attente d'un technicien"}
                </span>
                <StageTracker ticket={ticket} />
              </TicketLine>
            ))}
          </ul>
        )}
      </SectionCard>

      <div className="grid grid-cols-1 gap-4 @4xl:grid-cols-2">
        <SectionCard title="À évaluer" description="Demandes résolues, en attente de votre avis">
          {summary.toRate.length === 0 ? (
            <EmptyState icon={Star} message="Rien à évaluer pour le moment" />
          ) : (
            <ul className="flex flex-col gap-2">
              {summary.toRate.slice(0, 4).map((ticket) => (
                <TicketLine key={ticket.id} ticket={ticket}>
                  <span className="text-xs font-medium text-primary">{canCreate ? "Donner mon avis" : "Voir"}</span>
                </TicketLine>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="Mes demandes, 6 derniers mois" description="Créées et résolues chaque mois">
          {!hasHistory ? (
            <EmptyState icon={BarChart3} message="Pas encore d'historique" />
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={monthly} accessibilityLayer>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                <XAxis dataKey="label" tick={AXIS_TICK} axisLine={{ stroke: "var(--color-border)" }} tickLine={false} />
                <YAxis allowDecimals={false} tick={AXIS_TICK} axisLine={false} tickLine={false} width={28} />
                <Tooltip cursor={{ fill: "var(--color-muted)" }} {...TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="created" name="Créées" fill="var(--color-electric)" radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar dataKey="resolved" name="Résolues" fill="var(--color-signal-moss)" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </SectionCard>
      </div>
    </>
  );
}

function TechnicianSpace({ summary }: { summary: TechnicianSummary }) {
  const series = summary.resolvedSeries.map((entry) => ({
    ...entry,
    label: format(parseISO(entry.date), "d MMM", { locale: fr }),
  }));
  const resolvedTotal = series.reduce((sum, entry) => sum + entry.count, 0);

  const kpis: Kpi[] = [
    {
      key: "open",
      icon: ListTodo,
      label: "À traiter",
      value: formatInteger(summary.open),
      emptyMessage: "",
      hint: "Tickets ouverts qui vous sont assignés",
      href: "/tickets?vue=OPEN&tri=SLA",
    },
    {
      key: "sla",
      icon: AlarmClock,
      label: "Délai en danger",
      value: formatInteger(summary.slaAtRisk),
      emptyMessage: "",
      hint: summary.slaAtRisk > 0 ? "À regarder en premier" : "Aucun délai menacé",
      href: "/tickets?vue=SLA",
    },
    {
      key: "week",
      icon: CheckCircle2,
      label: "Résolus (7 j)",
      value: formatInteger(summary.resolvedThisWeek),
      emptyMessage: "",
      hint: "Sur les 7 derniers jours",
    },
    {
      key: "rating",
      icon: Star,
      label: "Satisfaction",
      value: summary.averageRating === null ? null : `${formatDecimal(summary.averageRating)} / 5`,
      emptyMessage: "Pas encore d'évaluation sur 30 jours",
      hint: `${formatInteger(summary.ratingCount)} évaluation${summary.ratingCount > 1 ? "s" : ""} sur 30 jours`,
    },
  ];

  const maxPriority = Math.max(1, ...summary.byPriority.map((entry) => entry.count));

  return (
    <>
      <KpiRow kpis={kpis} />

      <SectionCard
        title="À faire en premier"
        description="Vos tickets ouverts, échéance la plus proche d'abord"
        action={summary.open > 0 ? <SeeAll href="/tickets?vue=OPEN&tri=SLA" label="Tout voir" /> : undefined}
      >
        {summary.nextUp.length === 0 ? (
          <EmptyState icon={CheckCircle2} message="Aucun ticket ouvert" description="Votre file est vide." />
        ) : (
          <ul className="flex flex-col gap-2">
            {summary.nextUp.map((ticket) => (
              <TicketLine key={ticket.id} ticket={ticket}>
                <span className="hidden text-xs text-muted-foreground md:inline">{ticket.employee.displayName}</span>
                <SlaBadge slaDueAt={ticket.slaDueAt} createdAt={ticket.createdAt} status={ticket.status} />
              </TicketLine>
            ))}
          </ul>
        )}
      </SectionCard>

      <div className="grid grid-cols-1 gap-4 @4xl:grid-cols-2">
        <SectionCard
          title="Mes résolutions, 14 derniers jours"
          description={`${formatInteger(resolvedTotal)} ticket${resolvedTotal > 1 ? "s" : ""} résolu${resolvedTotal > 1 ? "s" : ""}`}
        >
          {resolvedTotal === 0 ? (
            <EmptyState icon={BarChart3} message="Aucune résolution sur 14 jours" />
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={series} accessibilityLayer>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={AXIS_TICK}
                  axisLine={{ stroke: "var(--color-border)" }}
                  tickLine={false}
                  interval="preserveStartEnd"
                  minTickGap={16}
                />
                <YAxis allowDecimals={false} tick={AXIS_TICK} axisLine={false} tickLine={false} width={28} />
                <Tooltip cursor={{ fill: "var(--color-muted)" }} {...TOOLTIP_STYLE} />
                <Bar dataKey="count" name="Résolus" fill="var(--color-signal-moss)" radius={[4, 4, 0, 0]} maxBarSize={24} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </SectionCard>

        <SectionCard title="Ma file par priorité" description="Tickets ouverts qui vous sont assignés">
          {summary.byPriority.length === 0 ? (
            <EmptyState icon={ListTodo} message="Aucun ticket ouvert" />
          ) : (
            <ul className="flex flex-col gap-3">
              {summary.byPriority.map((entry) => (
                <li key={entry.name} className="flex items-center gap-3">
                  <span className="flex w-24 shrink-0 items-center gap-1.5 text-sm">
                    <span className={cn("size-2 rounded-full", priorityDotClass(entry.level))} aria-hidden="true" />
                    {entry.name}
                  </span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                    <span
                      className={cn("block h-full rounded-full", priorityDotClass(entry.level))}
                      style={{ width: `${(entry.count / maxPriority) * 100}%` }}
                    />
                  </span>
                  <span className="w-8 text-right font-mono text-sm tabular-nums">{formatInteger(entry.count)}</span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>
    </>
  );
}

export default function MySpacePage() {
  const router = useRouter();
  const user = useSessionUser();
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const role = user?.role;
  const isEmployee = role === "EMPLOYEE";
  const allowed = role !== undefined && SPACE_ROLES.has(role);

  // Le superviseur et l'admin ont leur propre tableau de bord.
  useEffect(() => {
    if (role && !SPACE_ROLES.has(role)) router.replace("/dashboard");
  }, [role, router]);

  const fetchTickets = useCallback(() => {
    const token = getToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    getTickets(token)
      .then((data) => {
        setTickets(data);
        setError(null);
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          clearSession();
          router.replace("/login");
          return;
        }
        setError("Impossible de charger vos tickets pour le moment.");
      });
  }, [router]);

  useEffect(() => {
    if (allowed) fetchTickets();
  }, [allowed, fetchTickets]);

  useRealtimeEvent("ticket.created", () => allowed && fetchTickets());
  useRealtimeEvent("ticket.statusChanged", () => allowed && fetchTickets());
  useRealtimeEvent("ticket.assigned", () => allowed && fetchTickets());

  const employeeSummary = useMemo(
    () => (tickets && isEmployee ? summarizeEmployee(tickets) : null),
    [tickets, isEmployee],
  );
  const technicianSummary = useMemo(
    () => (tickets && role === "TECHNICIAN" ? summarizeTechnician(tickets) : null),
    [tickets, role],
  );

  const title = isEmployee ? "Mon espace" : "Ma journée";
  const canCreate = isEmployee && user?.isReadOnly !== true;
  const name = firstName(user?.displayName);

  return (
    <div className="min-h-screen bg-background">
      <AppHeader title={title} />
      <main className="@container mx-auto w-full max-w-6xl px-4 py-6 md:px-6 md:py-8">
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-2xl font-semibold tracking-tight text-foreground">
                {name ? `Bonjour ${name}` : "Bonjour"}
              </p>
              <p className="text-sm text-muted-foreground">
                {isEmployee
                  ? "Suivez vos demandes et signalez un problème en un clic."
                  : "Vos tickets du jour, le plus urgent en premier."}
              </p>
            </div>
            {canCreate ? (
              <Button nativeButton={false} render={<Link href="/tickets/new" />}>
                <MessageSquareText aria-hidden="true" />
                Signaler un problème
              </Button>
            ) : null}
          </div>

          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : !allowed || tickets === null ? (
            <div className="flex flex-col gap-6" aria-busy="true" aria-label="Chargement de votre espace">
              <div className="grid grid-cols-2 gap-3 @3xl:grid-cols-4 md:gap-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <KpiCardSkeleton key={i} />
                ))}
              </div>
              <Skeleton className="h-56 rounded-xl" />
            </div>
          ) : employeeSummary ? (
            <EmployeeSpace summary={employeeSummary} canCreate={canCreate} />
          ) : technicianSummary ? (
            <TechnicianSpace summary={technicianSummary} />
          ) : null}
        </div>
      </main>
    </div>
  );
}
