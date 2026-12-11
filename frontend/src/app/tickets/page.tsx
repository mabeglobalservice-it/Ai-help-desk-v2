"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ApiError,
  getPriorities,
  getTicketCategories,
  getTickets,
  type Priority,
  type Ticket,
  type TicketCategory,
  type TicketStatus,
} from "@/lib/api";
import { clearSession, getToken } from "@/lib/session";
import { useSessionUser } from "@/lib/use-session-user";
import { useRealtimeEvent } from "@/lib/use-realtime-event";
import { STATUS_DISPLAY, priorityDotClass } from "@/lib/ticket-display";
import { Inbox, Search, SearchX } from "lucide-react";
import {
  applyTicketView,
  viewsForRole,
  type TicketSort,
  type TicketView,
} from "@/lib/ticket-views";
import { AppHeader } from "@/components/app-header";
import { SlaBadge } from "@/components/sla-badge";
import { Button } from "@/components/ui/button";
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
import { Alert, AlertDescription } from "@/components/ui/alert";

const dateFormatter = new Intl.DateTimeFormat("fr-CA", {
  dateStyle: "medium",
  timeStyle: "short",
});

const ALL_STATUSES = Object.keys(STATUS_DISPLAY) as TicketStatus[];
const ALL = "ALL";

// Les filtres sont gardés le temps de la session de l'onglet : en revenant
// d'un ticket, on retrouve sa liste telle qu'on l'avait laissée.
const LIST_STATE_KEY = "tickets-list-state-v1";

interface ListState {
  status: TicketStatus | typeof ALL;
  categoryId: string;
  priorityId: string;
  view: TicketView;
  search: string;
  sort: TicketSort;
}

const DEFAULT_LIST_STATE: ListState = {
  status: ALL,
  categoryId: ALL,
  priorityId: ALL,
  view: "ALL",
  search: "",
  sort: "RECENT",
};

const URL_VIEWS: TicketView[] = ["ALL", "OPEN", "RESOLVED", "SLA", "UNASSIGNED"];

// Liens directs depuis les espaces et le tableau de bord, par exemple
// /tickets?vue=SLA : la liste s'ouvre sur cette vue, filtres remis à zéro
// pour ne rien cacher. Sans paramètre, on reprend l'état gardé.
function readUrlState(): ListState | null {
  const params = new URLSearchParams(window.location.search);
  const view = params.get("vue");
  const status = params.get("statut");
  const validView = view && (URL_VIEWS as string[]).includes(view) ? (view as TicketView) : null;
  const validStatus = status && status in STATUS_DISPLAY ? (status as TicketStatus) : null;
  if (!validView && !validStatus) return null;
  const sort = params.get("tri") === "SLA" || validView === "SLA" ? "SLA" : "RECENT";
  return { ...DEFAULT_LIST_STATE, view: validView ?? "ALL", status: validStatus ?? ALL, sort };
}

function readListState(): ListState {
  try {
    const fromUrl = readUrlState();
    if (fromUrl) return fromUrl;
    const raw = window.sessionStorage.getItem(LIST_STATE_KEY);
    if (!raw) return DEFAULT_LIST_STATE;
    const parsed = JSON.parse(raw) as Partial<ListState>;
    return {
      ...DEFAULT_LIST_STATE,
      ...Object.fromEntries(
        Object.entries(parsed).filter(([, value]) => typeof value === "string"),
      ),
    };
  } catch {
    return DEFAULT_LIST_STATE;
  }
}

function titleForRole(role: string | undefined) {
  if (role === "EMPLOYEE") return "Mes demandes";
  if (role === "TECHNICIAN") return "Mes tickets";
  return "Tickets";
}

export default function TicketsPage() {
  const router = useRouter();
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const user = useSessionUser();

  const [categories, setCategories] = useState<TicketCategory[]>([]);
  const [priorities, setPriorities] = useState<Priority[]>([]);
  // Rendu côté client uniquement (SessionBootstrap) : lecture directe.
  const [initialState] = useState(readListState);
  const [statusFilter, setStatusFilter] = useState<TicketStatus | typeof ALL>(initialState.status);
  const [categoryFilter, setCategoryFilter] = useState(initialState.categoryId);
  const [priorityFilter, setPriorityFilter] = useState(initialState.priorityId);
  const [view, setView] = useState<TicketView>(initialState.view);
  const [search, setSearch] = useState(initialState.search);
  const [sort, setSort] = useState<TicketSort>(initialState.sort);
  const searchRef = useRef<HTMLInputElement>(null);

  const role = user?.role;
  const isEmployee = role === "EMPLOYEE";
  const isManager = role === "SUPERVISOR" || role === "ADMIN";
  const views = viewsForRole(role);
  const activeView = views.some((option) => option.value === view) ? view : "ALL";

  const hasActiveFilter =
    statusFilter !== ALL ||
    categoryFilter !== ALL ||
    priorityFilter !== ALL ||
    activeView !== "ALL" ||
    search.trim() !== "";

  const visibleTickets = useMemo(
    () => (tickets ? applyTicketView(tickets, { view: activeView, search, sort }) : null),
    [tickets, activeView, search, sort],
  );

  // Le lien direct a servi une fois : on le retire de l'adresse pour qu'un
  // rechargement garde les choix faits ensuite dans la liste.
  useEffect(() => {
    if (window.location.search) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  useEffect(() => {
    try {
      const state: ListState = {
        status: statusFilter,
        categoryId: categoryFilter,
        priorityId: priorityFilter,
        view: activeView,
        search,
        sort,
      };
      window.sessionStorage.setItem(LIST_STATE_KEY, JSON.stringify(state));
    } catch {
      // stockage indisponible : les filtres ne seront simplement pas gardés
    }
  }, [statusFilter, categoryFilter, priorityFilter, activeView, search, sort]);

  // Raccourci « / » : place le curseur dans la recherche, comme sur la
  // plupart des outils de support.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) {
        return;
      }
      event.preventDefault();
      searchRef.current?.focus();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const token = getToken();
    if (!token) return;

    Promise.all([getTicketCategories(token), getPriorities(token)])
      .then(([categoryList, priorityList]) => {
        setCategories(categoryList);
        setPriorities(priorityList);
      })
      .catch(() => {
        // best-effort: filter dropdowns just stay empty if this fails
      });
  }, []);

  const fetchTickets = useCallback(() => {
    const token = getToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    getTickets(token, {
      status: statusFilter === ALL ? undefined : statusFilter,
      categoryId: categoryFilter === ALL ? undefined : categoryFilter,
      priorityId: priorityFilter === ALL ? undefined : priorityFilter,
    })
      .then((data) => {
        setTickets(data);
        setError(null);
      })
      .catch((err) => {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          clearSession();
          router.replace("/login");
          return;
        }
        setError("Impossible de charger les tickets pour le moment.");
      });
  }, [router, statusFilter, categoryFilter, priorityFilter]);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  // docs/11-documentation-api.md §13: la liste se rafraichit en temps reel
  // a la creation d'un ticket ou a tout changement de statut/assignation,
  // sans que l'utilisateur ait besoin de recharger la page.
  useRealtimeEvent("ticket.created", fetchTickets);
  useRealtimeEvent("ticket.statusChanged", fetchTickets);
  useRealtimeEvent("ticket.assigned", fetchTickets);

  function resetFilters() {
    setStatusFilter(ALL);
    setCategoryFilter(ALL);
    setPriorityFilter(ALL);
    setView("ALL");
    setSearch("");
  }

  return (
    <div className="min-h-screen bg-background">
      <AppHeader
        title={titleForRole(role)}
        action={
          isEmployee ? (
            <Button size="sm" nativeButton={false} render={<Link href="/tickets/new" />}>
              Nouveau ticket
            </Button>
          ) : undefined
        }
      />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative w-full sm:max-w-sm">
            <Label htmlFor="ticket-search" className="sr-only">
              Rechercher un ticket
            </Label>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id="ticket-search"
              ref={searchRef}
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Rechercher : référence, titre, personne…"
              className="pl-8 text-base sm:text-sm"
              aria-describedby="ticket-search-hint"
            />
            <span id="ticket-search-hint" className="sr-only">
              Raccourci : touche barre oblique.
            </span>
          </div>
          <div role="group" aria-label="Vues rapides" className="flex flex-wrap gap-2">
            {views.map((option) => (
              <Button
                key={option.value}
                size="sm"
                variant={activeView === option.value ? "default" : "outline"}
                aria-pressed={activeView === option.value}
                onClick={() => setView(option.value)}
              >
                {option.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="mb-6 flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="filter-status">Statut</Label>
            <Select
              value={statusFilter}
              onValueChange={(value) => setStatusFilter(value as TicketStatus | typeof ALL)}
            >
              <SelectTrigger id="filter-status" className="w-40">
                <SelectValue placeholder="Tous les statuts">
                  {(value: string | null) =>
                    value && value !== ALL ? STATUS_DISPLAY[value as TicketStatus].label : "Tous les statuts"
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Tous les statuts</SelectItem>
                {ALL_STATUSES.map((status) => (
                  <SelectItem key={status} value={status}>
                    {STATUS_DISPLAY[status].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="filter-category">Catégorie</Label>
            <Select value={categoryFilter} onValueChange={(value) => setCategoryFilter(value ?? ALL)}>
              <SelectTrigger id="filter-category" className="w-44">
                <SelectValue placeholder="Toutes les catégories">
                  {(value: string | null) =>
                    value && value !== ALL
                      ? (categories.find((category) => category.id === value)?.name ?? "Toutes les catégories")
                      : "Toutes les catégories"
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Toutes les catégories</SelectItem>
                {categories.map((category) => (
                  <SelectItem key={category.id} value={category.id}>
                    {category.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="filter-priority">Priorité</Label>
            <Select value={priorityFilter} onValueChange={(value) => setPriorityFilter(value ?? ALL)}>
              <SelectTrigger id="filter-priority" className="w-40">
                <SelectValue placeholder="Toutes les priorités">
                  {(value: string | null) =>
                    value && value !== ALL
                      ? (priorities.find((priority) => priority.id === value)?.name ?? "Toutes les priorités")
                      : "Toutes les priorités"
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Toutes les priorités</SelectItem>
                {priorities.map((priority) => (
                  <SelectItem key={priority.id} value={priority.id}>
                    {priority.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {!isEmployee ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ticket-sort">Trier par</Label>
              <Select value={sort} onValueChange={(value) => setSort((value as TicketSort) ?? "RECENT")}>
                <SelectTrigger id="ticket-sort" className="w-48">
                  <SelectValue>
                    {(value: string | null) => (value === "SLA" ? "Échéance la plus proche" : "Plus récents")}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="RECENT">Plus récents</SelectItem>
                  <SelectItem value="SLA">Échéance la plus proche</SelectItem>
                </SelectContent>
              </Select>
            </div>
          ) : null}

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
        ) : visibleTickets === null ? (
          <p className="text-sm text-muted-foreground">Chargement des tickets...</p>
        ) : visibleTickets.length === 0 ? (
          <div className="flex flex-col items-center rounded-md border border-dashed border-border py-16 text-center">
            <div className="mb-3 flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
              {hasActiveFilter ? (
                <SearchX className="size-5" aria-hidden="true" />
              ) : (
                <Inbox className="size-5" aria-hidden="true" />
              )}
            </div>
            <p className="font-medium">
              {hasActiveFilter ? "Aucun ticket ne correspond à ces filtres." : "Aucun ticket pour le moment."}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {hasActiveFilter
                ? "Essayez de réinitialiser les filtres."
                : isEmployee
                  ? "Décrivez votre problème : l'assistant IA vous aide tout de suite."
                  : "Les nouveaux tickets créés apparaîtront ici."}
            </p>
            {isEmployee && !hasActiveFilter ? (
              <Button className="mt-4" nativeButton={false} render={<Link href="/tickets/new" />}>
                Signaler un problème
              </Button>
            ) : null}
          </div>
        ) : (
          <>
            <p className="mb-2 text-sm text-muted-foreground" aria-live="polite">
              {visibleTickets.length} {visibleTickets.length > 1 ? "tickets" : "ticket"}
              {tickets && visibleTickets.length !== tickets.length ? ` sur ${tickets.length}` : ""}
            </p>
            <div className="overflow-x-auto rounded-md border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Référence</TableHead>
                    <TableHead>Titre</TableHead>
                    <TableHead>Catégorie</TableHead>
                    <TableHead>Priorité</TableHead>
                    <TableHead>Statut</TableHead>
                    <TableHead>SLA</TableHead>
                    {!isEmployee ? <TableHead>Employé</TableHead> : null}
                    {isManager ? <TableHead>Technicien</TableHead> : null}
                    <TableHead>Créé le</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleTickets.map((ticket) => (
                    <TableRow
                      key={ticket.id}
                      tabIndex={0}
                      role="link"
                      aria-label={`Voir le ticket ${ticket.reference}`}
                      className="cursor-pointer transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
                      onClick={() => router.push(`/tickets/${ticket.id}`)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          router.push(`/tickets/${ticket.id}`);
                        }
                      }}
                    >
                      <TableCell className="font-mono text-xs">{ticket.reference}</TableCell>
                      <TableCell className="max-w-64 truncate font-medium">{ticket.title}</TableCell>
                      <TableCell className="text-muted-foreground">{ticket.category.name}</TableCell>
                      <TableCell>
                        <span className="inline-flex items-center gap-1.5 text-sm">
                          <span className={`size-1.5 rounded-full ${priorityDotClass(ticket.priority.level)}`} />
                          {ticket.priority.name}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className="inline-flex items-center gap-1.5 text-sm">
                          <span className={`size-1.5 rounded-full ${STATUS_DISPLAY[ticket.status].dot}`} />
                          {STATUS_DISPLAY[ticket.status].label}
                        </span>
                      </TableCell>
                      <TableCell>
                        <SlaBadge slaDueAt={ticket.slaDueAt} createdAt={ticket.createdAt} status={ticket.status} />
                      </TableCell>
                      {!isEmployee ? (
                        <TableCell className="text-muted-foreground">{ticket.employee.displayName}</TableCell>
                      ) : null}
                      {isManager ? (
                        <TableCell className={ticket.technician ? "text-muted-foreground" : "text-signal-rust"}>
                          {ticket.technician?.displayName ?? "Non assigné"}
                        </TableCell>
                      ) : null}
                      <TableCell className="text-muted-foreground">
                        {dateFormatter.format(new Date(ticket.createdAt))}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
