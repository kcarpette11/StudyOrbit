"use client";

import { useState, type FormEvent } from "react";
import { CategoryIcon, categoryStyle } from "./orbit/categories";
import { centroid, distanceMeters, formatMeters, type LatLng } from "./orbit/geo";
import { googleMapsUrl } from "./orbit/maps";
import { PlaceRadar } from "./orbit/PlaceRadar";
import { StarLoader } from "./orbit/StarLoader";
import "./orbit/so-app.css";
import "./explore.css";

type DiscoveredPlace = {
  placeId: string;
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  category: string;
  types: string[];
  openStreetMapUri: string;
  source: "openstreetmap";
};

type SearchDraft = {
  q: string;
  location: string;
  type: string;
  radius: string;
};

type Coordinates = { lat: number; lng: number };

const INITIAL_DRAFT: SearchDraft = {
  q: "",
  location: "",
  type: "",
  radius: "5000",
};

const VENUE_TYPES = [
  { value: "library", label: "Libraries" },
  { value: "cafe", label: "Cafés" },
  { value: "coffee_shop", label: "Coffee shops" },
  { value: "study_room", label: "Coworking and study spaces" },
  { value: "restaurant", label: "Restaurants" },
] as const;

const RADII = [
  { value: "1000", label: "Within 1 km" },
  { value: "3000", label: "Within 3 km" },
  { value: "5000", label: "Within 5 km" },
  { value: "10000", label: "Within 10 km" },
] as const;

function humanize(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function VenueCard({ place, number, distance }: { place: DiscoveredPlace; number: number; distance: number | null }) {
  const style = categoryStyle(place.category);
  // Google's documented directions link: https://developers.google.com/maps/documentation/urls/get-started
  const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${place.latitude},${place.longitude}`)}`;
  const extraTypes = place.types.slice(0, 3).filter((type) => type !== place.category && type !== "point_of_interest");

  return (
    <article className="so-venue">
      <div className="so-venue__top">
        <span aria-hidden="true" className="so-venue__num" style={{ background: style.dot, color: style.dotText }}>
          {number}
        </span>
        <div className="so-venue__text">
          <h3>{place.name}</h3>
          <small>
            {humanize(place.category)}
            {distance !== null ? ` · ${formatMeters(distance)}` : ""}
          </small>
          <small>{place.address || "Address not provided"}</small>
        </div>
        <span className="so-venue__icon">
          <CategoryIcon category={place.category} size={18} />
        </span>
      </div>

      {extraTypes.length > 0 && (
        <div className="so-venue__tags">
          {extraTypes.map((type) => (
            <span key={type} className="so-chip">{humanize(type)}</span>
          ))}
        </div>
      )}

      <div className="so-venue__foot">
        <a href={googleMapsUrl(place)} target="_blank" rel="noreferrer" className="so-link" aria-label={`${place.name} on Google Maps (opens in a new tab)`}>
          Google Maps
        </a>
        <a href={directionsUrl} target="_blank" rel="noreferrer" className="so-btn so-btn--ghost so-btn--sm" aria-label={`Directions to ${place.name} (opens in a new tab)`}>
          Directions <span aria-hidden="true">↗</span>
        </a>
      </div>
    </article>
  );
}

export function ExploreVenues() {
  const [draft, setDraft] = useState<SearchDraft>(INITIAL_DRAFT);
  const [coordinates, setCoordinates] = useState<Coordinates | null>(null);
  const [places, setPlaces] = useState<DiscoveredPlace[]>([]);
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [lastSearch, setLastSearch] = useState("");
  // Where and how wide the last search was, for the radar.
  const [searchMeta, setSearchMeta] = useState<{ center: LatLng | null; radius: number } | null>(null);

  async function runSearch(query: string) {
    setLastSearch(query);
    const params = new URLSearchParams(query);
    const lat = Number(params.get("lat"));
    const lng = Number(params.get("lng"));
    setSearchMeta({
      center: params.has("lat") && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null,
      radius: Number(params.get("radius")) || 5000,
    });
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`/api/venues/discover?${query}`, {
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
      const body = (await response.json().catch(() => null)) as
        | { places?: DiscoveredPlace[]; error?: { message?: string } }
        | null;

      if (!response.ok) {
        throw new Error(
          body?.error?.message ??
            (response.status === 401
              ? "Your session may have expired. Sign in again to discover study spots."
              : `We couldn't load study spots (error ${response.status}).`),
        );
      }

      if (!body || !Array.isArray(body.places)) {
        throw new Error("The server returned an unexpected response. Please try again.");
      }

      setPlaces(body.places);
      setHasSearched(true);
    } catch (cause) {
      setPlaces([]);
      setHasSearched(true);
      setError(
        cause instanceof Error
          ? cause.message
          : "Something went wrong while searching for study spots.",
      );
    } finally {
      setLoading(false);
    }
  }

  function buildSearchQuery(
    searchDraft: SearchDraft,
    selectedCoordinates: Coordinates | null,
  ) {
    const location = searchDraft.location.trim();
    if (!selectedCoordinates && !location) {
      setError("Share your current location or enter a city/neighborhood first.");
      return null;
    }

    const params = new URLSearchParams({
      radius: searchDraft.radius,
      limit: "20",
    });
    if (searchDraft.q.trim()) params.set("q", searchDraft.q.trim());
    if (searchDraft.type) params.set("type", searchDraft.type);

    if (selectedCoordinates) {
      params.set("lat", String(selectedCoordinates.lat));
      params.set("lng", String(selectedCoordinates.lng));
    } else {
      params.set("location", location);
    }

    return params.toString();
  }

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = buildSearchQuery(draft, coordinates);
    if (query) await runSearch(query);
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      setError("Location access isn't available in this browser. Enter a city or neighborhood instead.");
      return;
    }

    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const current = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        };
        setCoordinates(current);
        setDraft((previous) => ({ ...previous, location: "" }));
        setLocating(false);
        const query = buildSearchQuery({ ...draft, location: "" }, current);
        if (query) void runSearch(query);
      },
      (positionError) => {
        setLocating(false);
        if (positionError.code === positionError.PERMISSION_DENIED) {
          setError("Location permission was denied. Enter a city or neighborhood to search instead.");
        } else if (positionError.code === positionError.TIMEOUT) {
          setError("We couldn't determine your location in time. Please try again or enter a place manually.");
        } else {
          setError("We couldn't determine your location. Enter a city or neighborhood to search instead.");
        }
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    );
  }

  function clearSearch() {
    setDraft(INITIAL_DRAFT);
    setCoordinates(null);
    setPlaces([]);
    setError(null);
    setHasSearched(false);
    setLastSearch("");
    setSearchMeta(null);
  }

  const radarCenter: LatLng | null = searchMeta?.center
    ?? centroid(places.map((place) => ({ lat: place.latitude, lng: place.longitude })));
  const centerIsUser = Boolean(searchMeta?.center);
  const searchActive = Boolean(hasSearched || coordinates || draft.location || draft.q || draft.type);

  return (
    <div className="so-app so-explore">
      <header className="so-explore__head">
        <h1>Explore study spots</h1>
        <p>Libraries, cafés, coffee shops and study spaces near you, from OpenStreetMap.</p>
      </header>

      <form onSubmit={handleSearch} className="so-card so-explore__search">
        <div className="so-explore__fields">
          <div className="so-explore__where">
            <label htmlFor="venue-location" className="so-field">City or neighborhood</label>
            <div className="so-explore__loc">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 21s7-6.1 7-11.5a7 7 0 0 0-14 0C5 14.9 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" />
              </svg>
              <input
                id="venue-location"
                type="text"
                maxLength={120}
                value={draft.location}
                onChange={(event) => {
                  setDraft((current) => ({ ...current, location: event.target.value }));
                  setCoordinates(null);
                }}
                placeholder={coordinates ? "Using your current location" : "Enter a city or neighborhood"}
              />
              <button type="button" onClick={useMyLocation} disabled={locating || loading} className="so-btn so-btn--ghost so-btn--sm">
                {locating ? "Finding you…" : coordinates ? "Location on ✓" : "Use my location"}
              </button>
            </div>
          </div>

          <label className="so-field so-explore__q">
            Search for a place or type of spot
            <input
              type="search"
              maxLength={80}
              value={draft.q}
              onChange={(event) => setDraft((current) => ({ ...current, q: event.target.value }))}
              placeholder="Example: Central Library"
              className="so-input"
            />
          </label>

          <label className="so-field so-explore__radius">
            Search radius
            <select value={draft.radius} onChange={(event) => setDraft((current) => ({ ...current, radius: event.target.value }))} className="so-input">
              {RADII.map((radius) => (
                <option key={radius.value} value={radius.value}>{radius.label}</option>
              ))}
            </select>
          </label>

          <button type="submit" disabled={loading || locating} className="so-btn so-explore__go">
            {loading ? "Searching…" : "Search study spots"}
          </button>
        </div>

        <div className="so-pills" role="group" aria-label="Place type">
          {[{ value: "", label: "All types" }, ...VENUE_TYPES].map((type) => (
            <button
              key={type.value || "all"}
              type="button"
              aria-pressed={draft.type === type.value}
              onClick={() => setDraft((current) => ({ ...current, type: type.value }))}
            >
              {type.label}
            </button>
          ))}
          {searchActive && (
            <button type="button" onClick={clearSearch} className="so-btn so-btn--text" style={{ marginLeft: "auto" }}>
              Clear search
            </button>
          )}
        </div>
        <p className="so-hint">Your browser asks before sharing your location. Wi-Fi, outlets and quietness may not be mapped.</p>
      </form>

      <section aria-live="polite" aria-busy={loading} className="so-explore__results">
        <div className="so-card__head">
          <h2 className="so-label">Study spots</h2>
          {!loading && !error && hasSearched && (
            <p className="so-card__note">{places.length} {places.length === 1 ? "place" : "places"} found</p>
          )}
        </div>

        {loading ? (
          <p role="status" className="so-summary" aria-label="Loading study spots"><StarLoader />Finding study spots…</p>
        ) : error ? (
          <div role="alert" className="so-card so-explore__empty">
            <h3>We couldn&apos;t load the study spots.</h3>
            <p>{error}</p>
            {lastSearch && (
              <button type="button" onClick={() => void runSearch(lastSearch)} className="so-btn so-btn--sm">
                Try again
              </button>
            )}
          </div>
        ) : !hasSearched ? (
          <div className="so-card so-explore__empty">
            <h3>Ready to find your next study spot?</h3>
            <p>Enter a city or neighborhood, or use your current location to discover nearby places.</p>
          </div>
        ) : places.length === 0 ? (
          <div className="so-card so-explore__empty">
            <h3>No places found for that search.</h3>
            <p>Try a larger search radius, a different location, or a broader search phrase.</p>
            <button type="button" onClick={clearSearch} className="so-btn so-btn--ghost so-btn--sm">Clear search</button>
          </div>
        ) : (
          <>
            <div className="so-explore__grid">
              {radarCenter && (
                <div className="so-card so-explore__radar">
                  <PlaceRadar
                    center={radarCenter}
                    centerIsUser={centerIsUser}
                    radiusMeters={searchMeta?.radius ?? Number(draft.radius)}
                    places={places.map((place) => ({
                      id: place.placeId,
                      name: place.name,
                      category: place.category,
                      lat: place.latitude,
                      lng: place.longitude,
                    }))}
                  />
                </div>
              )}
              <div className="so-explore__cards">
                {places.map((place, index) => (
                  <VenueCard
                    key={place.placeId}
                    place={place}
                    number={index + 1}
                    distance={searchMeta?.center ? distanceMeters(searchMeta.center, { lat: place.latitude, lng: place.longitude }) : null}
                  />
                ))}
              </div>
            </div>
            <p className="so-hint" style={{ textAlign: "center" }}>
              ©{" "}
              <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" translate="no" className="so-link">
                OpenStreetMap contributors
              </a>
            </p>
          </>
        )}
      </section>
    </div>
  );
}
