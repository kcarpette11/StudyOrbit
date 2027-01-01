import { describe, it, expect, beforeAll, vi } from "vitest";

// The preferences route asks @project/auth who is signed in; tests set it here.
// Mocked by path: the repo root does not depend on @project/auth, so the bare
// name would not resolve to the module the route loads.
const signedIn = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("../../packages/auth/src/index.ts", () => ({ currentUserId: async () => signedIn.userId }));

// Preferences and venues: schema rejections and queries against a real
// Postgres engine (PGlite, in memory — no server needed).
// Run with: pnpm test:integration
// Each `it` matches a row in the Examples table of the spec for that domain:
// docs/specs/{preferences,venues}/.

type Domain = typeof import("@project/domain");
type PrismaClient = import("@project/db").PrismaClient;
let d: Domain;
let prisma: PrismaClient;
let route: typeof import("../../apps/web/app/api/preferences/route");

// The message a route would send for this input, or null if it is valid.
// Mirrors `parsed.error.issues[0].message` in the route handlers.
const firstMessage = (schema: { safeParse: (v: unknown) => any }, input: unknown) => {
  const parsed = schema.safeParse(input);
  return parsed.success ? null : parsed.error.issues[0].message;
};

// A valid preferences body; tests change one field at a time from here.
const prefs = {
  maxCommuteMin: 30,
  maxFoodWalkMin: 10,
  transitMode: "transit",
  needsWifi: true,
  needsOutlets: false,
  maxNoiseLevel: "quiet",
  dietaryTags: ["vegetarian", "halal"],
  bufferMin: 5,
};

// Three venues that differ in the ways the filters care about:
//   library — study only, wifi + outlets, silent
//   cafe    — study + food, wifi only, moderate
//   diner   — food only, no study profile
const library = {
  externalPlaceId: "place-library",
  name: "Cohen Library",
  venueType: "library",
  lat: 40.8198,
  lng: -73.9493,
  isStudySpot: true,
  studyProfile: { hasWifi: true, hasOutlets: true, noiseLevel: "silent" },
};
const cafe = {
  externalPlaceId: "place-cafe",
  name: "Amsterdam Cafe",
  venueType: "cafe",
  lat: 40.82,
  lng: -73.95,
  isStudySpot: true,
  isFoodSpot: true,
  studyProfile: { hasWifi: true, hasOutlets: false, noiseLevel: "moderate" },
};
const diner = {
  externalPlaceId: "place-diner",
  name: "Broadway Diner",
  venueType: "restaurant",
  lat: 40.821,
  lng: -73.951,
  isFoodSpot: true,
};

beforeAll(async () => {
  // Must be set before @project/db is imported: it picks the test database.
  process.env.PGLITE_DATA_DIR = "memory://";
  delete process.env.DATABASE_URL;
  prisma = (await import("@project/db")).prisma;
  d = await import("@project/domain");
  route = await import("../../apps/web/app/api/preferences/route");
}, 30000);

// ---- /api/preferences ------------------------------------------------------
describe("preferences", () => {
  // Users are created by POST /api/me, not by this code. Make the ones the
  // tests need directly.
  beforeAll(async () => {
    for (const id of ["user-c", "user-d"]) {
      await prisma.user.create({ data: { id, email: `${id}@test.invalid`, name: id } });
    }
  });

  it("returns defaults without writing when nothing is saved", async () => {
    expect(await d.getPreferences("user-c")).toEqual(d.DEFAULT_PREFERENCES);
    expect(await prisma.userPreference.count({ where: { userId: "user-c" } })).toBe(0);
  });

  it("refuses to save for a user with no profile, and creates no user", async () => {
    expect(await d.savePreferences("no-profile", d.SavePreferences.parse(prefs))).toBeNull();
    expect(await prisma.user.count({ where: { id: "no-profile" } })).toBe(0);
    expect(await prisma.userPreference.count({ where: { userId: "no-profile" } })).toBe(0);
  });

  it("saves on the first call, then replaces on the second", async () => {
    const saved = await d.savePreferences("user-c", d.SavePreferences.parse(prefs));
    expect(saved).toEqual({ ...prefs, dietaryTags: ["halal", "vegetarian"] });

    await d.savePreferences(
      "user-c",
      d.SavePreferences.parse({ ...prefs, maxCommuteMin: null, dietaryTags: [] })
    );
    const again = await d.getPreferences("user-c");
    expect(again.maxCommuteMin).toBeNull();
    expect(again.dietaryTags).toEqual([]);
    expect(await prisma.userPreference.count({ where: { userId: "user-c" } })).toBe(1);
  });

  it("keeps each user's preferences separate", async () => {
    await d.savePreferences("user-d", d.SavePreferences.parse({ ...prefs, transitMode: "bike" }));
    expect((await d.getPreferences("user-c")).transitMode).toBe("transit");
    expect((await d.getPreferences("user-d")).transitMode).toBe("bike");
  });

  it("rejects out-of-range and missing values with a human message", () => {
    expect(firstMessage(d.SavePreferences, { ...prefs, maxCommuteMin: 500 })).toBe(
      "Max commute can't be more than 180 minutes."
    );
    expect(firstMessage(d.SavePreferences, { ...prefs, maxCommuteMin: 180 })).toBeNull();
    expect(firstMessage(d.SavePreferences, { ...prefs, bufferMin: null })).toBe(
      "Transit buffer must be a number of minutes."
    );
    expect(firstMessage(d.SavePreferences, { ...prefs, transitMode: "teleport" })).toBe(
      "Transit mode must be walk, transit, bike, or drive."
    );
    expect(firstMessage(d.SavePreferences, { ...prefs, dietaryTags: ["carnivore"] })).toBe(
      "Dietary tags must be from: vegetarian, vegan, halal, kosher, gluten_free."
    );
    const { needsWifi: _omit, ...rest } = prefs;
    expect(firstMessage(d.SavePreferences, rest)).toBe("needsWifi is required.");
  });
});

// ---- /api/preferences, two users, through the route ------------------------
// A must only see and change A's row, whatever B id A puts in the request.
// B's row is compared whole (id and updatedAt included) after every attempt.
describe("preferences: user A never reaches user B", () => {
  const put = (body: unknown, query = "") =>
    route.PUT(
      new Request(`http://localhost/api/preferences${query}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      })
    );
  const rowOf = (userId: string) => prisma.userPreference.findUnique({ where: { userId } });
  const prefsA = { ...prefs, transitMode: "walk", dietaryTags: ["vegan"] };
  const prefsB = { ...prefs, transitMode: "drive", maxNoiseLevel: "loud", dietaryTags: ["kosher"] };
  let rowB: Awaited<ReturnType<typeof rowOf>>;

  beforeAll(async () => {
    for (const id of ["user-a", "user-b"]) {
      await prisma.user.create({ data: { id, email: `${id}@test.invalid`, name: id } });
    }
    signedIn.userId = "user-b";
    expect((await put(prefsB)).status).toBe(200);
    signedIn.userId = "user-a";
    expect((await put(prefsA)).status).toBe(200);
    rowB = await rowOf("user-b");
    expect(rowB?.transitMode).toBe("drive");
  });

  it("A's GET returns A's preferences, not B's", async () => {
    signedIn.userId = "user-a";
    const res = await route.GET(); // takes no request: no query or header can pick the user
    expect(res.status).toBe(200);
    expect((await res.json()).preferences).toEqual(d.SavePreferences.parse(prefsA));
  });

  it("A's PUT changes only A's row, even when it names B", async () => {
    signedIn.userId = "user-a";
    const attempts: [Record<string, unknown>, string][] = [
      [{ userId: "user-b" }, ""], // B's user id as a body field
      [{ id: rowB!.id }, ""], // B's row id as a body field
      [{}, "?userId=user-b"], // B's user id in the query
    ];
    for (const [i, [extra, query]] of attempts.entries()) {
      const bufferMin = 20 + i;
      const res = await put({ ...prefsA, ...extra, bufferMin }, query);
      expect(res.status).toBe(200);
      expect((await res.json()).preferences).toEqual(d.SavePreferences.parse({ ...prefsA, bufferMin }));
      expect((await rowOf("user-a"))?.bufferMin).toBe(bufferMin);
      expect(await rowOf("user-b")).toEqual(rowB);
    }
    expect(await prisma.userPreference.count({ where: { userId: { in: ["user-a", "user-b"] } } })).toBe(2);
  });

  it("a signed-in user with no profile who names B gets 404, and B is untouched", async () => {
    signedIn.userId = "user-no-profile";
    const res = await put({ ...prefs, userId: "user-b", id: rowB!.id }, "?userId=user-b");
    expect(res.status).toBe(404);
    expect((await res.json()).error.code).toBe("NOT_FOUND");
    expect(await prisma.userPreference.count({ where: { userId: "user-no-profile" } })).toBe(0);
    expect(await rowOf("user-b")).toEqual(rowB);
  });

  it("no session is 401 and reads nothing", async () => {
    signedIn.userId = null;
    expect((await route.GET()).status).toBe(401);
    expect((await put(prefsA)).status).toBe(401);
  });

  it("B still reads exactly what B saved", async () => {
    signedIn.userId = "user-b";
    expect((await (await route.GET()).json()).preferences).toEqual(d.SavePreferences.parse(prefsB));
    expect(await rowOf("user-b")).toEqual(rowB);
  });
});

// ---- /api/venues -----------------------------------------------------------
// These tests run in order and share data: the first one creates the venues.
describe("venues", () => {
  const names = (vs: { name: string }[]) => vs.map((v) => v.name);
  const list = (query: Record<string, string> = {}) => d.listVenues(d.ListVenuesQuery.parse(query));

  it("creates venues, with a study profile when given", async () => {
    const created = await d.createVenue(d.CreateVenue.parse(library));
    await d.createVenue(d.CreateVenue.parse(cafe));
    await d.createVenue(d.CreateVenue.parse(diner));
    expect(created.studyProfile).toMatchObject({ hasWifi: true, noiseLevel: "silent", allowsLaptops: true });
    expect((await d.getVenue(created.id))?.name).toBe("Cohen Library");
  });

  it("refuses a duplicate externalPlaceId and writes nothing", async () => {
    await expect(d.createVenue(d.CreateVenue.parse(library))).rejects.toThrow();
    expect(await prisma.venue.count({ where: { externalPlaceId: "place-library" } })).toBe(1);
  });

  it("returns null for an unknown id", async () => {
    expect(await d.getVenue("nope")).toBeNull();
  });

  it("lists by name and filters", async () => {
    expect(names(await list())).toEqual(["Amsterdam Cafe", "Broadway Diner", "Cohen Library"]);
    expect(names(await list({ study: "true" }))).toEqual(["Amsterdam Cafe", "Cohen Library"]);
    expect(names(await list({ food: "true" }))).toEqual(["Amsterdam Cafe", "Broadway Diner"]);
    expect(names(await list({ type: "library" }))).toEqual(["Cohen Library"]);
    expect(names(await list({ outlets: "true" }))).toEqual(["Cohen Library"]);
    expect(names(await list({ maxNoise: "quiet" }))).toEqual(["Cohen Library"]);
    expect(names(await list({ maxNoise: "moderate" }))).toEqual(["Amsterdam Cafe", "Cohen Library"]);
    expect(names(await list({ q: "DINER" }))).toEqual(["Broadway Diner"]);
    expect(names(await list({ limit: "1" }))).toEqual(["Amsterdam Cafe"]);
  });

  it("rejects bad venues and bad filters", () => {
    expect(firstMessage(d.CreateVenue, { ...diner, isFoodSpot: false })).toBe(
      "A venue must be a study spot, a food spot, or both."
    );
    expect(firstMessage(d.CreateVenue, { ...diner, studyProfile: { hasWifi: true } })).toBe(
      "Only a study spot can have a study profile."
    );
    expect(firstMessage(d.CreateVenue, { ...library, lat: 123 })).toBe(
      "Latitude must be between -90 and 90."
    );
    expect(firstMessage(d.ListVenuesQuery, { wifi: "yes" })).toBe("wifi must be true or false.");
    expect(firstMessage(d.ListVenuesQuery, { limit: "500" })).toBe("Limit must be between 1 and 100.");
  });
});