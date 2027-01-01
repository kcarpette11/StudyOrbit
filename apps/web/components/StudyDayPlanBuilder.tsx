"use client";

// The planner's later planets, once the day is saved with its draft: pick a
// study spot, pick a place for the break, save the day. It finds places as
// soon as it appears, ranks them by the user's saved preferences, and
// generates the day into the draft. Rendered inside StudyDayPlanner's <ol>.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { categoryStyle } from "./orbit/categories";
import { DistanceOrbit } from "./orbit/DistanceOrbit";
import { googleMapsUrl } from "./orbit/maps";
import { PlaceMap } from "./orbit/PlaceMap";
import { PlanetStep } from "./orbit/PlanetStep";
import { STAR, StarLoader } from "./orbit/StarLoader";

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

type Preferences = {
  maxCommuteMin: number | null;
  maxFoodWalkMin: number;
  transitMode: "walk" | "transit" | "bike" | "drive";
  needsWifi: boolean;
  needsOutlets: boolean;
  maxNoiseLevel: string | null;
  dietaryTags: string[];
  bufferMin: number;
};

type Place = {
  placeId: string;
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  category: "library" | "cafe" | "coffee_shop" | "restaurant" | "study_room";
  openStreetMapUri: string;
};

type ItineraryItem = {
  id: string;
  sequence: number;
  itemType: "study" | "meal" | "transit" | "buffer";
  startTime: string | null;
  endTime: string | null;
  notes: string | null;
  matchScore: number | null;
  venue: { name: string; address: string | null } | null;
};

type Itinerary = {
  id: string;
  status: string;
  totalStudyMin: number;
  totalTransitMin: number;
  items: ItineraryItem[];
};

type ApiBody = {
  preferences?: Preferences;
  places?: Place[];
  itinerary?: Itinerary;
  estimates?: {
    estimatedOutboundMin: number;
    estimatedMealWalkMin: number;
    outboundDistanceMeters: number;
    mealDistanceMeters: number;
    totalBufferMin: number;
    mode: string;
    estimationMethod: string;
  };
  error?: { message?: string };
};

const DEFAULT_PREFERENCES: Preferences = {
  maxCommuteMin: null,
  maxFoodWalkMin: 10,
  transitMode: "walk",
  needsWifi: false,
  needsOutlets: false,
  maxNoiseLevel: null,
  dietaryTags: [],
  bufferMin: 0,
};

function distanceMeters(aLat: number, aLng: number, bLat: number, bLng: number) {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(bLat - aLat);
  const dLng = radians(bLng - aLng);
  const value = Math.sin(dLat / 2) ** 2 + Math.cos(radians(aLat)) * Math.cos(radians(bLat)) * Math.sin(dLng / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

// The save endpoint accepts exactly these fields (its schema is strict), so the
// extra ones that come back from place discovery must not be sent along.
function forPlan(place: Place | null) {
  if (!place) return null;
  const { placeId, name, address, latitude, longitude, category } = place;
  return { placeId, name, address, latitude, longitude, category };
}

function formatDistance(meters: number) {
  return meters < 1000 ? `${Math.round(meters)} m away` : `${(meters / 1000).toFixed(1)} km away`;
}

function estimateMinutes(distance: number, mode: Preferences["transitMode"]) {
  const speeds = { walk: 80, transit: 250, bike: 240, drive: 350 };
  return distance < 1 ? 0 : Math.max(1, Math.ceil((distance / speeds[mode]) * 1.2));
}

function formatTime(value: string | null) {
  if (!value) return "Time not set";
  const match = value.match(/T(\d{2}):(\d{2})/) ?? value.match(/^(\d{2}):(\d{2})/);
  if (!match) return value;
  const hours = Number(match[1]);
  return `${hours % 12 || 12}:${match[2]} ${hours >= 12 ? "PM" : "AM"}`;
}

function labelForType(type: ItineraryItem["itemType"]) {
  return type === "study" ? "Focused study" : type === "meal" ? "Break" : type === "transit" ? "Travel" : "Transition buffer";
}

// What opens when an orb is clicked: the place, its address and a live map.
// The map appears only here, so it never pushes the lists around.
function PlaceDetails({ place, detail, onClose }: { place: Place; detail: string; onClose: () => void }) {
  return (
    <div className="so-orb-card" role="region" aria-label={`${place.name} details`}>
      <div className="so-orb-card__head">
        <span>
          <b>{place.name}</b>
          <small>{detail}</small>
          {place.address && <small>{place.address}</small>}
        </span>
        <button type="button" className="so-btn so-btn--text" onClick={onClose} aria-label={`Close details for ${place.name}`}>
          Close
        </button>
      </div>
      <PlaceMap place={place} />
      <a href={googleMapsUrl(place)} target="_blank" rel="noreferrer" className="so-link" aria-label={`Open in Google Maps: ${place.name} (opens in a new tab)`}>
        Open in Google Maps
      </a>
    </div>
  );
}

export function StudyDayPlanBuilder({
  request,
  itineraryId,
  firstStepId,
  onChangeDetails,
  onStartOver,
}: {
  request: StudyRequest;
  itineraryId: string;
  firstStepId: string;
  onChangeDetails: () => void;
  onStartOver: () => void;
}) {
  // Like the planner's details, one step opens at a time: study spot, break, save.
  const [stage, setStage] = useState<"study" | "break" | "save">("study");
  const movedRef = useRef(false);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsOrigin, setNeedsOrigin] = useState(false);
  const [studyPlaces, setStudyPlaces] = useState<Place[]>([]);
  const [mealPlaces, setMealPlaces] = useState<Place[]>([]);
  const [mealLoading, setMealLoading] = useState(false);
  const [preferences, setPreferences] = useState<Preferences>(DEFAULT_PREFERENCES);
  const [selectedStudyId, setSelectedStudyId] = useState("");
  const [selectedMealId, setSelectedMealId] = useState("");
  // whether the selected place's details (and its map) are open, in each step;
  // they always show the selected place, however it was picked
  const [studyDetails, setStudyDetails] = useState(false);
  const [mealDetails, setMealDetails] = useState(false);
  // the orbit stays readable with a handful of orbs; the rest wait behind "Show more"
  const [showAllStudy, setShowAllStudy] = useState(false);
  const [savedItinerary, setSavedItinerary] = useState<Itinerary | null>(null);
  const [estimationText, setEstimationText] = useState<string | null>(null);
  // After saving, the page cuts to a star that Home then flies into its orbit.
  const [launching, setLaunching] = useState(false);
  const router = useRouter();

  const selectedStudy = studyPlaces.find((place) => place.placeId === selectedStudyId) ?? null;
  const SHOWN = 8;
  const shownStudy = showAllStudy ? studyPlaces : studyPlaces.slice(0, SHOWN);
  const eligibleMealPlaces = selectedStudy
    ? mealPlaces
        .map((place) => ({ place, distance: distanceMeters(selectedStudy.latitude, selectedStudy.longitude, place.latitude, place.longitude) }))
        .filter(({ distance }) => estimateMinutes(distance, "walk") <= preferences.maxFoodWalkMin)
        .sort((a, b) => a.distance - b.distance)
        .map(({ place }) => place)
    : [];
  const selectedMeal = eligibleMealPlaces.find((place) => place.placeId === selectedMealId) ?? null;
  const mealWord = request.mealType === "coffee" ? "coffee stop" : `${request.mealType ?? "meal"} spot`;

  async function loadMealsForStudySpot(place: Place, currentPreferences: Preferences) {
    if (!request.wantsMeal) return;
    setMealLoading(true);
    try {
      const query = new URLSearchParams({
        lat: String(place.latitude),
        lng: String(place.longitude),
        radius: String(Math.min(5000, Math.max(100, currentPreferences.maxFoodWalkMin * 80))),
        limit: "15",
        type: request.mealType === "coffee" ? "coffee_shop" : "restaurant",
      });
      const response = await fetch(`/api/venues/discover?${query.toString()}`);
      const body = (await response.json().catch(() => null)) as ApiBody | null;
      if (!response.ok) throw new Error(body?.error?.message || "Couldn't find places for your break.");
      const options = (body?.places ?? []).sort(
        (a, b) =>
          distanceMeters(place.latitude, place.longitude, a.latitude, a.longitude) -
          distanceMeters(place.latitude, place.longitude, b.latitude, b.longitude),
      );
      setMealPlaces(options);
      setSelectedMealId(options[0]?.placeId ?? "");
    } catch (caught) {
      setMealPlaces([]);
      setSelectedMealId("");
      setError(caught instanceof Error ? caught.message : "Couldn't find places for your break.");
    } finally {
      setMealLoading(false);
    }
  }

  async function discover() {
    setStage("study");
    setError(null);
    setNeedsOrigin(false);
    setSavedItinerary(null);
    setEstimationText(null);
    if (request.originLat === null || request.originLng === null) {
      setNeedsOrigin(true);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const preferenceResponse = await fetch("/api/preferences", { headers: { Accept: "application/json" } });
      const preferenceBody = (await preferenceResponse.json().catch(() => null)) as ApiBody | null;
      if (!preferenceResponse.ok) throw new Error(preferenceBody?.error?.message || "Couldn't load your saved preferences.");
      const loadedPreferences = preferenceBody?.preferences ?? DEFAULT_PREFERENCES;
      setPreferences(loadedPreferences);

      // One combined provider query avoids three concurrent Overpass searches.
      const query = new URLSearchParams({
        lat: String(request.originLat),
        lng: String(request.originLng),
        radius: "5000",
        limit: "20",
        type: "study_spot",
      });
      const response = await fetch(`/api/venues/discover?${query.toString()}`);
      const body = (await response.json().catch(() => null)) as ApiBody | null;
      if (!response.ok) throw new Error(body?.error?.message || "Couldn't find nearby study spots.");

      const unique = new Map<string, Place>();
      for (const place of body?.places ?? []) unique.set(place.placeId, place);
      const ranked = [...unique.values()]
        .map((place) => {
          const distance = distanceMeters(request.originLat!, request.originLng!, place.latitude, place.longitude);
          const estimatedMinutes = estimateMinutes(distance, loadedPreferences.transitMode);
          const categoryBonus = place.category === "library" ? 0 : place.category === "study_room" ? 1 : 2;
          return { place, distance, estimatedMinutes, categoryBonus };
        })
        .filter(({ estimatedMinutes }) => loadedPreferences.maxCommuteMin === null || estimatedMinutes <= loadedPreferences.maxCommuteMin)
        .sort((a, b) => a.categoryBonus - b.categoryBonus || a.estimatedMinutes - b.estimatedMinutes || a.distance - b.distance)
        .map(({ place }) => place);

      setStudyPlaces(ranked);
      setMealPlaces([]);
      setSelectedStudyId(ranked[0]?.placeId ?? "");
      setStudyDetails(false);
      setMealDetails(false);
      setShowAllStudy(false);
      setSelectedMealId("");
      if (ranked.length === 0) {
        setError(
          loadedPreferences.maxCommuteMin === null
            ? "No study spots were found within 5 km. Try again later or start from somewhere else."
            : `No study spots were found within your ${loadedPreferences.maxCommuteMin}-minute commute preference. You can change that preference or start from somewhere else.`,
        );
      } else {
        await loadMealsForStudySpot(ranked[0], loadedPreferences);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong while finding places.");
    } finally {
      setLoading(false);
    }
  }

  // Find places as soon as the day is saved, and again when its details change.
  useEffect(() => {
    void discover();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  async function saveDay() {
    if (!selectedStudy) {
      setError("Choose a study spot first.");
      return;
    }
    setGenerating(true);
    setError(null);
    try {
      const response = await fetch(`/api/itineraries/${itineraryId}/generate`, {
        method: "POST",
        headers: { "content-type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ studySpot: forPlan(selectedStudy), mealSpot: forPlan(selectedMeal) }),
      });
      const body = (await response.json().catch(() => null)) as ApiBody | null;
      if (!response.ok || !body?.itinerary) {
        throw new Error(body?.error?.message || `Couldn't save your study day (HTTP ${response.status}).`);
      }
      setSavedItinerary(body.itinerary);
      setLaunching(true);
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      // Hold on the star for a beat, then hand it to Home (?arrived= tells Home which plan it is).
      window.setTimeout(() => router.push(`/?arrived=${encodeURIComponent(request.id)}`), reduce ? 300 : 900);
      const estimates = body.estimates;
      setEstimationText(
        estimates
          ? `First trip about ${estimates.estimatedOutboundMin} min (${formatDistance(estimates.outboundDistanceMeters)}).` +
              (selectedMeal ? ` Study spot to break about ${estimates.estimatedMealWalkMin} min (${formatDistance(estimates.mealDistanceMeters)}).` : "") +
              ` ${estimates.totalBufferMin} min of buffers added.`
          : null,
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't save your study day.");
    } finally {
      setGenerating(false);
    }
  }

  function goTo(next: "study" | "break" | "save") {
    movedRef.current = true;
    setError(null);
    if (next !== "save") setSavedItinerary(null);
    setStage(next);
  }

  useEffect(() => {
    if (!movedRef.current) return;
    movedRef.current = false;
    const heading = document.getElementById(stage === "study" ? firstStepId : `${firstStepId}-${stage}`);
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [stage, firstStepId]);

  // Picking a place, on the orbit or in the list, opens its details.
  // Clicking the orb of the place already open closes them.
  function clickStudyOrb(id: string) {
    const place = studyPlaces.find((item) => item.placeId === id);
    if (!place) return;
    if (id === selectedStudyId && studyDetails) {
      setStudyDetails(false);
      return;
    }
    if (id !== selectedStudyId) chooseStudy(place);
    setStudyDetails(true);
  }

  function chooseMeal(id: string) {
    setSelectedMealId(id);
    setSavedItinerary(null);
  }

  function clickMealOrb(id: string) {
    if (id === selectedMealId && mealDetails) {
      setMealDetails(false);
      return;
    }
    chooseMeal(id);
    setMealDetails(true);
  }

  function chooseStudy(place: Place) {
    setMealDetails(false);
    setSelectedStudyId(place.placeId);
    setSavedItinerary(null);
    void loadMealsForStudySpot(place, preferences);
  }

  const unverified = preferences.needsWifi || preferences.needsOutlets || preferences.maxNoiseLevel || preferences.dietaryTags.length > 0;

  return (
    <>
      <PlanetStep id={firstStepId} title="Pick a study spot" done={stage !== "study"} current={stage === "study"}>
        {stage !== "study" && selectedStudy ? (
          <div className="so-answer">
            <p className="so-summary">{selectedStudy.name} · {formatDistance(distanceMeters(request.originLat!, request.originLng!, selectedStudy.latitude, selectedStudy.longitude))}</p>
            <button type="button" className="so-btn so-btn--text" onClick={() => goTo("study")}>Change<span className="sr-only">: study spot</span></button>
          </div>
        ) : (
        <>
        {loading && <p role="status" className="so-summary"><StarLoader />Finding study spots near you…</p>}
        {needsOrigin && (
          <div className="so-actions">
            <p className="so-summary" style={{ flexBasis: "100%" }}>This day has no starting location, so there&apos;s nowhere to search from yet.</p>
            <button type="button" className="so-btn so-btn--sm" onClick={onChangeDetails}>Add where you&apos;ll start</button>
          </div>
        )}
        {error && <p role="alert" className="so-alert" style={{ margin: "14px 0 0", maxWidth: 720 }}>{error}</p>}
        {!loading && studyPlaces.length > 0 && (
          <>
            <p className="so-summary">
              Ranked for {preferences.transitMode}
              {preferences.maxCommuteMin !== null ? `, up to ${preferences.maxCommuteMin} min away` : ""}: libraries first, then study spaces and cafés.{" "}
              <Link href="/preferences" className="so-link">Change preferences</Link>
            </p>
            <div className="so-pick">
            <div className="so-places" role="radiogroup" aria-label="Study spots">
              {shownStudy.map((place, index) => {
                const style = categoryStyle(place.category);
                return (
                  <div key={place.placeId} className="so-place">
                    <label className="so-place__pick">
                      <input type="radio" name="study-spot" checked={selectedStudyId === place.placeId} onChange={() => { chooseStudy(place); setStudyDetails(true); }} />
                      <span className="so-place__icon so-place__num">{index + 1}</span>
                      <span className="so-place__text">
                        <b>{place.name}</b>
                        {index === 0 && <span className="so-chip so-chip--lime" style={{ marginLeft: 8 }}>Top pick</span>}
                        <small>{style.label} · {formatDistance(distanceMeters(request.originLat!, request.originLng!, place.latitude, place.longitude))}</small>
                        {place.address && <small>{place.address}</small>}
                      </span>
                    </label>
                    <a href={googleMapsUrl(place)} target="_blank" rel="noreferrer" className="so-place__map">
                      Google Maps<span className="sr-only">: {place.name} (opens in a new tab)</span>
                    </a>
                  </div>
                );
              })}
              {studyPlaces.length > SHOWN && (
                <button type="button" className="so-btn so-btn--ghost so-btn--sm" style={{ justifySelf: "start" }} onClick={() => setShowAllStudy((all) => !all)}>
                  {showAllStudy ? `Show the top ${SHOWN}` : `Show ${studyPlaces.length - SHOWN} more study spots`}
                </button>
              )}
            </div>
            <div className="so-pick__aside">
              <DistanceOrbit
                center={{ lat: request.originLat!, lng: request.originLng! }}
                centerName="your starting point"
                centerKind="start"
                selectedId={selectedStudyId}
                openId={studyDetails ? selectedStudyId : null}
                onSelect={clickStudyOrb}
                points={shownStudy.map((place) => ({ id: place.placeId, name: place.name, lat: place.latitude, lng: place.longitude }))}
              />
              {studyDetails && selectedStudy && (
                <PlaceDetails
                  place={selectedStudy}
                  detail={`${categoryStyle(selectedStudy.category).label} · ${formatDistance(distanceMeters(request.originLat!, request.originLng!, selectedStudy.latitude, selectedStudy.longitude))}`}
                  onClose={() => setStudyDetails(false)}
                />
              )}
            </div>
            </div>
            <p className="so-hint">
              The numbers on the orbit match the list; click one to see where it is. Places from{" "}
              <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="so-link">© OpenStreetMap contributors</a>.
              {unverified && " OpenStreetMap doesn't reliably list Wi-Fi, outlets, noise or dietary options, so those preferences aren't checked here."}
            </p>
            <div className="so-actions">
              <button type="button" className="so-btn so-btn--sm" disabled={!selectedStudy} onClick={() => goTo(request.wantsMeal ? "break" : "save")}>
                Continue
              </button>
            </div>
          </>
        )}
        </>
        )}
      </PlanetStep>

      {request.wantsMeal && stage !== "study" && selectedStudy && (
        <PlanetStep id={`${firstStepId}-break`} title={`Pick a ${mealWord}`} done={stage === "save"} current={stage === "break"}>
          {stage === "save" ? (
            <div className="so-answer">
              <p className="so-summary">{selectedMeal ? selectedMeal.name : "No break nearby"}</p>
              <button type="button" className="so-btn so-btn--text" onClick={() => goTo("break")}>Change<span className="sr-only">: break</span></button>
            </div>
          ) : mealLoading ? (
            <p role="status" className="so-summary"><StarLoader />Finding places near {selectedStudy.name}…</p>
          ) : error && eligibleMealPlaces.length === 0 ? (
            <>
              <p role="alert" className="so-alert" style={{ margin: "14px 0 0", maxWidth: 720 }}>{error}</p>
              <div className="so-actions">
                <button type="button" className="so-btn so-btn--sm" onClick={() => goTo("save")}>Continue without a break</button>
              </div>
            </>
          ) : eligibleMealPlaces.length === 0 ? (
            <>
              <p className="so-summary">Nothing within your {preferences.maxFoodWalkMin}-minute walk of {selectedStudy.name}. Your day will be saved without a break.</p>
              <div className="so-actions">
                <button type="button" className="so-btn so-btn--sm" onClick={() => goTo("save")}>Continue without a break</button>
              </div>
            </>
          ) : (
            <>
              <p className="so-summary">Within your {preferences.maxFoodWalkMin}-minute walk of {selectedStudy.name}, closest first.</p>
              <div className="so-pick">
                <div className="so-places" role="radiogroup" aria-label={`Places for your ${request.mealType ?? "meal"} break`}>
                  {eligibleMealPlaces.map((place, index) => (
                    <div key={place.placeId} className="so-place">
                      <label className="so-place__pick">
                        <input type="radio" name="meal-spot" checked={selectedMealId === place.placeId} onChange={() => { chooseMeal(place.placeId); setMealDetails(true); }} />
                        <span className="so-place__icon so-place__num">{index + 1}</span>
                        <span className="so-place__text">
                          <b>{place.name}</b>
                          <small>{formatDistance(distanceMeters(selectedStudy.latitude, selectedStudy.longitude, place.latitude, place.longitude))}</small>
                        </span>
                      </label>
                      <a href={googleMapsUrl(place)} target="_blank" rel="noreferrer" className="so-place__map">
                        Google Maps<span className="sr-only">: {place.name} (opens in a new tab)</span>
                      </a>
                    </div>
                  ))}
                </div>
                <div className="so-pick__aside">
                  <DistanceOrbit
                    center={{ lat: selectedStudy.latitude, lng: selectedStudy.longitude }}
                    centerName={selectedStudy.name}
                    selectedId={selectedMealId}
                    openId={mealDetails ? selectedMealId : null}
                    onSelect={clickMealOrb}
                    points={eligibleMealPlaces.map((place) => ({ id: place.placeId, name: place.name, lat: place.latitude, lng: place.longitude }))}
                  />
                  {mealDetails && selectedMeal && (
                    <PlaceDetails
                      place={selectedMeal}
                      detail={`${categoryStyle(selectedMeal.category).label} · ${formatDistance(distanceMeters(selectedStudy.latitude, selectedStudy.longitude, selectedMeal.latitude, selectedMeal.longitude))} from ${selectedStudy.name}`}
                      onClose={() => setMealDetails(false)}
                    />
                  )}
                </div>
              </div>
              <p className="so-hint">The numbers on the orbit match the list; click one to see where it is. North is up, and the rings show straight-line distance from {selectedStudy.name}. Opening hours and dietary fit aren&apos;t checked.</p>
              <div className="so-actions">
                <button type="button" className="so-btn so-btn--sm" disabled={!selectedMeal} onClick={() => goTo("save")}>Continue</button>
              </div>
            </>
          )}
        </PlanetStep>
      )}

      {stage === "save" && (
      <PlanetStep id={`${firstStepId}-save`} title="Save your day" done={savedItinerary !== null} current={!savedItinerary}>
        {savedItinerary ? (
          <>
            <p className="so-summary">Saved to My itineraries: {savedItinerary.totalStudyMin} min of study, about {savedItinerary.totalTransitMin} min of travel.</p>
            <ol className="so-day">
              {savedItinerary.items.map((item) => (
                <li key={item.id}>
                  <time>{formatTime(item.startTime)} – {formatTime(item.endTime)}</time>
                  <span>
                    <b>
                      {labelForType(item.itemType)}
                      {item.venue && (
                        <>
                          {", "}
                          <a href={googleMapsUrl(item.venue)} target="_blank" rel="noreferrer" className="so-link" style={{ fontSize: "inherit" }} aria-label={`${item.venue.name} on Google Maps (opens in a new tab)`}>
                            {item.venue.name}
                          </a>
                        </>
                      )}
                    </b>
                    {item.notes && <small>{item.notes}</small>}
                  </span>
                </li>
              ))}
            </ol>
            {estimationText && <p className="so-hint">{estimationText}</p>}
            <p className="so-hint">Travel times are estimates from straight-line distance and average speeds, not live routes or traffic.</p>
            <div className="so-actions">
              <Link href="/itineraries" className="so-btn so-btn--sm">Open My itineraries</Link>
              <button type="button" className="so-btn so-btn--ghost so-btn--sm" onClick={onStartOver}>Plan another day</button>
            </div>
          </>
        ) : (
          <>
            <p className="so-summary">
              {selectedStudy ? `${selectedStudy.name}${selectedMeal ? `, then ${selectedMeal.name}` : ""}` : "Pick a study spot to save your day."}
            </p>
            {error && <p role="alert" className="so-alert" style={{ margin: "14px 0 0", maxWidth: 720 }}>{error}</p>}
            <div className="so-actions">
              <button type="button" className="so-btn" onClick={saveDay} disabled={!selectedStudy || generating}>
                {generating ? "Saving your day…" : "Save my day"}
              </button>
            </div>
          </>
        )}
      </PlanetStep>
      )}
      {launching && typeof document !== "undefined" && createPortal(
        <div className="so-launch" role="status">
          <svg className="so-launch__star" viewBox="0 0 24 24" aria-hidden="true"><path d={STAR} /></svg>
          <p>Saved. Adding it to your orbit…</p>
        </div>,
        document.body,
      )}
    </>
  );
}
