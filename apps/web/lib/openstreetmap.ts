import type { DiscoverVenuesFilters } from "@project/domain";

const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
// Prefer Private.coffee. For U.S./North American searches, use the regional
// dresel.systems extract as a fallback. Avoid FOSSGIS here because it has been
// returning intermittent gateway/timeout errors during app searches.
const OVERPASS_URLS = [
  "https://overpass.private.coffee/api/interpreter",
  "https://ovp.dresel.systems/api-na/interpreter",
] as const;
const USER_AGENT = "StudyOrbit/1.0 (https://github.com/JasonH-1/StudyOrbit)";
const OVERPASS_TIMEOUT_MS = 8_000;
const PHOTON_TIMEOUT_MS = 4_000;
const OVERPASS_OUTPUT_LIMIT_FACTOR = 3;
const MAX_OVERPASS_OUTPUT = 80;

type Coordinates = { lat: number; lng: number };
type NominatimResult = { lat?: string; lon?: string };
type OverpassElement = {
  type?: string;
  id?: number;
  lat?: number;
  lon?: number;
  center?: { lat?: number; lon?: number };
  tags?: Record<string, string>;
};
type OverpassPayload = { elements?: OverpassElement[]; remark?: string };

type VenueType = NonNullable<DiscoverVenuesFilters["type"]>;

export type DiscoveredOpenStreetMapPlace = {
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

export class OpenStreetMapRequestError extends Error {
  readonly status: number;
  readonly service: "nominatim" | "photon" | "overpass";

  constructor(service: "nominatim" | "photon" | "overpass", status: number) {
    super(`${service} request failed with status ${status}.`);
    this.name = "OpenStreetMapRequestError";
    this.service = service;
    this.status = status;
  }
}

export class OpenStreetMapLocationError extends Error {
  constructor(location: string) {
    super(`We couldn't find "${location}". Try a city or neighborhood name.`);
    this.name = "OpenStreetMapLocationError";
  }
}

const geocodeCache = new Map<string, { coordinates: Coordinates; expiresAt: number }>();
let lastGeocodeStartedAt = 0;
let geocodeQueue: Promise<void> = Promise.resolve();

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type PhotonProperties = {
  name?: string;
  osm_key?: string;
  osm_value?: string;
  osm_type?: "N" | "W" | "R";
  osm_id?: number;
  housenumber?: string;
  street?: string;
  postcode?: string;
  city?: string;
  district?: string;
  state?: string;
  country?: string;
};
type PhotonFeature = {
  geometry?: { coordinates?: [number, number] };
  properties?: PhotonProperties;
};
type PhotonPayload = { features?: PhotonFeature[] };

const PHOTON_URL = "https://photon.komoot.io/api/";

async function geocodeWithNominatim(location: string): Promise<Coordinates> {
  const url = new URL(NOMINATIM_URL);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");
  url.searchParams.set("q", location);

  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": USER_AGENT,
    },
    cache: "no-store",
    signal: AbortSignal.timeout(7_000),
  });
  if (!response.ok) throw new OpenStreetMapRequestError("nominatim", response.status);

  const results = (await response.json()) as NominatimResult[];
  const lat = Number(results[0]?.lat);
  const lng = Number(results[0]?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new OpenStreetMapLocationError(location);
  }

  return { lat, lng };
}

async function geocodeWithPhoton(location: string): Promise<Coordinates> {
  const url = new URL(PHOTON_URL);
  url.searchParams.set("q", location);
  url.searchParams.set("limit", "1");

  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": USER_AGENT,
    },
    cache: "no-store",
    signal: AbortSignal.timeout(7_000),
  });
  if (!response.ok) throw new OpenStreetMapRequestError("photon", response.status);

  const payload = (await response.json()) as PhotonPayload;
  const coordinates = payload.features?.[0]?.geometry?.coordinates;
  const lng = coordinates?.[0];
  const lat = coordinates?.[1];
  if (typeof lat !== "number" || typeof lng !== "number" ||
      !Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new OpenStreetMapLocationError(location);
  }

  return { lat, lng };
}

async function geocodeLocation(location: string): Promise<Coordinates> {
  const key = location.trim().toLocaleLowerCase();
  const cached = geocodeCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.coordinates;

  const request = geocodeQueue.then(async () => {
    const secondCheck = geocodeCache.get(key);
    if (secondCheck && secondCheck.expiresAt > Date.now()) return secondCheck.coordinates;

    const wait = Math.max(0, 1_100 - (Date.now() - lastGeocodeStartedAt));
    if (wait > 0) await delay(wait);
    lastGeocodeStartedAt = Date.now();

    let coordinates: Coordinates;
    try {
      coordinates = await geocodeWithNominatim(location);
    } catch (nominatimError) {
      // Photon is a separate, free OSM-based geocoder. Use it only when
      // Nominatim is unavailable or has no matching result.
      try {
        coordinates = await geocodeWithPhoton(location);
      } catch (photonError) {
        if (photonError instanceof OpenStreetMapLocationError) {
          throw photonError;
        }
        if (nominatimError instanceof OpenStreetMapRequestError) {
          throw nominatimError;
        }
        throw photonError;
      }
    }

    geocodeCache.set(key, { coordinates, expiresAt: Date.now() + 24 * 60 * 60 * 1_000 });
    return coordinates;
  });

  geocodeQueue = request.then(() => undefined, () => undefined);
  return request;
}

function normalizeSearchText(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

function inferredVenueType(query?: string): VenueType | undefined {
  if (!query) return undefined;
  const normalized = normalizeSearchText(query);

  if (/^(coffee|coffee shop|coffee shops|coffeeshop|coffeeshops|cafe|cafes)$/.test(normalized)) {
    return "coffee_shop";
  }
  if (/^(library|libraries)$/.test(normalized)) return "library";
  if (/^(restaurant|restaurants|food)$/.test(normalized)) return "restaurant";
  if (/^(coworking|coworking space|coworking spaces|study room|study rooms|study space|study spaces)$/.test(normalized)) {
    return "study_room";
  }

  return undefined;
}

function safeNameFilter(query?: string) {
  if (!query || inferredVenueType(query)) return "";

  const cleaned = query
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
  if (!cleaned) return "";

  const escaped = cleaned.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return `["name"~"${escaped}",i]`;
}

function selectorsFor(type?: VenueType) {
  switch (type) {
    case "library":
      return ['["amenity"="library"]'];
    case "cafe":
      return ['["amenity"="cafe"]'];
    case "coffee_shop":
      // Coffee shops are commonly mapped as either amenity=cafe or shop=coffee.
      return ['["amenity"="cafe"]', '["shop"="coffee"]'];
    case "restaurant":
      return ['["amenity"="restaurant"]'];
    case "study_room":
      return ['["office"="coworking"]'];
    case "study_spot":
      return [
        '["amenity"="library"]',
        '["amenity"="cafe"]',
        '["shop"="coffee"]',
        '["office"="coworking"]',
      ];
    default:
      return [
        '["amenity"="library"]',
        '["amenity"="cafe"]',
        '["amenity"="restaurant"]',
        '["shop"="coffee"]',
        '["office"="coworking"]',
      ];
  }
}

function categoryFor(tags: Record<string, string>) {
  if (tags.amenity === "library") return "library";
  if (tags.amenity === "cafe") return "cafe";
  if (tags.amenity === "restaurant") return "restaurant";
  if (tags.shop === "coffee") return "coffee_shop";
  if (tags.office === "coworking") return "study_room";
  return "other";
}

function addressFor(tags: Record<string, string>) {
  if (tags["addr:full"]) return tags["addr:full"];
  const street = [tags["addr:housenumber"], tags["addr:street"]].filter(Boolean).join(" ");
  const locality = tags["addr:city"] || tags["addr:town"] || tags["addr:village"] || tags["addr:suburb"];
  const parts = [street, locality, tags["addr:state"], tags["addr:postcode"]].filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

function distanceInMeters(a: Coordinates, b: Coordinates) {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(b.lat - a.lat);
  const dLng = radians(b.lng - a.lng);
  const value =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

function normalizeElements(elements: OverpassElement[], center: Coordinates) {
  const seen = new Set<string>();
  return elements.flatMap((element): DiscoveredOpenStreetMapPlace[] => {
    if (!element.type || typeof element.id !== "number") return [];
    const tags = element.tags ?? {};
    const name = tags.name?.trim();
    const latitude = element.lat ?? element.center?.lat;
    const longitude = element.lon ?? element.center?.lon;
    if (!name || typeof latitude !== "number" || typeof longitude !== "number") return [];

    const placeId = `${element.type}/${element.id}`;
    if (seen.has(placeId)) return [];
    seen.add(placeId);

    const category = categoryFor(tags);
    const types = [tags.amenity, tags.shop, tags.office].filter(
      (value): value is string => typeof value === "string",
    );
    return [{
      placeId,
      name,
      address: addressFor(tags),
      latitude,
      longitude,
      category,
      types,
      openStreetMapUri: `https://www.openstreetmap.org/${element.type}/${element.id}`,
      source: "openstreetmap",
    }];
  }).sort((a, b) =>
    distanceInMeters(center, { lat: a.latitude, lng: a.longitude }) -
    distanceInMeters(center, { lat: b.latitude, lng: b.longitude }),
  );
}

function photonTagsFor(type?: VenueType) {
  switch (type) {
    case "library":
      return ["amenity:library"];
    case "cafe":
      return ["amenity:cafe"];
    case "coffee_shop":
      return ["amenity:cafe", "shop:coffee"];
    case "restaurant":
      return ["amenity:restaurant"];
    case "study_room":
      return ["office:coworking"];
    case "study_spot":
      return ["amenity:library", "amenity:cafe", "shop:coffee", "office:coworking"];
    default:
      return [
        "amenity:library",
        "amenity:cafe",
        "amenity:restaurant",
        "shop:coffee",
        "office:coworking",
      ];
  }
}

function photonCategory(properties: PhotonProperties) {
  if (properties.osm_key === "amenity" && properties.osm_value === "library") return "library";
  if (properties.osm_key === "amenity" && properties.osm_value === "cafe") return "cafe";
  if (properties.osm_key === "amenity" && properties.osm_value === "restaurant") return "restaurant";
  if (properties.osm_key === "shop" && properties.osm_value === "coffee") return "coffee_shop";
  if (properties.osm_key === "office" && properties.osm_value === "coworking") return "study_room";
  return null;
}

function photonOsmType(type?: PhotonProperties["osm_type"]) {
  switch (type) {
    case "N": return "node";
    case "W": return "way";
    case "R": return "relation";
    default: return null;
  }
}

function photonAddress(properties: PhotonProperties) {
  const street = [properties.housenumber, properties.street].filter(Boolean).join(" ");
  const parts = [
    street,
    properties.city || properties.district,
    properties.state,
    properties.postcode,
    properties.country,
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

function normalizePhotonFeatures(
  features: PhotonFeature[],
  center: Coordinates,
  radius: number,
  selectedType?: VenueType,
) {
  const allowedCategories = selectedType === "coffee_shop"
    ? ["cafe", "coffee_shop"]
    : selectedType === "study_spot"
      ? ["library", "cafe", "coffee_shop", "study_room"]
      : selectedType
        ? [selectedType]
        : undefined;
  const seen = new Set<string>();
  return features.flatMap((feature): DiscoveredOpenStreetMapPlace[] => {
    const properties = feature.properties;
    const coordinates = feature.geometry?.coordinates;
    const longitude = coordinates?.[0];
    const latitude = coordinates?.[1];
    const name = properties?.name?.trim();
    const osmType = photonOsmType(properties?.osm_type);
    const osmId = properties?.osm_id;
    const category = properties ? photonCategory(properties) : null;

    if (
      !properties ||
      !name ||
      !osmType ||
      typeof osmId !== "number" ||
      typeof latitude !== "number" ||
      typeof longitude !== "number" ||
      !category ||
      (allowedCategories && !allowedCategories.includes(category))
    ) {
      return [];
    }

    const placeId = `${osmType}/${osmId}`;
    if (seen.has(placeId)) return [];
    seen.add(placeId);

    const distance = distanceInMeters(center, { lat: latitude, lng: longitude });
    if (distance > radius) return [];

    return [{
      placeId,
      name,
      address: photonAddress(properties),
      latitude,
      longitude,
      category,
      types: properties.osm_value ? [properties.osm_value] : [category],
      openStreetMapUri: `https://www.openstreetmap.org/${osmType}/${osmId}`,
      source: "openstreetmap",
    }];
  }).sort((a, b) =>
    distanceInMeters(center, { lat: a.latitude, lng: a.longitude }) -
    distanceInMeters(center, { lat: b.latitude, lng: b.longitude }),
  );
}

function buildPhotonUrl(input: DiscoverVenuesFilters, center: Coordinates) {
  const inferredType = inferredVenueType(input.q);
  // An explicit category selection must take precedence over query inference.
  const effectiveType = input.type ?? inferredType;
  const filters = photonTagsFor(effectiveType);
  const isNameSearch = Boolean(input.q?.trim() && !inferredType);
  const url = isNameSearch
    ? new URL(PHOTON_URL)
    : new URL("/reverse", PHOTON_URL);

  url.searchParams.set("limit", String(Math.min(input.limit * 2, 40)));
  for (const filter of filters) url.searchParams.append("osm_tag", filter);

  if (isNameSearch) {
    const radiusKm = input.radius / 1000;
    const latDelta = input.radius / 111_320;
    const lngDelta = input.radius / (111_320 * Math.max(Math.cos((center.lat * Math.PI) / 180), 0.01));
    url.searchParams.set("q", input.q!.trim());
    url.searchParams.set("lat", String(center.lat));
    url.searchParams.set("lon", String(center.lng));
    url.searchParams.set("zoom", String(Math.max(1, Math.min(18, Math.round(18 - Math.log2(radiusKm / 0.25))))));
    url.searchParams.set("location_bias_scale", "0");
    url.searchParams.set(
      "bbox",
      [
        center.lng - lngDelta,
        Math.max(-90, center.lat - latDelta),
        center.lng + lngDelta,
        Math.min(90, center.lat + latDelta),
      ].join(","),
    );
  } else {
    url.searchParams.set("lat", String(center.lat));
    url.searchParams.set("lon", String(center.lng));
    url.searchParams.set("radius", String(Math.max(0.1, input.radius / 1000)));
  }

  return url;
}

async function searchPhotonNearby(
  input: DiscoverVenuesFilters,
  center: Coordinates,
): Promise<DiscoveredOpenStreetMapPlace[]> {
  const url = buildPhotonUrl(input, center);

  try {
    const response = await fetch(url, {
      headers: {
        Accept: "application/geo+json, application/json",
        "User-Agent": USER_AGENT,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(PHOTON_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new OpenStreetMapRequestError("photon", response.status);
    }

    const payload = (await response.json()) as PhotonPayload;
    return normalizePhotonFeatures(
      Array.isArray(payload.features) ? payload.features : [],
      center,
      input.radius,
      input.type ?? inferredVenueType(input.q),
    ).slice(0, input.limit);
  } catch (error) {
    if (
      error instanceof OpenStreetMapRequestError ||
      (error instanceof Error && error.name === "TimeoutError")
    ) {
      throw error;
    }
    throw new OpenStreetMapRequestError("photon", 502);
  }
}

function buildOverpassQuery(input: DiscoverVenuesFilters, center: Coordinates) {
  const inferredType = inferredVenueType(input.q);
  const effectiveType = input.type ?? inferredType;
  const nameFilter = safeNameFilter(input.q);
  const selectors = selectorsFor(effectiveType);
  // Fetch a small candidate pool, then sort by actual distance and apply the
  // user's requested limit locally. This avoids returning the whole radius.
  const outputLimit = Math.min(
    Math.max(input.limit * OVERPASS_OUTPUT_LIMIT_FACTOR, 40),
    MAX_OVERPASS_OUTPUT,
  );

  // around: alone is slow on the public servers past 1 km (5 km: 6-12 s). Tag
  // filters inside a bounding box first, then around: on that small set: ~1 s.
  // shortcut: the box does not wrap across longitude ±180, fine unless the app serves the Pacific dateline.
  const latDelta = input.radius / 111_320;
  const lngDelta = input.radius / (111_320 * Math.max(Math.cos((center.lat * Math.PI) / 180), 0.01));
  const bbox = [
    Math.max(-90, center.lat - latDelta),
    center.lng - lngDelta,
    Math.min(90, center.lat + latDelta),
    center.lng + lngDelta,
  ].join(",");

  return [
    `[out:json][timeout:10][maxsize:67108864][bbox:${bbox}];`,
    "(",
    ...selectors.flatMap((selector) => [
      `  node${selector}["name"]${nameFilter};`,
      `  way${selector}["name"]${nameFilter};`,
    ]),
    ")->.candidates;",
    "(",
    `  node.candidates(around:${input.radius},${center.lat},${center.lng});`,
    `  way.candidates(around:${input.radius},${center.lat},${center.lng});`,
    ");",
    `out tags center qt ${outputLimit};`,
  ].join("\n");
}

async function requestOverpass(query: string): Promise<OverpassPayload> {
  let lastError: Error | null = null;

  for (const endpoint of OVERPASS_URLS) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          "User-Agent": USER_AGENT,
        },
        body: new URLSearchParams({ data: query }).toString(),
        cache: "no-store",
        signal: AbortSignal.timeout(OVERPASS_TIMEOUT_MS),
      });

      if (!response.ok) {
        const error = new OpenStreetMapRequestError("overpass", response.status);
        // Fail over for temporary overloads. A 4xx other than 429 means the
        // query/request itself should be fixed rather than retried elsewhere.
        if (response.status === 429 || response.status >= 500) {
          lastError = error;
          continue;
        }
        throw error;
      }

      const payload = (await response.json()) as OverpassPayload;
      if (payload.remark && !Array.isArray(payload.elements)) {
        throw new OpenStreetMapRequestError("overpass", 504);
      }
      return payload;
    } catch (error) {
      if (error instanceof OpenStreetMapRequestError && error.status < 500 && error.status !== 429) {
        throw error;
      }
      lastError = error instanceof Error ? error : new Error("Unknown Overpass request failure");
    }
  }

  throw lastError ?? new Error("No OpenStreetMap search endpoint was available.");
}

export async function searchOpenStreetMap(
  input: DiscoverVenuesFilters,
): Promise<DiscoveredOpenStreetMapPlace[]> {
  const center = input.lat !== undefined && input.lng !== undefined
    ? { lat: input.lat, lng: input.lng }
    : await geocodeLocation(input.location!);

  const query = buildOverpassQuery(input, center);

  try {
    const payload = await requestOverpass(query);
    const places = normalizeElements(
      Array.isArray(payload.elements) ? payload.elements : [],
      center,
    ).slice(0, input.limit);

    if (places.length > 0) return places;
    // Photon can index nearby tagged POIs that the current Overpass extract
    // does not return, so use it as a secondary source for empty results too.
  } catch (error) {
    if (
      error instanceof OpenStreetMapRequestError &&
      error.status < 500 &&
      error.status !== 429
    ) {
      throw error;
    }
    // Continue with Photon when both Overpass instances are unavailable.
  }

  return searchPhotonNearby(input, center);
}
