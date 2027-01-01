"use client";

// The home page people land on after signing in, in the sign-in page's soot and
// pale lime: the next study session beside an orbit of the upcoming ones, then
// the next seven days and the sessions after the next one.
// It reads the same endpoints as the planner and itineraries pages:
//   GET /api/study-request  → { requests }
//   GET /api/itineraries    → { itineraries }
// Pass the signed-in user's name from your server page to greet them.

import Link from "next/link";
import { STAR } from "./orbit/StarLoader";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import "./orbit/so-app.css";
import "./home-dashboard.css";

type StudyRequest = {
  id: string;
  planDate: string;
  windowStart: string;
  windowEnd: string;
  desiredStudyMin: number;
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
  items?: { id: string; itemType?: string; venue?: { name: string } | null }[];
};

type ApiError = { error?: { message?: string } };

// ---------- small helpers ----------

function todayKey() {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
}

function keyToDate(key: string) {
  const [year, month, day] = key.slice(0, 10).split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

function addDays(key: string, days: number) {
  const date = keyToDate(key);
  date.setDate(date.getDate() + days);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

function clockMinutes(value: string) {
  const match = value.match(/(?:T|^)(\d{2}):(\d{2})/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function formatTime(value: string | undefined) {
  if (!value) return "";
  const minutes = clockMinutes(value);
  if (minutes === null) return value;
  const hours = Math.floor(minutes / 60);
  return `${hours % 12 || 12}:${String(minutes % 60).padStart(2, "0")} ${hours >= 12 ? "PM" : "AM"}`;
}

// "1:00 – 5:00 PM", or "9:00 AM – 1:00 PM" across noon
function timeRange(start: string, end: string) {
  const from = formatTime(start);
  const to = formatTime(end);
  return /[AP]M$/.test(from) && from.slice(-2) === to.slice(-2) ? `${from.slice(0, -3)} – ${to}` : `${from} – ${to}`;
}

// "3 h", "2 h 30", "45 min"
function hours(minutes: number) {
  const safe = Math.max(0, Math.round(minutes || 0));
  const whole = Math.floor(safe / 60);
  const rest = safe % 60;
  if (!whole) return safe ? `${rest} min` : "0 h";
  return rest ? `${whole} h ${rest}` : `${whole} h`;
}

function daysUntil(key: string, today: string) {
  return Math.round((keyToDate(key).getTime() - keyToDate(today).getTime()) / 86_400_000);
}

function dayName(key: string, today: string) {
  const days = daysUntil(key, today);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  const date = keyToDate(key);
  return days < 7
    ? date.toLocaleDateString("en-US", { weekday: "long" })
    : date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

function greetingFor(hour: number) {
  if (hour < 5) return "Up late";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

// ---------- the orbit: up to three upcoming plans, nearest on the inner ring ----------
// Each planet travels its ring (SMIL animateMotion, as on the sign-in page). A
// pause button stops the planets, stars and centre; under reduced motion still
// planets show instead.

const CX = 300;
const CY = 190;
const RINGS = [
  { rx: 120, ry: 66, dur: 36, start: 0.1, still: 58, color: "#dafa9c" },
  { rx: 185, ry: 102, dur: 54, start: 0.45, still: 205, color: "#ffffff" },
  { rx: 250, ry: 138, dur: 72, start: 0.8, still: -35, color: "#8f8f8f" },
];
type Ring = (typeof RINGS)[number];

// Stars scattered behind the rings, clear of the centre: [x, y, size, lime?].
// Size under 2 draws a dot; bigger draws a four-point star. Fixed positions,
// so the server and the browser draw the same picture.
const STARS: [number, number, number, boolean][] = [
  [30, 10, 1.3, false], [96, 334, 9, true], [150, -14, 1, false], [214, 384, 1.5, false],
  [262, 2, 7, false], [356, 396, 1.1, false], [432, -22, 1.4, false], [528, 34, 10, false],
  [588, 250, 1.3, false], [596, 118, 1, false], [486, 362, 7, true], [14, 206, 6, false],
  [118, 128, 1.1, false], [472, 150, 1.2, false], [404, 300, 1, false], [60, 270, 1.2, false],
];

const ringPath = (ring: Ring) =>
  `M ${CX - ring.rx} ${CY} a ${ring.rx} ${ring.ry} 0 1 0 ${2 * ring.rx} 0 a ${ring.rx} ${ring.ry} 0 1 0 ${-2 * ring.rx} 0`;

// A planet with its label, drawn at 0,0; the parent places or moves it. The
// rings are tilted -10°, so the planet turns +10° to keep its label level.
function Planet({ label, ring, index }: { label: string; ring: Ring; index: number }) {
  // the text is centred, so a rough width per character still leaves even padding
  const width = Math.round(label.length * 5.8 + 24);
  const r = index === 0 ? 8 : 7;
  return (
    <g transform="rotate(10)">
      <circle r={r + 7} className="so-planet-burst" />
      <circle r={r + 7} fill={ring.color} opacity={0.16} className="so-planet-halo" />
      <circle r={r} fill={ring.color} className="so-planet-dot" />
      <g transform={`translate(${-width / 2} ${-r - 34})`} className="so-planet-tag">
        <rect width={width} height="26" rx="13" className="so-orbit__tag" />
        <text x={width / 2} y="13" textAnchor="middle" dominantBaseline="central">{label}</text>
      </g>
    </g>
  );
}

// A just-saved plan arrives as a star (cometRef, shown by the page at the
// centre of the screen) that flies into its planet's spot; the planet then pops
// in. arrivingIndex is that planet's index, -1 when it isn't in the orbit.
function DashOrbit({
  labels,
  total,
  arrivingIndex = null,
  cometRef,
  onArrived,
}: {
  labels: string[];
  total: string;
  arrivingIndex?: number | null;
  cometRef?: RefObject<HTMLDivElement | null>;
  onArrived?: () => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [paused, setPaused] = useState(false);
  const [landing, setLanding] = useState(false);
  const shown = labels.slice(0, 3);

  useEffect(() => {
    if (arrivingIndex === null) return;
    const comet = cometRef?.current;
    const svg = svgRef.current;
    const dot = arrivingIndex >= 0 ? svg?.querySelector(`.so-orbit__moving [data-planet="${arrivingIndex}"] .so-planet-dot`) : null;
    const box = dot?.getBoundingClientRect();
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let timer = 0;

    if (!comet || !box || box.width === 0 || reduce || typeof comet.animate !== "function") {
      // nowhere to fly to (or less motion asked for): the star just fades out
      if (comet) comet.style.opacity = "0";
      timer = window.setTimeout(() => onArrived?.(), 300);
      return () => window.clearTimeout(timer);
    }

    // hold the planets still so the target doesn't move during the flight
    svg?.pauseAnimations?.();
    const from = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const to = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    // a gentle arc rather than a straight line
    const mid = { x: (from.x + to.x) / 2 + (to.y - from.y) * 0.3, y: (from.y + to.y) / 2 - (to.x - from.x) * 0.3 };
    const at = (point: { x: number; y: number }, scale: number, turn: number) =>
      `translate(${point.x}px, ${point.y}px) translate(-50%, -50%) scale(${scale}) rotate(${turn}deg)`;
    const flight = comet.animate(
      [{ transform: at(from, 1, 0) }, { transform: at(mid, 0.8, 120), offset: 0.55 }, { transform: at(to, 0.35, 240) }],
      { duration: 1100, delay: 350, easing: "cubic-bezier(0.65, 0, 0.35, 1)", fill: "forwards" },
    );
    flight.onfinish = () => {
      comet.style.opacity = "0";
      setLanding(true);
      timer = window.setTimeout(() => {
        svg?.unpauseAnimations?.();
        setLanding(false);
        onArrived?.();
      }, 700);
    };
    return () => {
      flight.cancel();
      window.clearTimeout(timer);
      svg?.unpauseAnimations?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrivingIndex]);

  function togglePause() {
    if (paused) svgRef.current?.unpauseAnimations?.();
    else svgRef.current?.pauseAnimations?.();
    setPaused(!paused);
  }

  return (
    <div className="so-orbit-wrap">
      <svg ref={svgRef} className={paused ? "so-orbit is-paused" : "so-orbit"} viewBox="-10 -40 620 450" aria-hidden="true">
        <g className="so-orbit__stars">
          {STARS.map(([x, y, size, lime], index) => {
            const style = { animationDelay: `${-index * 0.7}s`, animationDuration: `${2.6 + (index % 4) * 0.6}s` };
            const className = lime ? "so-star so-star--lime" : "so-star";
            return size < 2 ? (
              <circle key={index} cx={x} cy={y} r={size} className={className} style={style} />
            ) : (
              <path key={index} d={STAR} transform={`translate(${x - size / 2} ${y - size / 2}) scale(${size / 24})`} className={className} style={style} />
            );
          })}
        </g>
        <g transform={`rotate(-10 ${CX} ${CY})`}>
          {RINGS.map((ring, index) => (
            <ellipse key={ring.rx} cx={CX} cy={CY} rx={ring.rx} ry={ring.ry} className={index === 2 ? "so-orbit__ring so-orbit__ring--dash" : "so-orbit__ring"} />
          ))}
        </g>
        <g className="so-orbit__center">
          <circle cx={CX} cy={CY} r="50" className="so-orbit__core" />
          <text x={CX} y={CY + 4} textAnchor="middle" className="so-orbit__total">{total}</text>
          <text x={CX} y={CY + 24} textAnchor="middle" className="so-orbit__caption">upcoming</text>
        </g>
        {/* planets after the centre, so a label passing in front of it stays readable */}
        <g transform={`rotate(-10 ${CX} ${CY})`}>
          <g className="so-orbit__moving">
            {shown.map((label, index) => {
              const ring = RINGS[index];
              return (
                <g
                  key={`${index}-${label}`}
                  data-planet={index}
                  className={arrivingIndex === index ? (landing ? "is-landing" : "is-hidden") : undefined}
                >
                  <animateMotion dur={`${ring.dur}s`} begin={`${-ring.start * ring.dur}s`} repeatCount="indefinite" path={ringPath(ring)} />
                  <Planet label={label} ring={ring} index={index} />
                </g>
              );
            })}
          </g>
          <g className="so-orbit__still">
            {shown.map((label, index) => {
              const ring = RINGS[index];
              const t = (ring.still * Math.PI) / 180;
              return (
                <g key={`${index}-${label}`} transform={`translate(${Math.round(CX + ring.rx * Math.cos(t))} ${Math.round(CY - ring.ry * Math.sin(t))})`}>
                  <Planet label={label} ring={ring} index={index} />
                </g>
              );
            })}
          </g>
        </g>
      </svg>
      <button
        type="button"
        className="so-orbit-pause"
        aria-pressed={paused}
        aria-label={paused ? "Play the orbit animation" : "Pause the orbit animation"}
        onClick={togglePause}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          {paused ? <path d="M5.5 3.5l7 4.5-7 4.5z" /> : <path d="M5 3.5h2v9H5zM9 3.5h2v9H9z" />}
        </svg>
      </button>
    </div>
  );
}

// ---------- page ----------

export function HomeDashboard({ userName }: { userName?: string | null }) {
  const [requests, setRequests] = useState<StudyRequest[]>([]);
  const [itineraries, setItineraries] = useState<Itinerary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  // Time-based values are set after mount so server and browser HTML match.
  const [today, setToday] = useState<string | null>(null);
  const [nowMinutes, setNowMinutes] = useState<number | null>(null);
  // ?arrived=<request id>: the planner just saved this plan and cut to a star
  const [arrivedId, setArrivedId] = useState<string | null>(null);
  const cometRef = useRef<HTMLDivElement>(null);
  const [greeting, setGreeting] = useState("Welcome back");

  useEffect(() => {
    setToday(todayKey());
    const now = new Date();
    setNowMinutes(now.getHours() * 60 + now.getMinutes());
    const arrived = new URLSearchParams(window.location.search).get("arrived");
    if (arrived) {
      setArrivedId(arrived);
      // a reload shouldn't replay the arrival
      window.history.replaceState(null, "", window.location.pathname);
    }
    setGreeting(greetingFor(new Date().getHours()));
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [requestResponse, itineraryResponse] = await Promise.all([
          fetch("/api/study-request", { headers: { Accept: "application/json" }, signal: controller.signal }),
          fetch("/api/itineraries", { headers: { Accept: "application/json" }, signal: controller.signal }),
        ]);
        const [requestBody, itineraryBody] = (await Promise.all([
          requestResponse.json().catch(() => null),
          itineraryResponse.json().catch(() => null),
        ])) as [({ requests?: StudyRequest[] } & ApiError) | null, ({ itineraries?: Itinerary[] } & ApiError) | null];

        if (!requestResponse.ok) {
          throw new Error(requestBody?.error?.message || `Couldn't load your study requests (${requestResponse.status}).`);
        }
        if (!itineraryResponse.ok) {
          throw new Error(itineraryBody?.error?.message || `Couldn't load your itineraries (${itineraryResponse.status}).`);
        }
        setRequests(Array.isArray(requestBody?.requests) ? requestBody.requests : []);
        setItineraries(Array.isArray(itineraryBody?.itineraries) ? itineraryBody.itineraries : []);
      } catch (cause) {
        if (cause instanceof Error && cause.name === "AbortError") return;
        setError(cause instanceof Error ? cause.message : "Couldn't load your study overview.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [reloadKey]);

  const itineraryByRequest = useMemo(
    () => new Map(itineraries.map((itinerary) => [itinerary.requestId, itinerary])),
    [itineraries],
  );

  // A study day is a request that still has its itinerary, so Home lists the
  // same days as My itineraries. Deleting a day there removes only the
  // itinerary (requests have no delete), so its leftover request is skipped.
  const days = useMemo(
    () => requests.filter((request) => itineraryByRequest.has(request.id)),
    [requests, itineraryByRequest],
  );

  const upcoming = useMemo(() => {
    if (!today) return [];
    return days
      .filter((request) => {
        const key = request.planDate.slice(0, 10);
        if (key !== today) return key > today;
        // today: still upcoming until its time window ends
        const end = clockMinutes(request.windowEnd);
        return end === null || nowMinutes === null || end > nowMinutes;
      })
      .sort((a, b) =>
        a.planDate.slice(0, 10).localeCompare(b.planDate.slice(0, 10)) ||
        (clockMinutes(a.windowStart) ?? 0) - (clockMinutes(b.windowStart) ?? 0),
      );
  }, [days, today, nowMinutes]);

  // A day is built once its itinerary has activities; saving a day in the
  // planner creates an empty one straight away.
  const isBuilt = (requestId: string) => (itineraryByRequest.get(requestId)?.items?.length ?? 0) > 0;

  const ready = !loading && !error && today !== null;
  const next = upcoming[0] ?? null;
  const nextItinerary = next ? itineraryByRequest.get(next.id) ?? null : null;
  const isNewHere = ready && requests.length === 0 && itineraries.length === 0;
  const firstName = userName?.trim().split(/\s+/)[0];

  const week = today
    ? Array.from({ length: 7 }, (_, offset) => {
        const key = addDays(today, offset);
        const onDay = days.filter((request) => request.planDate.slice(0, 10) === key);
        return {
          key,
          date: keyToDate(key),
          minutes: onDay.reduce((total, request) => total + (request.desiredStudyMin || 0), 0),
          built: onDay.length > 0 && onDay.every((request) => isBuilt(request.id)),
          isToday: offset === 0,
        };
      })
    : [];
  const weekMinutes = week.reduce((total, day) => total + day.minutes, 0);
  const weekDays = week.filter((day) => day.minutes > 0).length;
  const tallest = Math.max(...week.map((day) => day.minutes), 1);

  // Only real sessions get a planet; with nothing planned the rings stay empty.
  const orbitLabels = ready
    ? upcoming.map((request) => `${keyToDate(request.planDate).toLocaleDateString("en-US", { weekday: "short" })} ${keyToDate(request.planDate).getDate()} · ${hours(request.desiredStudyMin)}`)
    : [];

  let lead = "";
  if (next) {
    const study = nextItinerary?.items?.find((item) => item.itemType === "study" && item.venue)?.venue?.name;
    const meal = nextItinerary?.items?.find((item) => item.itemType === "meal" && item.venue)?.venue?.name;
    lead = nextItinerary && isBuilt(next.id)
      ? `${study ?? "Your study spot"}${meal ? `, then ${next.mealType ?? "a break"} at ${meal}` : ""}. ${hours(nextItinerary.totalStudyMin || next.desiredStudyMin)} of focus.`
      : `${hours(next.desiredStudyMin)} of focus${next.wantsMeal && next.mealType ? ` and a ${next.mealType} break` : ""}. Build the day to pick a study spot nearby.`;
  }

  return (
    <div className="so-app so-dash">
      {arrivedId && (
        <>
          <div className="so-arrive-veil" aria-hidden="true" />
          <div ref={cometRef} className="so-comet" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d={STAR} /></svg>
          </div>
        </>
      )}
      <header className="so-dash__head">
        <div>
          <p className="so-dash__date">{today ? keyToDate(today).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }) : " "}</p>
          <h1>
            {greeting}
            {firstName ? `, ${firstName}` : ""}
          </h1>
        </div>
        <Link href="/planner" className="so-btn">
          <span aria-hidden="true">+</span> Plan a study day
        </Link>
      </header>

      {error && (
        <div role="alert" className="so-alert">
          <span>{error}</span>
          <button type="button" className="so-btn so-btn--ghost so-btn--sm" onClick={() => setReloadKey((key) => key + 1)}>
            Try again
          </button>
        </div>
      )}

      <section className="so-card so-hero" aria-labelledby="next-title">
        <div className="so-hero__text">
          {error ? (
            <>
              <p className="so-label">Next up</p>
              <h2 id="next-title">Your study days didn&apos;t load</h2>
            </>
          ) : !ready ? (
            <div className="so-skeleton" aria-label="Loading your study days" role="status">
              <i style={{ width: "30%" }} />
              <i style={{ width: "80%", height: 34 }} />
              <i style={{ width: "60%" }} />
            </div>
          ) : isNewHere ? (
            <>
              <p className="so-label">Get started</p>
              <h2 id="next-title">Plan your first study day</h2>
              <p className="so-hero__lead">Pick a date and the hours you&apos;re free. StudyOrbit finds a study spot within 5 km and plans a break nearby.</p>
              <Link href="/preferences" className="so-btn so-btn--ghost so-btn--sm">Set preferences</Link>
            </>
          ) : next && today ? (
            <>
              <p className="so-label">Next up</p>
              <h2 id="next-title">
                {dayName(next.planDate, today)}, {timeRange(next.windowStart, next.windowEnd)}
              </h2>
              <p className="so-hero__lead">{lead}</p>
              <Link href={isBuilt(next.id) ? "/itineraries" : `/planner?request=${encodeURIComponent(next.id)}`} className="so-btn so-btn--sm">
                {isBuilt(next.id) ? "Open itinerary" : "Build my day"}
              </Link>
            </>
          ) : (
            <>
              <p className="so-label">Next up</p>
              <h2 id="next-title">Nothing planned yet</h2>
              <p className="so-hero__lead">Pick the hours you&apos;re free and StudyOrbit lines up a study spot and a break nearby.</p>
            </>
          )}
        </div>
        <DashOrbit
          labels={orbitLabels}
          total={ready ? hours(upcoming.reduce((sum, request) => sum + (request.desiredStudyMin || 0), 0)) : ""}
          arrivingIndex={arrivedId && ready ? upcoming.slice(0, 3).findIndex((request) => request.id === arrivedId) : null}
          cometRef={cometRef}
          onArrived={() => setArrivedId(null)}
        />
      </section>

      <div className="so-dash__row">
        <section className="so-card" aria-labelledby="week-title">
          <div className="so-card__head">
            <h2 id="week-title" className="so-label">Next 7 days</h2>
            {ready && <p className="so-card__note">{weekMinutes ? `${hours(weekMinutes)} over ${weekDays} ${weekDays === 1 ? "day" : "days"}` : "Nothing planned"}</p>}
          </div>
          <ol className="so-bars">
            {week.map((day) => (
              <li key={day.key} className={day.isToday ? "is-today" : undefined}>
                <span className="so-bars__v">{day.minutes ? hours(day.minutes) : ""}</span>
                <i
                  className={day.minutes ? (day.built ? undefined : "is-open") : "is-zero"}
                  style={{ height: `${(day.minutes / tallest) * 100}%` }}
                />
                <b>{day.isToday ? "Today" : day.date.toLocaleDateString("en-US", { weekday: "short" })}</b>
                <small>{day.date.getDate()}</small>
                <span className="sr-only">{day.minutes ? `${hours(day.minutes)} planned${day.built ? ", day built" : ", not built yet"}` : "Nothing planned"}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="so-card" aria-labelledby="coming-title">
          <div className="so-card__head">
            <h2 id="coming-title" className="so-label">Coming up</h2>
            <Link href="/itineraries" className="so-link">All itineraries</Link>
          </div>
          {ready && upcoming.length > 1 ? (
            <ul className="so-up">
              {upcoming.slice(1, 4).map((request) => {
                const built = isBuilt(request.id);
                const date = keyToDate(request.planDate);
                return (
                  <li key={request.id}>
                    <Link href={built ? "/itineraries" : `/planner?request=${encodeURIComponent(request.id)}`}>
                      <span className="so-up__day">
                        <small>{date.toLocaleDateString("en-US", { weekday: "short" })}</small>
                        {date.getDate()}
                      </span>
                      <span className="so-up__text">
                        <b>{timeRange(request.windowStart, request.windowEnd)}</b>
                        <small>
                          {hours(request.desiredStudyMin)} focus
                          {request.wantsMeal && request.mealType ? ` · ${request.mealType} break` : ""}
                        </small>
                      </span>
                      <span className={built ? "so-chip so-chip--lime" : "so-chip"}>{built ? "Day built" : "Not built yet"}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            ready && <p className="so-empty">{next ? "Nothing else planned yet." : "Your study days show up here."}</p>
          )}
        </section>
      </div>
    </div>
  );
}
