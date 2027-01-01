import { describe, it, expect, vi, beforeEach } from "vitest";

// Auth gate, both sides: every protected API route answers a request with no
// session with 401 UNAUTHENTICATED, in the standard error shape, and never
// reaches the domain layer (no query runs, no protected data leaves). The same
// route called with a session gets through to its domain call.
// Spec: docs/specs/auth.md — "signed-out API calls get 401".

// Each describe block sets what currentUserId() resolves to: null is what
// Auth.js gives a request without a valid session cookie.
// Mocked through the workspace alias configured in Vitest.
const auth = vi.hoisted(() => ({
  currentUserId: vi.fn<() => Promise<string | null>>(),
}));
vi.mock("@project/auth", () => auth);
const openStreetMap = vi.hoisted(() => ({ searchOpenStreetMap: vi.fn(async () => []) }));
vi.mock("@/lib/openstreetmap", () => ({
  searchOpenStreetMap: openStreetMap.searchOpenStreetMap,
  OpenStreetMapLocationError: class extends Error {},
  OpenStreetMapRequestError: class extends Error { status = 500; },
}));

// Every domain export the routes import is a spy. If a route skipped its
// identity check, it would call one of these and the test would see it.
vi.mock("@project/domain", () => {
  const query = () => vi.fn(async () => ({}));
  const schema = () => ({ safeParse: vi.fn(() => ({ success: true, data: { anything: "here" } })) });
  return {
    CreateItinerary: schema(),
    CreateStudyRequest: schema(),
    CreateUser: schema(),
    CreateVenue: schema(),
    DiscoverVenuesQuery: schema(),
    GenerateItineraryInput: schema(),
    ListVenuesQuery: schema(),
    SavePreferences: schema(),
    UpdateStudyRequest: schema(),
    createItinerary: query(),
    createMe: query(),
    createStudyRequest: query(),
    createVenue: query(),
    deleteItinerary: query(),
    deleteStudyRequest: query(),
    findItinerary: query(),
    findStudyRequest: query(),
    getMe: query(),
    getPreferences: query(),
    getVenue: query(),
    generateItinerary: query(),
    listItineraries: query(),
    listStudyRequests: query(),
    listVenues: query(),
    savePreferences: query(),
    updateStudyRequest: query(),
  };
});

const me = await import("@/app/api/me/route");
const preferences = await import("@/app/api/preferences/route");
const venues = await import("@/app/api/venues/route");
const venue = await import("@/app/api/venues/[id]/route");
const itineraries = await import("@/app/api/itineraries/route");
const itinerary = await import("@/app/api/itineraries/[id]/route");
const itineraryGenerate = await import("@/app/api/itineraries/[id]/generate/route");
const venueDiscovery = await import("@/app/api/venues/discover/route");
const studyRequests = await import("@/app/api/study-request/route");
const studyRequest = await import("@/app/api/study-request/[requestId]/route");
const domain = await import("@project/domain");

const url = "http://localhost/api";
const jsonBody = (method: string) =>
  new Request(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ anything: "here" }),
  });
const get = () => new Request(url);
const params = <T extends object>(p: T) => ({ params: Promise.resolve(p) });

// [label, call] — one row per protected method.
const cases: [string, () => Promise<Response>][] = [
  ["GET /api/me", () => me.GET()],
  ["POST /api/me", () => me.POST(jsonBody("POST"))],
  ["GET /api/preferences", () => preferences.GET()],
  ["PUT /api/preferences", () => preferences.PUT(jsonBody("PUT"))],
  ["GET /api/venues", () => venues.GET(get())],
  ["POST /api/venues", () => venues.POST(jsonBody("POST"))],
  ["GET /api/venues/:id", () => venue.GET(get(), params({ id: "v1" }))],
  ["GET /api/venues/discover", () => venueDiscovery.GET(new Request(`${url}/venues/discover?location=Brooklyn`))],
  ["GET /api/itineraries", () => itineraries.GET(get(), {})],
  ["POST /api/itineraries", () => itineraries.POST(jsonBody("POST"), {})],
  ["GET /api/itineraries/:id", () => itinerary.GET(get(), params({ id: "i1" }))],
  ["DELETE /api/itineraries/:id", () => itinerary.DELETE(get(), params({ id: "i1" }))],
  ["POST /api/itineraries/:id/generate", () => itineraryGenerate.POST(jsonBody("POST"), params({ id: "i1" }))],
  ["GET /api/study-request", () => studyRequests.GET(get(), {})],
  ["POST /api/study-request", () => studyRequests.POST(jsonBody("POST"), {})],
  ["GET /api/study-request/:id", () => studyRequest.GET(get(), params({ requestId: "r1" }))],
  ["PATCH /api/study-request/:id", () => studyRequest.PATCH(jsonBody("PATCH"), params({ requestId: "r1" }))],
  ["DELETE /api/study-request/:id", () => studyRequest.DELETE(get(), params({ requestId: "r1" }))],
];

describe("protected routes without a session", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.currentUserId.mockResolvedValue(null);
  });

  it.each(cases)("%s → 401 UNAUTHENTICATED, no domain call", async (_label, call) => {
    const res = await call();

    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body).toEqual({ error: { code: "UNAUTHENTICATED", message: expect.any(String) } });

    // Nothing protected was touched: no query ran, no body was validated.
    expect(openStreetMap.searchOpenStreetMap).not.toHaveBeenCalled();
    for (const [name, value] of Object.entries(domain)) {
      const spy = typeof value === "function" ? value : (value as { safeParse: unknown }).safeParse;
      expect(spy, `${name} was called without a session`).not.toHaveBeenCalled();
    }
  });
});

// [label, call, expected status, domain function it must reach, user-scoped?]
// Venue queries are a shared catalog, so they aren't passed the user id.
const USER = "user-1";
const signedIn: [string, () => Promise<Response>, number, keyof typeof domain | "searchOpenStreetMap", boolean][] = [
  ["GET /api/me", () => me.GET(), 200, "getMe", true],
  ["POST /api/me", () => me.POST(jsonBody("POST")), 201, "createMe", true],
  ["GET /api/preferences", () => preferences.GET(), 200, "getPreferences", true],
  ["PUT /api/preferences", () => preferences.PUT(jsonBody("PUT")), 200, "savePreferences", true],
  ["GET /api/venues", () => venues.GET(get()), 200, "listVenues", false],
  ["POST /api/venues", () => venues.POST(jsonBody("POST")), 201, "createVenue", false],
  ["GET /api/venues/:id", () => venue.GET(get(), params({ id: "v1" })), 200, "getVenue", false],
  ["GET /api/venues/discover", () => venueDiscovery.GET(new Request(`${url}/venues/discover?location=Brooklyn`)), 200, "searchOpenStreetMap", false],
  ["GET /api/itineraries", () => itineraries.GET(get(), {}), 200, "listItineraries", true],
  ["POST /api/itineraries", () => itineraries.POST(jsonBody("POST"), {}), 201, "createItinerary", true],
  ["GET /api/itineraries/:id", () => itinerary.GET(get(), params({ id: "i1" })), 200, "findItinerary", true],
  ["DELETE /api/itineraries/:id", () => itinerary.DELETE(get(), params({ id: "i1" })), 200, "deleteItinerary", true],
  ["POST /api/itineraries/:id/generate", () => itineraryGenerate.POST(new Request(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ studySpot: { placeId: "node/1", name: "Library", address: null, latitude: 40.7, longitude: -73.9, category: "library" } }) }), params({ id: "i1" })), 200, "generateItinerary", true],
  ["GET /api/study-request", () => studyRequests.GET(get(), {}), 200, "listStudyRequests", true],
  ["POST /api/study-request", () => studyRequests.POST(jsonBody("POST"), {}), 201, "createStudyRequest", true],
  ["GET /api/study-request/:id", () => studyRequest.GET(get(), params({ requestId: "r1" })), 200, "findStudyRequest", true],
  ["PATCH /api/study-request/:id", () => studyRequest.PATCH(jsonBody("PATCH"), params({ requestId: "r1" })), 200, "updateStudyRequest", true],
  ["DELETE /api/study-request/:id", () => studyRequest.DELETE(get(), params({ requestId: "r1" })), 204, "deleteStudyRequest", true],
];

describe("protected routes with a session", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.currentUserId.mockResolvedValue(USER);
  });

  it.each(signedIn)("%s → gets through to its domain call", async (_label, call, status, fn, userScoped) => {
    const res = await call();

    expect(res.status).toBe(status);
    const spy = fn === "searchOpenStreetMap"
      ? openStreetMap.searchOpenStreetMap
      : domain[fn] as unknown as ReturnType<typeof vi.fn>;
    expect(spy).toHaveBeenCalledOnce();
    if (userScoped) expect(spy.mock.calls[0][0]).toBe(USER);
  });
});

describe("venue discovery with a session", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.currentUserId.mockResolvedValue(USER);
  });
  it("reaches OpenStreetMap only after authentication", async () => {
    const res = await venueDiscovery.GET(new Request(`${url}/venues/discover?location=Brooklyn`));
    expect(res.status).toBe(200);
    expect(openStreetMap.searchOpenStreetMap).toHaveBeenCalledOnce();
  });
});
