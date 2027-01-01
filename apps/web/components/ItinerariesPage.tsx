"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

type Venue = {
  id: string;
  name: string;
  address: string | null;
  venueType: string;
};

type ItineraryItem = {
  id: string;
  sequence: number;
  itemType: string;
  startTime: string | null;
  endTime: string | null;
  notes: string | null;
  matchScore: number | null;
  venue: Venue | null;
};

type Itinerary = {
  id: string;
  requestId: string;
  planDate: string;
  status: string;
  totalStudyMin: number;
  totalTransitMin: number;
  createdAt: string;
  updatedAt: string;
  request?: {
    windowStart: string;
    windowEnd: string;
    wantsMeal: boolean;
    mealType: string | null;
  };
  items: ItineraryItem[];
};

type ApiResponse = {
  itineraries?: Itinerary[];
  itinerary?: Itinerary;
  error?: { message?: string };
};

type Filter = "all" | "upcoming" | "past" | "drafts" | "scheduled";
type SortOrder = "soonest" | "latest";

const CONTROL =
  "rounded-xl border border-[#d9ded6] bg-white px-3.5 py-3 text-sm text-[#263b30] outline-none transition focus:border-[#829b83] focus:ring-2 focus:ring-[#829b83]/20";

function dateKey(value: string) {
  return value.slice(0, 10);
}

function todayKey() {
  const today = new Date();
  return [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");
}

function formatDate(value: string) {
  const [year, month, day] = dateKey(value).split("-").map(Number);
  if (!year || !month || !day) return dateKey(value);
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function formatTime(value: string | null | undefined) {
  if (!value) return "Time not set";
  const match = value.match(/T(\d{2}):(\d{2})/) ?? value.match(/^(\d{2}):(\d{2})/);
  if (!match) return value;
  const hours = Number(match[1]);
  return `${hours % 12 || 12}:${match[2]} ${hours >= 12 ? "PM" : "AM"}`;
}

function statusLabel(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();
}

function itemLabel(type: string) {
  switch (type) {
    case "study": return "Focused study";
    case "meal": return "Meal break";
    case "transit": return "Travel";
    case "buffer": return "Transition buffer";
    default: return statusLabel(type);
  }
}

function itemIcon(type: string) {
  switch (type) {
    case "study": return "📚";
    case "meal": return "☕";
    case "transit": return "↗";
    case "buffer": return "◷";
    default: return "•";
  }
}

function minutesLabel(minutes: number) {
  const safeMinutes = Math.max(0, minutes);
  const hours = Math.floor(safeMinutes / 60);
  const remainder = safeMinutes % 60;
  if (hours && remainder) return `${hours}h ${remainder}m`;
  if (hours) return `${hours}h`;
  return `${remainder}m`;
}

function getErrorMessage(body: ApiResponse | null, fallback: string) {
  return body?.error?.message || fallback;
}

function StatCard({
  label,
  value,
  detail,
  icon,
}: {
  label: string;
  value: string;
  detail: string;
  icon: string;
}) {
  return (
    <section className="rounded-2xl border border-[#e8e6dd] bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-[#718078]">{label}</p>
        <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#edf1e9] text-lg text-[#607c63]">
          {icon}
        </span>
      </div>
      <p className="mt-4 text-3xl font-semibold tracking-tight text-[#172b3a]">{value}</p>
      <p className="mt-1 text-xs text-[#829087]">{detail}</p>
    </section>
  );
}

function ItineraryCard({
  itinerary,
  selected,
  onSelect,
}: {
  itinerary: Itinerary;
  selected: boolean;
  onSelect: () => void;
}) {
  const studyPlace = itinerary.items.find((item) => item.itemType === "study" && item.venue)?.venue;
  const mealPlace = itinerary.items.find((item) => item.itemType === "meal" && item.venue)?.venue;
  const isScheduled = itinerary.items.length > 0;

  return (
    <article className={`rounded-2xl border bg-white p-4 transition ${selected ? "border-[#829b83] ring-2 ring-[#829b83]/15" : "border-[#e8ebe3] hover:border-[#b8c8b3]"}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-[#172b3a]">{formatDate(itinerary.planDate)}</p>
          <p className="mt-1 text-xs text-[#718078]">
            {itinerary.request
              ? `${formatTime(itinerary.request.windowStart)} – ${formatTime(itinerary.request.windowEnd)}`
              : "Study time window"}
          </p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide ${isScheduled ? "bg-[#e7eee3] text-[#536d55]" : "bg-[#f5f1e7] text-[#84672a]"}`}>
          {isScheduled ? "Schedule ready" : statusLabel(itinerary.status)}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-[#f7f8f4] p-3">
          <p className="text-[10px] uppercase tracking-wide text-[#829087]">Focus time</p>
          <p className="mt-1 text-sm font-semibold text-[#35483a]">{minutesLabel(itinerary.totalStudyMin)}</p>
        </div>
        <div className="rounded-xl bg-[#f7f8f4] p-3">
          <p className="text-[10px] uppercase tracking-wide text-[#829087]">Travel time</p>
          <p className="mt-1 text-sm font-semibold text-[#35483a]">{minutesLabel(itinerary.totalTransitMin)}</p>
        </div>
      </div>

      <div className="mt-3 space-y-1.5 text-xs text-[#718078]">
        {studyPlace && <p className="truncate"><span aria-hidden="true">📍 </span>{studyPlace.name}</p>}
        {mealPlace && <p className="truncate"><span aria-hidden="true">☕ </span>{mealPlace.name}</p>}
        <p>{itinerary.items.length} {itinerary.items.length === 1 ? "scheduled block" : "scheduled blocks"}</p>
      </div>

      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        className={`mt-4 w-full rounded-xl px-4 py-2.5 text-xs font-semibold transition ${selected ? "bg-[#172b3a] text-white" : "bg-[#edf2e9] text-[#435f47] hover:bg-[#e3ebde]"}`}
      >
        {selected ? "Viewing itinerary" : "View itinerary details"}
      </button>
    </article>
  );
}

function ItineraryDetails({
  itinerary,
  loading,
  error,
  onRetry,
}: {
  itinerary: Itinerary | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}) {
  if (loading) {
    return (
      <section className="rounded-2xl border border-[#e8e6dd] bg-white p-6">
        <p role="status" className="text-sm text-[#718078]">Loading itinerary details…</p>
      </section>
    );
  }

  if (error) {
    return (
      <section className="rounded-2xl border border-[#ead8d3] bg-[#fff8f6] p-6">
        <p role="alert" className="text-sm text-[#9b5148]">{error}</p>
        <button type="button" onClick={onRetry} className="mt-3 text-xs font-semibold text-[#607c63] underline underline-offset-4">Try again</button>
      </section>
    );
  }

  if (!itinerary) {
    return (
      <section className="rounded-2xl border border-dashed border-[#d7dfd2] bg-[#fafbf8] p-7 text-center">
        <span aria-hidden="true" className="text-3xl">▤</span>
        <h2 className="mt-3 text-lg font-semibold text-[#172b3a]">Your itinerary details will appear here</h2>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[#718078]">
          Choose an itinerary to review its schedule, study locations, meal breaks, and travel estimates.
        </p>
      </section>
    );
  }

  const hasSchedule = itinerary.items.length > 0;

  return (
    <section className="rounded-2xl border border-[#e8e6dd] bg-white p-5 shadow-sm sm:p-6 print:border-0 print:p-0 print:shadow-none">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#eff0eb] pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#829b83]">Itinerary details</p>
          <h2 className="mt-1 text-xl font-semibold text-[#172b3a]">{formatDate(itinerary.planDate)}</h2>
          {itinerary.request && (
            <p className="mt-1 text-sm text-[#718078]">
              {formatTime(itinerary.request.windowStart)} – {formatTime(itinerary.request.windowEnd)}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 print:hidden">
          <span className="rounded-full bg-[#edf2e9] px-3 py-1.5 text-xs font-semibold capitalize text-[#536d55]">{statusLabel(itinerary.status)}</span>
          {hasSchedule && (
            <button
              type="button"
              onClick={() => window.print()}
              className="rounded-xl border border-[#e4e8df] px-3 py-2 text-xs font-semibold text-[#607c63] transition hover:bg-[#f7f8f4]"
            >
              Print
            </button>
          )}
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl bg-[#f7f8f4] p-3">
          <p className="text-[10px] uppercase tracking-wide text-[#829087]">Study</p>
          <p className="mt-1 text-lg font-semibold text-[#172b3a]">{minutesLabel(itinerary.totalStudyMin)}</p>
        </div>
        <div className="rounded-xl bg-[#f7f8f4] p-3">
          <p className="text-[10px] uppercase tracking-wide text-[#829087]">Travel estimate</p>
          <p className="mt-1 text-lg font-semibold text-[#172b3a]">{minutesLabel(itinerary.totalTransitMin)}</p>
        </div>
        <div className="col-span-2 rounded-xl bg-[#f7f8f4] p-3 sm:col-span-1">
          <p className="text-[10px] uppercase tracking-wide text-[#829087]">Timeline blocks</p>
          <p className="mt-1 text-lg font-semibold text-[#172b3a]">{itinerary.items.length}</p>
        </div>
      </div>

      {!hasSchedule ? (
        <div className="mt-5 rounded-xl border border-dashed border-[#d7dfd2] bg-[#fafbf8] p-5">
          <h3 className="text-sm font-semibold text-[#35483a]">This itinerary is an empty draft</h3>
          <p className="mt-1 text-sm leading-6 text-[#718078]">
            Your study request is saved, but no activities have been added yet. Open the planner to discover study spots and generate your timeline.
          </p>
          <Link href="/planner" className="mt-3 inline-flex rounded-xl bg-[#172b3a] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#294354] print:hidden">
            Continue in planner
          </Link>
        </div>
      ) : (
        <>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#35483a]">Your study-day timeline</h3>
            <span className="text-xs text-[#829087]">{itinerary.items.length} blocks · in sequence</span>
          </div>
          <ol className="mt-4 space-y-3">
            {itinerary.items.map((item, index) => (
              <li key={item.id} className="relative flex gap-3">
                <div className="flex w-9 shrink-0 flex-col items-center">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#edf2e9] text-sm text-[#536d55]">{itemIcon(item.itemType)}</span>
                  {index < itinerary.items.length - 1 && <span aria-hidden="true" className="mt-1 min-h-6 w-px flex-1 bg-[#dfe6dc]" />}
                </div>
                <div className="min-w-0 flex-1 rounded-xl border border-[#edf0e9] p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[#35483a]">{itemLabel(item.itemType)}</p>
                      {item.venue && <p className="mt-1 text-xs font-medium text-[#536d55]">{item.venue.name}</p>}
                    </div>
                    <p className="shrink-0 text-xs font-semibold tabular-nums text-[#607c63]">
                      {formatTime(item.startTime)} – {formatTime(item.endTime)}
                    </p>
                  </div>
                  {item.venue?.address && <p className="mt-1 text-xs text-[#829087]">{item.venue.address}</p>}
                  {item.notes && <p className="mt-2 text-xs leading-5 text-[#718078]">{item.notes}</p>}
                  {item.matchScore !== null && <p className="mt-2 text-[10px] text-[#829087]">Study spot ranking score: {item.matchScore}/100</p>}
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-5 rounded-xl bg-[#f7f8f4] p-3 text-xs leading-5 text-[#718078]">
            Travel durations are estimates based on straight-line distance and average speeds. They are not live directions, traffic estimates, or public transit timetables.
          </p>
        </>
      )}
    </section>
  );
}

export function ItinerariesPage() {
  const [itineraries, setItineraries] = useState<Itinerary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sortOrder, setSortOrder] = useState<SortOrder>("soonest");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedItinerary, setSelectedItinerary] = useState<Itinerary | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch("/api/itineraries", {
          headers: { Accept: "application/json" },
        });
        const body = (await response.json().catch(() => null)) as ApiResponse | null;
        if (!response.ok) {
          throw new Error(getErrorMessage(body, `Couldn't load your itineraries (HTTP ${response.status}).`));
        }
        if (active) setItineraries(Array.isArray(body?.itineraries) ? body.itineraries : []);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Couldn't load your itineraries.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => { active = false; };
  }, [refreshKey]);

  useEffect(() => {
    if (!selectedId) {
      setSelectedItinerary(null);
      setDetailError(null);
      return;
    }

    let active = true;
    async function loadDetails() {
      setDetailLoading(true);
      setDetailError(null);
      try {
        const response = await fetch(`/api/itineraries/${encodeURIComponent(selectedId!)}`, {
          headers: { Accept: "application/json" },
        });
        const body = (await response.json().catch(() => null)) as ApiResponse | null;
        if (!response.ok || !body?.itinerary) {
          throw new Error(getErrorMessage(body, `Couldn't load this itinerary (HTTP ${response.status}).`));
        }
        if (active) setSelectedItinerary(body.itinerary);
      } catch (cause) {
        if (active) setDetailError(cause instanceof Error ? cause.message : "Couldn't load this itinerary.");
      } finally {
        if (active) setDetailLoading(false);
      }
    }

    void loadDetails();
    return () => { active = false; };
  }, [selectedId]);

  const currentDay = todayKey();
  const upcomingCount = itineraries.filter((itinerary) => dateKey(itinerary.planDate) >= currentDay).length;
  const studyMinutes = itineraries.reduce((total, itinerary) => total + itinerary.totalStudyMin, 0);
  const blockCount = itineraries.reduce((total, itinerary) => total + itinerary.items.length, 0);

  const visibleItineraries = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return [...itineraries]
      .filter((itinerary) => {
        const key = dateKey(itinerary.planDate);
        if (filter === "upcoming" && key < currentDay) return false;
        if (filter === "past" && key >= currentDay) return false;
        if (filter === "drafts" && itinerary.status.toLowerCase() !== "draft") return false;
        if (filter === "scheduled" && itinerary.items.length === 0) return false;
        if (!normalizedSearch) return true;
        const searchable = [
          itinerary.status,
          itinerary.planDate,
          itinerary.request?.mealType ?? "",
          ...itinerary.items.flatMap((item) => [
            item.itemType,
            item.notes ?? "",
            item.venue?.name ?? "",
            item.venue?.address ?? "",
          ]),
        ].join(" ").toLowerCase();
        return searchable.includes(normalizedSearch);
      })
      .sort((a, b) => sortOrder === "soonest"
        ? dateKey(a.planDate).localeCompare(dateKey(b.planDate))
        : dateKey(b.planDate).localeCompare(dateKey(a.planDate)));
  }, [itineraries, search, filter, sortOrder, currentDay]);

  const filters: { value: Filter; label: string }[] = [
    { value: "all", label: "All" },
    { value: "upcoming", label: "Upcoming" },
    { value: "past", label: "Past" },
    { value: "drafts", label: "Drafts" },
    { value: "scheduled", label: "With schedule" },
  ];

  return (
    <div className="space-y-8">
      <section className="relative overflow-hidden rounded-[28px] bg-[#dfe8dc] p-7 sm:p-9">
        <div className="pointer-events-none absolute -right-12 -top-20 h-64 w-64 rounded-full border border-[#a9bba5]" />
        <div className="pointer-events-none absolute right-8 top-10 h-36 w-36 rounded-full border border-[#a9bba5]" />
        <div className="relative z-10 max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#607c63]">Your workspace</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[#172b3a] sm:text-4xl">My itineraries</h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-[#53675a]">
            Keep every study day organized in one place. Review upcoming plans, revisit past schedules, and open a timeline whenever you need it.
          </p>
          <Link href="/planner" className="mt-5 inline-flex rounded-xl bg-[#172b3a] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#294354]">
            + Plan a study day
          </Link>
        </div>
      </section>

      <section aria-label="Itinerary overview" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total itineraries" value={String(itineraries.length)} detail="Saved in your workspace" icon="▤" />
        <StatCard label="Upcoming" value={String(upcomingCount)} detail="Today and future plans" icon="◷" />
        <StatCard label="Planned study" value={minutesLabel(studyMinutes)} detail="Across all saved schedules" icon="📚" />
        <StatCard label="Timeline blocks" value={String(blockCount)} detail="Study, meals, travel, and buffers" icon="↗" />
      </section>

      <section className="rounded-2xl border border-[#e8e6dd] bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#829b83]">Your saved plans</p>
            <h2 className="mt-1 text-xl font-semibold text-[#172b3a]">Itinerary library</h2>
          </div>
          <button
            type="button"
            onClick={() => setRefreshKey((value) => value + 1)}
            disabled={loading}
            className="rounded-xl border border-[#e4e8df] px-4 py-2.5 text-xs font-semibold text-[#607c63] transition hover:bg-[#f7f8f4] disabled:opacity-50"
          >
            {loading ? "Refreshing…" : "↻ Refresh"}
          </button>
        </div>

        <div className="mt-5 grid gap-3 md:grid-cols-[1fr_190px]">
          <label className="block text-xs font-medium text-[#647268]">
            Search itineraries
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by venue, date, or activity"
              className={`mt-1.5 block w-full ${CONTROL}`}
            />
          </label>
          <label className="block text-xs font-medium text-[#647268]">
            Sort by date
            <select value={sortOrder} onChange={(event) => setSortOrder(event.target.value as SortOrder)} className={`mt-1.5 block w-full ${CONTROL}`}>
              <option value="soonest">Soonest first</option>
              <option value="latest">Latest first</option>
            </select>
          </label>
        </div>

        <div className="mt-4 flex flex-wrap gap-2" aria-label="Filter itineraries">
          {filters.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={filter === option.value}
              onClick={() => setFilter(option.value)}
              className={`rounded-full px-3.5 py-2 text-xs font-semibold transition ${filter === option.value ? "bg-[#172b3a] text-white" : "bg-[#f4f5f1] text-[#718078] hover:bg-[#e9eee5]"}`}
            >
              {option.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="mt-5 rounded-xl border border-[#ead8d3] bg-[#fff8f6] p-4">
            <p role="alert" className="text-sm text-[#9b5148]">{error}</p>
            <button type="button" onClick={() => setRefreshKey((value) => value + 1)} className="mt-2 text-xs font-semibold text-[#607c63] underline underline-offset-4">Try again</button>
          </div>
        )}

        {loading ? (
          <p role="status" className="mt-6 text-sm text-[#718078]">Loading your itineraries…</p>
        ) : !error && visibleItineraries.length === 0 ? (
          <div className="mt-6 rounded-xl bg-[#f7f8f4] px-5 py-9 text-center">
            <span aria-hidden="true" className="text-3xl">✳</span>
            <h3 className="mt-3 text-base font-semibold text-[#172b3a]">
              {itineraries.length === 0 ? "Your itinerary library is waiting" : "No itineraries match these filters"}
            </h3>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#718078]">
              {itineraries.length === 0
                ? "Create a study request in the planner, turn it into a draft, and generate a schedule. Your saved plans will show up here."
                : "Try a different search, date filter, or sort order to find the plan you're looking for."}
            </p>
            {itineraries.length === 0 ? (
              <Link href="/planner" className="mt-4 inline-flex rounded-xl bg-[#172b3a] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#294354]">Open study planner</Link>
            ) : (
              <button type="button" onClick={() => { setSearch(""); setFilter("all"); }} className="mt-4 rounded-xl border border-[#d9ded6] px-4 py-2.5 text-xs font-semibold text-[#607c63] hover:bg-white">Clear filters</button>
            )}
          </div>
        ) : (
          <div className="mt-5 grid items-start gap-5 xl:grid-cols-[0.9fr_1.1fr]">
            <div className="space-y-3">
              <p className="text-xs text-[#829087]">{visibleItineraries.length} {visibleItineraries.length === 1 ? "itinerary" : "itineraries"} found</p>
              {visibleItineraries.map((itinerary) => (
                <ItineraryCard
                  key={itinerary.id}
                  itinerary={itinerary}
                  selected={selectedId === itinerary.id}
                  onSelect={() => setSelectedId(itinerary.id)}
                />
              ))}
            </div>
            <div className="xl:sticky xl:top-6 print:static">
              <ItineraryDetails
                itinerary={selectedItinerary}
                loading={detailLoading}
                error={detailError}
                onRetry={() => setSelectedId((value) => value)}
              />
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
