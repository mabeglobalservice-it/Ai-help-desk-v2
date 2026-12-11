import type { Ticket } from "./api";
import { getSlaBadgeStatus } from "./sla-display";

// Vues rapides de la liste des tickets, adaptées au rôle : chacun voit en
// un clic ce qui le concerne, sans combiner les filtres à la main.
export type TicketView = "ALL" | "OPEN" | "RESOLVED" | "SLA" | "UNASSIGNED";
export type TicketSort = "RECENT" | "SLA";

export interface ViewOption {
  value: TicketView;
  label: string;
}

export function viewsForRole(role: string | undefined): ViewOption[] {
  if (role === "EMPLOYEE") {
    return [
      { value: "ALL", label: "Toutes" },
      { value: "OPEN", label: "En cours" },
      { value: "RESOLVED", label: "Résolues" },
    ];
  }
  const views: ViewOption[] = [
    { value: "ALL", label: "Tous" },
    { value: "OPEN", label: "À traiter" },
    { value: "SLA", label: "Délai en danger" },
  ];
  if (role === "SUPERVISOR" || role === "ADMIN") {
    views.push({ value: "UNASSIGNED", label: "Non assignés" });
  }
  return views;
}

function matchesView(ticket: Ticket, view: TicketView): boolean {
  switch (view) {
    case "OPEN":
      return ticket.status !== "RESOLVED";
    case "RESOLVED":
      return ticket.status === "RESOLVED";
    case "SLA":
      return getSlaBadgeStatus(ticket) !== null;
    case "UNASSIGNED":
      return ticket.technician === null && ticket.status !== "RESOLVED";
    default:
      return true;
  }
}

// Recherche sans tenir compte des majuscules ni des accents.
export function normalizeSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

function matchesSearch(ticket: Ticket, query: string): boolean {
  if (!query) return true;
  const haystack = normalizeSearch(
    [
      ticket.reference,
      ticket.title,
      ticket.category.name,
      ticket.employee.displayName,
      ticket.technician?.displayName ?? "",
      ticket.ci?.name ?? "",
    ].join(" "),
  );
  return query
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

function slaSortKey(ticket: Ticket): number {
  // Les tickets résolus ou sans échéance passent après tous les autres.
  if (ticket.status === "RESOLVED" || !ticket.slaDueAt) return Number.POSITIVE_INFINITY;
  return new Date(ticket.slaDueAt).getTime();
}

export function applyTicketView(
  tickets: Ticket[],
  { view, search, sort }: { view: TicketView; search: string; sort: TicketSort },
): Ticket[] {
  const query = normalizeSearch(search);
  const filtered = tickets.filter((ticket) => matchesView(ticket, view) && matchesSearch(ticket, query));
  if (sort === "SLA") {
    return [...filtered].sort((a, b) => slaSortKey(a) - slaSortKey(b));
  }
  return filtered;
}
