import type { Ticket } from "./api";
import { getSlaBadgeStatus } from "./sla-display";
import { applyTicketView } from "./ticket-views";

// Calculs des espaces personnels (employé, technicien). Ils partent
// uniquement de la liste que le serveur renvoie déjà à la personne
// connectée (un employé ne reçoit que ses demandes, un technicien que les
// tickets qui lui sont assignés) : aucune donnée supplémentaire n'est
// exposée, et chacun ne voit que ses propres chiffres.

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(time: number): number {
  const date = new Date(time);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function dayKey(time: number): string {
  const date = new Date(time);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function isOpen(ticket: Pick<Ticket, "status">): boolean {
  return ticket.status !== "RESOLVED";
}

function resolvedSince(ticket: Ticket, since: number): boolean {
  return (
    ticket.status === "RESOLVED" &&
    ticket.resolvedAt !== null &&
    new Date(ticket.resolvedAt).getTime() >= since
  );
}

export interface DailyCount {
  // Date locale AAAA-MM-JJ.
  date: string;
  count: number;
}

// Tickets résolus par jour sur les `days` derniers jours, aujourd'hui
// compris, jours sans résolution inclus (à zéro) pour un graphique continu.
export function resolvedPerDay(tickets: Ticket[], days: number, now = Date.now()): DailyCount[] {
  const today = startOfDay(now);
  const series: DailyCount[] = [];
  const index = new Map<string, DailyCount>();
  for (let i = days - 1; i >= 0; i -= 1) {
    // Date construite par jour calendaire (et non par tranche de 24 h)
    // pour rester juste aux changements d'heure.
    const date = new Date(today);
    date.setDate(date.getDate() - i);
    const entry = { date: dayKey(date.getTime()), count: 0 };
    series.push(entry);
    index.set(entry.date, entry);
  }
  for (const ticket of tickets) {
    if (ticket.status !== "RESOLVED" || !ticket.resolvedAt) continue;
    const entry = index.get(dayKey(new Date(ticket.resolvedAt).getTime()));
    if (entry) entry.count += 1;
  }
  return series;
}

export interface PriorityCount {
  name: string;
  level: number;
  count: number;
}

// Tickets ouverts par priorité, du plus urgent (niveau le plus élevé) au
// moins urgent.
export function openByPriority(tickets: Ticket[]): PriorityCount[] {
  const counts = new Map<string, PriorityCount>();
  for (const ticket of tickets) {
    if (!isOpen(ticket)) continue;
    const key = ticket.priority.id;
    const entry = counts.get(key) ?? { name: ticket.priority.name, level: ticket.priority.level, count: 0 };
    entry.count += 1;
    counts.set(key, entry);
  }
  return [...counts.values()].sort((a, b) => b.level - a.level);
}

export interface TechnicianSummary {
  open: number;
  slaAtRisk: number;
  resolvedThisWeek: number;
  // Moyenne des évaluations reçues sur 30 jours, null sans évaluation.
  averageRating: number | null;
  ratingCount: number;
  // Les prochains tickets à traiter, échéance la plus proche d'abord.
  nextUp: Ticket[];
  resolvedSeries: DailyCount[];
  byPriority: PriorityCount[];
}

export function summarizeTechnician(tickets: Ticket[], now = Date.now()): TechnicianSummary {
  const weekStart = now - 7 * DAY_MS;
  const monthStart = now - 30 * DAY_MS;
  const rated = tickets.filter(
    (ticket) => ticket.rating !== null && ticket.ratedAt !== null && new Date(ticket.ratedAt).getTime() >= monthStart,
  );
  const ratingSum = rated.reduce((sum, ticket) => sum + (ticket.rating ?? 0), 0);
  return {
    open: tickets.filter(isOpen).length,
    slaAtRisk: tickets.filter((ticket) => getSlaBadgeStatus(ticket) !== null).length,
    resolvedThisWeek: tickets.filter((ticket) => resolvedSince(ticket, weekStart)).length,
    averageRating: rated.length > 0 ? ratingSum / rated.length : null,
    ratingCount: rated.length,
    nextUp: applyTicketView(tickets, { view: "OPEN", search: "", sort: "SLA" }).slice(0, 5),
    resolvedSeries: resolvedPerDay(tickets, 14, now),
    byPriority: openByPriority(tickets),
  };
}

// Étapes d'une demande, telles que l'employé les comprend.
export type RequestStage = 0 | 1 | 2;
export const REQUEST_STAGES = ["Reçue", "En traitement", "Résolue"] as const;

export function requestStage(ticket: Pick<Ticket, "status">): RequestStage {
  if (ticket.status === "RESOLVED") return 2;
  if (ticket.status === "NEW") return 0;
  return 1;
}

export interface MonthlyCount {
  // Mois local AAAA-MM.
  month: string;
  created: number;
  resolved: number;
}

// Demandes créées et résolues par mois sur les `months` derniers mois.
export function requestsPerMonth(tickets: Ticket[], months: number, now = Date.now()): MonthlyCount[] {
  const series: MonthlyCount[] = [];
  const index = new Map<string, MonthlyCount>();
  const current = new Date(now);
  for (let i = months - 1; i >= 0; i -= 1) {
    const date = new Date(current.getFullYear(), current.getMonth() - i, 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    const entry = { month: key, created: 0, resolved: 0 };
    series.push(entry);
    index.set(key, entry);
  }
  const monthOf = (iso: string) => {
    const date = new Date(iso);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  };
  for (const ticket of tickets) {
    const created = index.get(monthOf(ticket.createdAt));
    if (created) created.created += 1;
    if (ticket.status === "RESOLVED" && ticket.resolvedAt) {
      const resolved = index.get(monthOf(ticket.resolvedAt));
      if (resolved) resolved.resolved += 1;
    }
  }
  return series;
}

export interface EmployeeSummary {
  open: Ticket[];
  resolvedLast30Days: number;
  // Demandes résolues que l'employé n'a pas encore évaluées.
  toRate: Ticket[];
  monthly: MonthlyCount[];
}

export function summarizeEmployee(tickets: Ticket[], now = Date.now()): EmployeeSummary {
  const monthStart = now - 30 * DAY_MS;
  return {
    open: tickets
      .filter(isOpen)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    resolvedLast30Days: tickets.filter((ticket) => resolvedSince(ticket, monthStart)).length,
    toRate: tickets
      .filter((ticket) => ticket.status === "RESOLVED" && ticket.rating === null)
      .sort((a, b) => new Date(b.resolvedAt ?? b.createdAt).getTime() - new Date(a.resolvedAt ?? a.createdAt).getTime()),
    monthly: requestsPerMonth(tickets, 6, now),
  };
}

export interface ManagerSummary {
  unassigned: number;
  slaAtRisk: number;
  escalated: number;
}

// Raccourcis du tableau de bord superviseur : ce qui demande une action
// maintenant, à partir des tickets ouverts.
export function summarizeOpenForManager(openTickets: Ticket[]): ManagerSummary {
  const open = openTickets.filter(isOpen);
  return {
    unassigned: open.filter((ticket) => ticket.technician === null).length,
    slaAtRisk: open.filter((ticket) => getSlaBadgeStatus(ticket) !== null).length,
    escalated: open.filter((ticket) => ticket.status === "ESCALATED").length,
  };
}
