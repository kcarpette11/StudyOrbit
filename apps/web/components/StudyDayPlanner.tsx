"use client";

// Plan a study day, as one flow down a line of planets:
//   1 When · 2 How long · 3 Where you'll start · 4 Breaks
//   → "Find study spots" saves the request and creates its itinerary draft,
//   then StudyDayPlanBuilder adds the next planets: pick a study spot, pick a
//   break, save the day. People only ever see "study day"; the request and the
//   draft are the API's steps, done together here.
// An unfinished day can be reopened with /planner?request=<id> (resumeRequestId).

import { useEffect, useRef, useState, type FormEvent } from "react";
import { StudyDayPlanBuilder } from "./StudyDayPlanBuilder";
import { PlanetStep } from "./orbit/PlanetStep";
import "./orbit/so-app.css";
import "./study-planner.css";

type MealType = "coffee" | "lunch" | "dinner";

type StudyRequest = {
  id: string;
  planDate: string;
  windowStart: string;
  windowEnd: string;
  desiredStudyMin: number;
  wantsMeal: boolean;
  mealType: string | null;
  originLat: number | null;
  originLng: number | null;
};

type Itinerary = { id: string; requestId: string };

type Fields = {
  planDate: string;
  windowStart: string;
  windowEnd: string;
  desiredStudyMin: string;
  wantsMeal: boolean;
  mealType: MealType;
};

type ApiError = { error?: { message?: string } };
type RequestResponse = { request?: StudyRequest } & ApiError;
type ItineraryResponse = { itinerary?: Itinerary } & ApiError;
type ItinerariesResponse = { itineraries?: Itinerary[] } & ApiError;

type Origin = { lat: number; lng: number };

const DURATIONS = [60, 90, 120, 180] as const;
const MEALS: MealType[] = ["coffee", "lunch", "dinner"];
const STEP_TITLES = ["When", "How long do you want to study?", "Where you'll start", "Breaks"];

const EMPTY_FIELDS = (today: string): Fields => ({
  planDate: today,
  windowStart: "09:00",
  windowEnd: "13:00",
  desiredStudyMin: "120",
  wantsMeal: false,
  mealType: "lunch",
});

function getMessage(body: ApiError | null, fallback: string) {
  return body?.error?.message || fallback;
}

function clockValue(value: string) {
  if (/^\d{2}:\d{2}/.test(value)) return value.slice(0, 5);
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString().slice(11, 16);
}

function minutesOf(clock: string) {
  const [hours, minutes] = clock.split(":").map(Number);
  return hours * 60 + minutes;
}

function formatClock(clock: string) {
  const [hours, minutes] = clock.split(":").map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return clock;
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${hours >= 12 ? "PM" : "AM"}`;
}

function formatDay(key: string) {
  const [year, month, day] = key.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return key;
  return new Date(year, month - 1, day).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

// "2 h", "1 h 30", "45 min"
function hours(minutes: number) {
  const whole = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!whole) return `${rest} min`;
  return rest ? `${whole} h ${rest}` : `${whole} h`;
}

function fieldsFrom(request: StudyRequest): Fields {
  return {
    planDate: request.planDate.slice(0, 10),
    windowStart: clockValue(request.windowStart),
    windowEnd: clockValue(request.windowEnd),
    desiredStudyMin: String(request.desiredStudyMin),
    wantsMeal: request.wantsMeal,
    mealType: (request.mealType as MealType | null) ?? "lunch",
  };
}

async function createItineraryDraft(requestId: string) {
  const response = await fetch("/api/itineraries", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ requestId }),
  });
  const body = (await response.json().catch(() => null)) as ItineraryResponse | null;

  if (response.status === 409) {
    // The day already has its draft (a reopened day, or a retry whose first
    // response was lost): use that one.
    const listResponse = await fetch("/api/itineraries", { headers: { Accept: "application/json" } });
    const listBody = (await listResponse.json().catch(() => null)) as ItinerariesResponse | null;
    const existing = listBody?.itineraries?.find((itinerary) => itinerary.requestId === requestId);
    if (listResponse.ok && existing) return existing;
  }

  if (!response.ok || !body?.itinerary) {
    throw new Error(getMessage(body, `The server answered ${response.status}. Try again.`));
  }
  return body.itinerary;
}

const LOCATION_ICON = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="3" />
    <circle cx="12" cy="12" r="8" />
    <path d="M12 2v2M12 20v2M2 12h2M20 12h2" />
  </svg>
);

export function StudyDayPlanner({ today, resumeRequestId = null }: { today: string; resumeRequestId?: string | null }) {
  const [fields, setFields] = useState<Fields>(() => EMPTY_FIELDS(today));
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [locationStatus, setLocationStatus] = useState("");
  const [locationLoading, setLocationLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // The day being planned once it is saved: its request and its draft.
  const [request, setRequest] = useState<StudyRequest | null>(null);
  const [itineraryId, setItineraryId] = useState<string | null>(null);
  const [phase, setPhase] = useState<"details" | "places">("details");
  // The detail step being answered (0 When … 3 Breaks); later steps stay hidden
  // until this one is done, so the line of planets grows as the day takes shape.
  const [step, setStep] = useState(0);
  // The furthest step reached (4 once places are being picked), so going back
  // to change one answer keeps the later ones.
  const [reached, setReached] = useState(0);
  const movedRef = useRef(false);
  const [resuming, setResuming] = useState(Boolean(resumeRequestId));

  useEffect(() => {
    if (!resumeRequestId) return;
    const controller = new AbortController();
    (async () => {
      try {
        const response = await fetch(`/api/study-request/${encodeURIComponent(resumeRequestId)}`, {
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        const body = (await response.json().catch(() => null)) as RequestResponse | null;
        if (!response.ok || !body?.request) {
          throw new Error(
            response.status === 404
              ? "That study day wasn't found. Plan a new one below."
              : getMessage(body, `Couldn't open that study day (${response.status}).`),
          );
        }
        const draft = await createItineraryDraft(body.request.id);
        if (controller.signal.aborted) return;
        setRequest(body.request);
        setFields(fieldsFrom(body.request));
        setOrigin(
          body.request.originLat !== null && body.request.originLng !== null
            ? { lat: body.request.originLat, lng: body.request.originLng }
            : null,
        );
        setItineraryId(draft.id);
        setStep(3);
        setReached(4);
        setPhase("places");
      } catch (cause) {
        if (cause instanceof Error && cause.name === "AbortError") return;
        setFormError(cause instanceof Error ? cause.message : "Couldn't open that study day.");
      } finally {
        if (!controller.signal.aborted) setResuming(false);
      }
    })();
    return () => controller.abort();
  }, [resumeRequestId]);

  function edit(patch: Partial<Fields>) {
    setFields((current) => ({ ...current, ...patch }));
    setFormError(null);
  }

  function startOver() {
    setFields(EMPTY_FIELDS(today));
    setOrigin(null);
    setLocationStatus("");
    setRequest(null);
    setItineraryId(null);
    setFormError(null);
    setStep(0);
    setReached(0);
    setPhase("details");
    // a reopened day's ?request= would reopen it again on reload
    if (resumeRequestId) window.history.replaceState(null, "", "/planner");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function useCurrentLocation() {
    setLocationStatus("");
    setFormError(null);
    if (!("geolocation" in navigator)) {
      setLocationStatus("Location sharing isn't available in this browser.");
      return;
    }
    setLocationLoading(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setOrigin({ lat: position.coords.latitude, lng: position.coords.longitude });
        setLocationLoading(false);
      },
      (error) => {
        setLocationStatus(
          error.code === error.PERMISSION_DENIED
            ? "Location permission was denied. Allow it in your browser to find spots near you."
            : error.code === error.TIMEOUT
              ? "Couldn't get your location in time. Please try again."
              : "Couldn't get your location. Please try again.",
        );
        setLocationLoading(false);
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  }

  const start = minutesOf(fields.windowStart);
  const end = minutesOf(fields.windowEnd);
  const windowMinutes = end - start;
  const duration = Number(fields.desiredStudyMin);

  // Each step's own check; the next planet appears only once it passes.
  function problemAt(index: number) {
    if (index === 0) {
      if (!fields.planDate || fields.planDate < today) return "Choose today or a future date.";
      if (!Number.isFinite(windowMinutes) || windowMinutes <= 0) return "The end time must be later than the start time.";
    }
    if (index === 1) {
      if (!Number.isInteger(duration) || duration <= 0) return "Enter a study duration greater than zero minutes.";
      if (duration > windowMinutes) return "Your study duration must fit inside the selected time window.";
    }
    if (index === 2 && !origin) return "Add where you'll start so StudyOrbit can find study spots near you.";
    return null;
  }

  function goTo(index: number) {
    movedRef.current = true;
    setFormError(null);
    setPhase("details");
    setStep(index);
  }

  // After Continue or Change, move focus to the step that opened.
  useEffect(() => {
    if (!movedRef.current) return;
    movedRef.current = false;
    const heading = document.getElementById(`plan-step-${phase === "places" ? 4 : step}`);
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [step, phase]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Enter inside the later steps must not re-save the day.
    if (saving || phase === "places") return;
    const lastAnswered = Math.max(step, Math.min(reached, 3));
    for (let index = 0; index <= lastAnswered; index += 1) {
      const message = problemAt(index);
      if (message) {
        setFormError(message);
        if (index !== step) goTo(index);
        return;
      }
    }
    if (step < 3 && reached < 4) {
      const next = reached > step ? reached : step + 1;
      setReached(next);
      goTo(next);
      return;
    }

    setSaving(true);
    setFormError(null);
    const payload = {
      planDate: fields.planDate,
      windowStart: fields.windowStart,
      windowEnd: fields.windowEnd,
      desiredStudyMin: duration,
      wantsMeal: fields.wantsMeal,
      mealType: fields.wantsMeal ? fields.mealType : null,
      originLat: origin?.lat ?? null,
      originLng: origin?.lng ?? null,
    };

    try {
      // Changing a day that is already saved updates it rather than adding another.
      const response = await fetch(request ? `/api/study-request/${request.id}` : "/api/study-request", {
        method: request ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => null)) as RequestResponse | null;
      if (!response.ok || !body?.request?.id) {
        throw new Error(getMessage(body, `The server answered ${response.status}. Check your details and try again.`));
      }
      const saved = body.request;
      setRequest(saved);
      const draftId = itineraryId ?? (await createItineraryDraft(saved.id)).id;
      setItineraryId(draftId);
      movedRef.current = true;
      setReached(4);
      setPhase("places");
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : "We couldn't reach StudyOrbit. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  const planning = phase === "places" && request !== null && itineraryId !== null;
  const durationNote = Number.isFinite(windowMinutes) && windowMinutes > 0 && duration > 0
    ? duration > windowMinutes
      ? `Longer than your ${hours(windowMinutes)} window`
      : `${hours(duration)} of your ${hours(windowMinutes)} window`
    : null;

  const summaries = [
    `${formatDay(fields.planDate)} · ${formatClock(fields.windowStart)} – ${formatClock(fields.windowEnd)}`,
    `${hours(duration)} of focus`,
    origin ? "Your current location" : "No starting location",
    fields.wantsMeal ? `A ${fields.mealType} break` : "No break",
  ];

  // A step is open (its questions), answered (its summary and Change), or not reached yet.
  function stateOf(index: number) {
    if (planning) return "answered";
    if (index === step) return "open";
    return index <= reached ? "answered" : "hidden";
  }

  function answer(index: number) {
    return (
      <div className="so-answer">
        <p className="so-summary">{summaries[index]}</p>
        <button type="button" className="so-btn so-btn--text" onClick={() => goTo(index)} disabled={saving}>
          Change<span className="sr-only">: {STEP_TITLES[index]}</span>
        </button>
      </div>
    );
  }

  // Once places have been found, any change goes straight back to finding them.
  function continueRow(label = saving ? "Saving your study day…" : reached >= 4 ? "Find study spots" : "Continue") {
    return (
      <div className="so-actions">
        <button type="submit" className="so-btn so-btn--sm" disabled={saving}>
          {label}
        </button>
      </div>
    );
  }

  return (
    <div className="so-app">
      <h1 className="sr-only">Plan a study day</h1>
      <section className="so-card so-plan" aria-label="Your study day">
        {resuming ? (
          <p role="status" className="so-summary" style={{ marginBottom: 24 }}>Opening your study day…</p>
        ) : (
          <form onSubmit={onSubmit} noValidate>
            <ol className="so-steps">
              <PlanetStep id="plan-step-0" title={STEP_TITLES[0]} done={stateOf(0) === "answered"} current={stateOf(0) === "open"}>
                {stateOf(0) === "answered" ? (
                  answer(0)
                ) : (
                  <div className="so-step__form">
                    <div className="so-fields">
                      <label className="so-field">
                        Study date
                        <input type="date" min={today} required value={fields.planDate} onChange={(event) => edit({ planDate: event.target.value })} className="so-input" />
                      </label>
                      <label className="so-field">
                        Start time
                        <input type="time" required value={fields.windowStart} onChange={(event) => edit({ windowStart: event.target.value })} className="so-input" />
                      </label>
                      <label className="so-field">
                        End time
                        <input type="time" required value={fields.windowEnd} onChange={(event) => edit({ windowEnd: event.target.value })} className="so-input" />
                      </label>
                    </div>
                    <p className="so-hint">Choose today or a future date, and the hours you&apos;re free.</p>
                    {continueRow()}
                  </div>
                )}
              </PlanetStep>

              {stateOf(1) !== "hidden" && (
                <PlanetStep id="plan-step-1" title={STEP_TITLES[1]} done={stateOf(1) === "answered"} current={stateOf(1) === "open"}>
                  {stateOf(1) === "answered" ? (
                    answer(1)
                  ) : (
                    <div className="so-step__form">
                      <div className="so-seg" role="group" aria-label="Study duration">
                        {DURATIONS.map((option) => (
                          <button key={option} type="button" aria-pressed={fields.desiredStudyMin === String(option)} onClick={() => edit({ desiredStudyMin: String(option) })}>
                            {hours(option)}
                          </button>
                        ))}
                      </div>
                      <div className="so-custom">
                        <label className="so-field">
                          Or enter minutes
                          <input type="number" min="1" max="720" step="1" required value={fields.desiredStudyMin} onChange={(event) => edit({ desiredStudyMin: event.target.value })} className="so-input" />
                        </label>
                        {durationNote && <p className={duration > windowMinutes ? "so-fit so-fit--over" : "so-fit"}>{durationNote}</p>}
                      </div>
                      {continueRow()}
                    </div>
                  )}
                </PlanetStep>
              )}

              {stateOf(2) !== "hidden" && (
                <PlanetStep id="plan-step-2" title={STEP_TITLES[2]} done={stateOf(2) === "answered"} current={stateOf(2) === "open"}>
                  {stateOf(2) === "answered" ? (
                    answer(2)
                  ) : (
                    <div className="so-step__form">
                      {origin ? (
                        <div className="so-loc-set">
                          <span>
                            <b>Current location added</b>
                            <small>{origin.lat.toFixed(4)}, {origin.lng.toFixed(4)}</small>
                          </span>
                          <button type="button" className="so-btn so-btn--text" onClick={() => setOrigin(null)}>Remove</button>
                        </div>
                      ) : (
                        <button type="button" className="so-loc" onClick={useCurrentLocation} disabled={locationLoading}>
                          {LOCATION_ICON}
                          {locationLoading ? "Finding your location…" : "Use my current location"}
                        </button>
                      )}
                      {locationStatus && <p role="status" className="so-hint">{locationStatus}</p>}
                      <p className="so-hint">StudyOrbit looks for spots within 5 km of here. Saved only with your study day.</p>
                      {continueRow()}
                    </div>
                  )}
                </PlanetStep>
              )}

              {stateOf(3) !== "hidden" && (
                <PlanetStep id="plan-step-3" title={STEP_TITLES[3]} note="optional" done={stateOf(3) === "answered"} current={stateOf(3) === "open"}>
                  {stateOf(3) === "answered" ? (
                    answer(3)
                  ) : (
                    <div className="so-step__form">
                      <label className="so-toggle">
                        <span>Include a meal or coffee break</span>
                        <input type="checkbox" checked={fields.wantsMeal} onChange={(event) => edit({ wantsMeal: event.target.checked })} />
                        <span className="so-switch" aria-hidden="true" />
                      </label>
                      {fields.wantsMeal && (
                        <div className="so-seg so-seg--3" role="group" aria-label="Break type">
                          {MEALS.map((meal) => (
                            <button key={meal} type="button" aria-pressed={fields.mealType === meal} onClick={() => edit({ mealType: meal })}>
                              {meal[0].toUpperCase() + meal.slice(1)}
                            </button>
                          ))}
                        </div>
                      )}
                      <p className="so-hint">You&apos;ll pick the place next.</p>
                      {continueRow(saving ? "Saving your study day…" : "Find study spots")}
                    </div>
                  )}
                </PlanetStep>
              )}

              {planning && request && itineraryId && (
                <StudyDayPlanBuilder
                  request={request}
                  itineraryId={itineraryId}
                  firstStepId="plan-step-4"
                  onChangeDetails={() => goTo(2)}
                  onStartOver={startOver}
                />
              )}
            </ol>

            {formError && <div role="alert" className="so-alert">{formError}</div>}
          </form>
        )}
      </section>
    </div>
  );
}
