"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { DayRing } from "./orbit/DayRing";
import { googleMapsUrl } from "./orbit/maps";
import "./orbit/so-app.css";
import "./itineraries.css";

type Venue = {
  id: string;
  name: string;
  address: string | null;
  venueType: string;
  lat?: number;
  lng?: number;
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

type ItineraryRequest = {
  windowStart: string;
  windowEnd: string;
  wantsMeal: boolean;
  mealType: string | null;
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
  request: ItineraryRequest;
  items: ItineraryItem[];
};

type ApiResponse = {
  itineraries?: Itinerary[];
  itinerary?: Itinerary;
  error?: { message?: string };
};

type StatusFilter = "all" | "draft" | "confirmed" | "exported";
type DateFilter = "all" | "upcoming" | "past";
type SortMode = "date-asc" | "date-desc" | "study-desc";

function dateKey(value: string) {
  return value.slice(0, 10);
}

function localTodayKey() {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}

function formatDate(value: string) {
  const key = dateKey(value);
  const [year, month, day] = key.split("-").map(Number);
  if (!year || !month || !day) return key;
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function formatTime(value: string | null | undefined) {
  if (!value) return "Time not set";
  const timeMatch = value.match(/(?:T|^)(\d{2}):(\d{2})/);
  if (!timeMatch) return value;
  const hours = Number(timeMatch[1]);
  const minutes = Number(timeMatch[2]);
  const suffix = hours >= 12 ? "PM" : "AM";
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

function formatDuration(minutes: number) {
  const safeMinutes = Math.max(0, Number.isFinite(minutes) ? minutes : 0);
  const hours = Math.floor(safeMinutes / 60);
  const remainder = safeMinutes % 60;
  if (hours && remainder) return `${hours}h ${remainder}m`;
  if (hours) return `${hours}h`;
  return `${remainder}m`;
}

function prettyStatus(status: string) {
  return status.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

// A confirmed itinerary is a saved plan; a draft is a day that has no schedule yet.
function statusLabel(status: string) {
  if (status === "confirmed") return "Planned";
  return prettyStatus(status);
}

function statusChip(status: string) {
  return status === "confirmed" ? "so-chip so-chip--lime" : "so-chip";
}

function itemLabel(type: string) {
  if (type === "study") return "Focused study";
  if (type === "meal") return "Meal break";
  if (type === "transit") return "Travel";
  if (type === "buffer") return "Transition buffer";
  return prettyStatus(type);
}

function getErrorMessage(body: ApiResponse | null, fallback: string) {
  return body?.error?.message || fallback;
}
const ITEM_ICONS: Record<string, string> = {
  study: "M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21V5M9 7h6",
  meal: "M5 8h12v5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5zM17 9h1.5a2.5 2.5 0 0 1 0 5H17",
  transit: "M5 12h14M13 6l6 6-6 6",
  buffer: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
};

function ItemIcon({ type }: { type: string }) {
  return (
    <span className={`so-item-icon so-item-icon--${type}`}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={ITEM_ICONS[type] ?? "M12 12h.01"} />
      </svg>
    </span>
  );
}

function Timeline({ itinerary }: { itinerary: Itinerary }) {
  if (itinerary.items.length === 0) {
    return (
      <div className="so-trips__empty so-trips__empty--box">
        <h3>This day isn&apos;t planned yet</h3>
        <p>It has no study spot yet. Finish planning it to pick one and fill in the timeline.</p>
        <Link href={`/planner?request=${encodeURIComponent(itinerary.requestId)}`} className="so-btn so-btn--sm">
          Finish planning this day
        </Link>
      </div>
    );
  }

  return (
    <ol className="so-timeline">
      {itinerary.items
        .slice()
        .sort((a, b) => a.sequence - b.sequence)
        .map((item) => (
          <li key={item.id}>
            <time>{formatTime(item.startTime)}</time>
            <ItemIcon type={item.itemType} />
            <div className="so-timeline__text">
              <div className="so-timeline__top">
                <span>
                  <b>{itemLabel(item.itemType)}</b>
                  {item.venue && <span className="so-timeline__venue">{item.venue.name}</span>}
                </span>
                {item.matchScore !== null && <span className="so-chip so-chip--lime">{Math.round(item.matchScore)}/100 match</span>}
              </div>
              <small>
                {formatTime(item.startTime)} – {formatTime(item.endTime)}
                {item.venue?.address ? ` · ${item.venue.address}` : ""}
              </small>
              {item.notes && <p className="so-timeline__notes">{item.notes}</p>}
              {item.venue && (
                <a
                  href={googleMapsUrl({ name: item.venue.name, address: item.venue.address, latitude: item.venue.lat, longitude: item.venue.lng })}
                  target="_blank"
                  rel="noreferrer"
                  className="so-link so-print-hide"
                  aria-label={`${item.venue.name} on Google Maps (opens in a new tab)`}
                >
                  Google Maps
                </a>
              )}
            </div>
          </li>
        ))}
    </ol>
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
  const venueNames = Array.from(
    new Set(itinerary.items.map((item) => item.venue?.name).filter(Boolean)),
  ) as string[];
  const key = dateKey(itinerary.planDate);
  const date = new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10)));

  return (
    <button type="button" onClick={onSelect} aria-pressed={selected} className="so-trip">
      <span className="so-trip__date">
        <small>{date.toLocaleDateString("en-US", { month: "short" })}</small>
        {date.getDate()}
      </span>
      <span className="so-trip__text">
        <span className="so-trip__top">
          <b>{date.toLocaleDateString("en-US", { weekday: "long" })}</b>
          <span className={statusChip(itinerary.status)}>{statusLabel(itinerary.status)}</span>
        </span>
        <small>
          {formatTime(itinerary.request?.windowStart)} – {formatTime(itinerary.request?.windowEnd)} · {formatDuration(itinerary.totalStudyMin)} study
        </small>
        <small>{venueNames.length > 0 ? venueNames.join(" · ") : "No study spot yet"}</small>
      </span>
    </button>
  );
}

export function ItinerariesWorkspace() {
  const [itineraries, setItineraries] = useState<Itinerary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<Itinerary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailRetryKey, setDetailRetryKey] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [dateFilter, setDateFilter] = useState<DateFilter>("all");
  const [sortMode, setSortMode] = useState<SortMode>("date-asc");

  const loadItineraries = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/itineraries", {
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
      const body = (await response.json().catch(() => null)) as ApiResponse | null;
      if (!response.ok) {
        throw new Error(
          getErrorMessage(
            body,
            response.status === 401
              ? "Your session has expired. Sign in again to view your itineraries."
              : `Couldn't load your itineraries (HTTP ${response.status}).`,
          ),
        );
      }

      const rows = Array.isArray(body?.itineraries) ? body.itineraries : [];
      setItineraries(rows);
      setSelectedDetail((current) =>
        current ? rows.find((item) => item.id === current.id) ?? null : current,
      );
      setSelectedId((current) => {
        if (current && rows.some((item) => item.id === current)) return current;
        return rows[0]?.id ?? null;
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't load your itineraries.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadItineraries();
  }, [loadItineraries]);

  useEffect(() => {
    if (!selectedId) {
      setSelectedDetail(null);
      setDetailError(null);
      return;
    }

    const controller = new AbortController();
    setSelectedDetail(null);
    setDetailLoading(true);
    setDetailError(null);

    async function loadDetail() {
      try {
        const response = await fetch(`/api/itineraries/${encodeURIComponent(selectedId!)}`, {
          headers: { Accept: "application/json" },
          cache: "no-store",
          signal: controller.signal,
        });
        const body = (await response.json().catch(() => null)) as ApiResponse | null;
        if (!response.ok || !body?.itinerary) {
          throw new Error(getErrorMessage(body, "Couldn't load this itinerary's details."));
        }
        setSelectedDetail(body.itinerary);
        setItineraries((current) =>
          current.map((item) => item.id === body.itinerary!.id ? body.itinerary! : item),
        );
      } catch (cause) {
        if (cause instanceof Error && cause.name === "AbortError") return;
        setDetailError(cause instanceof Error ? cause.message : "Couldn't load this itinerary.");
      } finally {
        if (!controller.signal.aborted) setDetailLoading(false);
      }
    }

    void loadDetail();
    return () => controller.abort();
  }, [selectedId, detailRetryKey]);

  async function removeSelectedItinerary() {
    if (!selectedId || deleting) return;
    const confirmed = window.confirm(
      "Delete this itinerary? Its scheduled items will also be deleted. This cannot be undone.",
    );
    if (!confirmed) return;

    setDeleting(true);
    setDeleteError(null);
    try {
      const response = await fetch(`/api/itineraries/${encodeURIComponent(selectedId)}`, {
        method: "DELETE",
        headers: { Accept: "application/json" },
      });
      const body = (await response.json().catch(() => null)) as ApiResponse | null;
      if (!response.ok) {
        throw new Error(getErrorMessage(body, `Couldn't delete this itinerary (HTTP ${response.status}).`));
      }
      setSelectedDetail(null);
      setSelectedId(null);
      await loadItineraries(true);
    } catch (cause) {
      setDeleteError(cause instanceof Error ? cause.message : "Couldn't delete this itinerary.");
    } finally {
      setDeleting(false);
    }
  }

  const filteredItineraries = useMemo(() => {
    const today = localTodayKey();
    const query = search.trim().toLowerCase();
    return itineraries
      .filter((itinerary) => {
        if (statusFilter !== "all" && itinerary.status !== statusFilter) return false;
        const planDate = dateKey(itinerary.planDate);
        if (dateFilter === "upcoming" && planDate < today) return false;
        if (dateFilter === "past" && planDate >= today) return false;
        if (!query) return true;
        const searchable = [
          formatDate(itinerary.planDate),
          dateKey(itinerary.planDate),
          itinerary.status,
          statusLabel(itinerary.status),
          itinerary.request?.mealType ?? "",
          ...itinerary.items.flatMap((item) => [
            item.venue?.name ?? "",
            item.venue?.address ?? "",
            item.notes ?? "",
            item.itemType,
          ]),
        ].join(" ").toLowerCase();
        return searchable.includes(query);
      })
      .sort((a, b) => {
        if (sortMode === "study-desc") return b.totalStudyMin - a.totalStudyMin;
        const result = dateKey(a.planDate).localeCompare(dateKey(b.planDate));
        return sortMode === "date-desc" ? -result : result;
      });
  }, [itineraries, search, statusFilter, dateFilter, sortMode]);

  useEffect(() => {
    if (filteredItineraries.length === 0) {
      if (selectedId !== null) setSelectedId(null);
      return;
    }
    if (!filteredItineraries.some((item) => item.id === selectedId)) {
      setSelectedId(filteredItineraries[0].id);
    }
  }, [filteredItineraries, selectedId]);

  const today = localTodayKey();
  const upcomingCount = itineraries.filter((item) => dateKey(item.planDate) >= today).length;
  const totalStudy = itineraries.reduce((total, item) => total + item.totalStudyMin, 0);
  const selected = selectedDetail && selectedDetail.id === selectedId ? selectedDetail : null;

  const filtersActive = Boolean(search || statusFilter !== "all" || dateFilter !== "all");
  const clearFilters = () => { setSearch(""); setStatusFilter("all"); setDateFilter("all"); };
  const plannedCount = itineraries.filter((item) => item.status === "confirmed").length;

  return (
    <div className="so-app so-trips">
      <header className="so-trips__head">
        <div>
          <h1>My itineraries</h1>
          <p className="so-trips__stats">
            {itineraries.length} {itineraries.length === 1 ? "day" : "days"} · {plannedCount} planned · {upcomingCount} upcoming · {formatDuration(totalStudy)} of study
          </p>
        </div>
        <div className="so-actions" style={{ marginTop: 0 }}>
          <Link href="/explore" className="so-btn so-btn--ghost">Explore study spots</Link>
          <Link href="/planner" className="so-btn"><span aria-hidden="true">+</span> Plan a study day</Link>
        </div>
      </header>

      {error && (
        <div role="alert" className="so-alert" style={{ marginBottom: 20 }}>
          <span>{error}</span>
          <button type="button" onClick={() => void loadItineraries(true)} className="so-btn so-btn--ghost so-btn--sm">
            Try again
          </button>
        </div>
      )}

      <div className="so-trips__grid">
        <section aria-labelledby="saved-plans-title" className="so-card so-trips__list">
          <div className="so-card__head" style={{ marginBottom: 0 }}>
            <h2 id="saved-plans-title" className="so-label">Your study days</h2>
            <button type="button" onClick={() => void loadItineraries(true)} disabled={refreshing || loading} className="so-btn so-btn--text">
              {refreshing ? "Refreshing…" : "Refresh"}
            </button>
          </div>

          <label className="so-search">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
            </svg>
            <span className="sr-only">Search itineraries</span>
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search dates, places, activities…" />
          </label>

          <div className="so-pills" role="group" aria-label="Filter by date">
            {([["all", "All"], ["upcoming", "Upcoming"], ["past", "Past"]] as const).map(([value, label]) => (
              <button key={value} type="button" aria-pressed={dateFilter === value} onClick={() => setDateFilter(value)}>
                {label}
              </button>
            ))}
          </div>

          <div className="so-filters">
            <label>
              Status
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as StatusFilter)} className="so-select">
                <option value="all">All</option>
                <option value="confirmed">Planned</option>
                <option value="draft">Draft</option>
                <option value="exported">Exported</option>
              </select>
            </label>
            <label>
              Sort
              <select value={sortMode} onChange={(event) => setSortMode(event.target.value as SortMode)} className="so-select">
                <option value="date-asc">Soonest first</option>
                <option value="date-desc">Latest first</option>
                <option value="study-desc">Most study time</option>
              </select>
            </label>
            {filtersActive && (
              <button type="button" onClick={clearFilters} className="so-btn so-btn--text" style={{ marginLeft: "auto" }}>
                Clear filters
              </button>
            )}
          </div>

          <div className="so-trip-list">
            {loading ? (
              <p role="status" className="so-trips__empty">Loading your itineraries…</p>
            ) : error ? null : itineraries.length === 0 ? (
              <div className="so-trips__empty">
                <h3>No itineraries yet</h3>
                <p>Plan a study day and save it, and it shows up here.</p>
                <Link href="/planner" className="so-btn so-btn--sm">Go to study planner</Link>
              </div>
            ) : filteredItineraries.length === 0 ? (
              <div className="so-trips__empty">
                <h3>No matching itineraries</h3>
                <p>Try changing your search or filters.</p>
                <button type="button" onClick={clearFilters} className="so-btn so-btn--ghost so-btn--sm">Reset filters</button>
              </div>
            ) : (
              filteredItineraries.map((itinerary) => (
                <ItineraryCard
                  key={itinerary.id}
                  itinerary={itinerary}
                  selected={selectedId === itinerary.id}
                  onSelect={() => {
                    setDeleteError(null);
                    setSelectedId(itinerary.id);
                  }}
                />
              ))
            )}
          </div>
        </section>

        <section className="so-card so-detail">
          {!selectedId && !loading ? (
            <div className="so-trips__empty">
              <h2>Choose a study day</h2>
              <p>Select one to see its timeline and details.</p>
            </div>
          ) : detailLoading && !selected ? (
            <p role="status" className="so-trips__empty">Loading itinerary details…</p>
          ) : detailError ? (
            <div role="alert" className="so-alert">
              <span>{detailError}</span>
              <button type="button" onClick={() => setDetailRetryKey((current) => current + 1)} className="so-btn so-btn--ghost so-btn--sm">
                Retry loading details
              </button>
            </div>
          ) : selected ? (
            <div id="itinerary-print-view">
              <div className="so-detail__head">
                <div>
                  <div className="so-detail__title">
                    <h2>{formatDate(selected.planDate)}</h2>
                    <span className={statusChip(selected.status)}>{statusLabel(selected.status)}</span>
                  </div>
                  <p className="so-summary">
                    {formatTime(selected.request?.windowStart)} – {formatTime(selected.request?.windowEnd)} · {formatDuration(selected.totalStudyMin)} study · {formatDuration(selected.totalTransitMin)} travel
                  </p>
                </div>
                <div className="so-actions so-print-hide" style={{ marginTop: 0 }}>
                  <button type="button" onClick={() => window.print()} aria-label="Print itinerary" className="so-icon-btn">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M7 9V3h10v6M7 18H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M7 14h10v7H7z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    onClick={() => void removeSelectedItinerary()}
                    disabled={deleting}
                    aria-label={deleting ? "Deleting…" : "Delete itinerary"}
                    className="so-icon-btn so-icon-btn--danger"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
                    </svg>
                  </button>
                </div>
              </div>

              {selected.items.length > 0 && (
                <div style={{ marginTop: 20 }}>
                  <DayRing windowStart={selected.request?.windowStart} windowEnd={selected.request?.windowEnd} items={selected.items} />
                </div>
              )}

              <div className="so-card__head" style={{ margin: "24px 0 0" }}>
                <h3 className="so-label">Your timeline</h3>
                <p className="so-card__note">
                  {selected.items.length} {selected.items.length === 1 ? "activity" : "activities"} in order
                </p>
              </div>
              <Timeline itinerary={selected} />

              {selected.request?.wantsMeal && (
                <p className="so-hint">
                  Meal preference: {selected.request.mealType ?? "meal"} break. Venue opening hours and dietary suitability are not verified.
                </p>
              )}

              {deleteError && (
                <p role="alert" className="so-alert so-print-hide" style={{ marginTop: 16 }}>{deleteError}</p>
              )}
            </div>
          ) : (
            <p className="so-trips__empty">Select a plan to see its details.</p>
          )}
          {detailLoading && selected && <p role="status" className="so-hint">Updating itinerary details…</p>}
        </section>
      </div>
    </div>
  );
}
