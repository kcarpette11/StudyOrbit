import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// These tests pass an identity resolver directly to the route handlers.
vi.mock("@project/auth", () => ({
  currentUserId: async () => null,
}));

type PrismaClient = import("@project/db").PrismaClient;
let prisma: PrismaClient;
let studyRequestRoute: typeof import("../../apps/web/app/api/study-request/route");
let itineraryRoute: typeof import("../../apps/web/app/api/itineraries/route");
let generateRoute: typeof import("../../apps/web/app/api/itineraries/[id]/generate/route");

const jsonRequest = (url: string, body: unknown) =>
  new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

async function createUser(id: string) {
  await prisma.user.create({
    data: { id, email: `${id}@example.test`, name: id },
  });
}

async function createRequest(userId: string, wantsMeal = true) {
  const response = await studyRequestRoute.POST(
    jsonRequest("http://localhost/api/study-request", {
      planDate: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
      windowStart: "09:00",
      windowEnd: "13:00",
      desiredStudyMin: 120,
      originLat: 42.9136,
      originLng: -83.705,
      wantsMeal,
      mealType: wantsMeal ? "lunch" : undefined,
    }),
    undefined,
    async () => userId,
  );
  expect(response.status).toBe(201);
  return (await response.json()).request;
}

async function createDraft(userId: string, requestId: string) {
  const response = await itineraryRoute.POST(
    jsonRequest("http://localhost/api/itineraries", { requestId }),
    undefined,
    async () => userId,
  );
  expect(response.status).toBe(201);
  return (await response.json()).itinerary;
}

const studySpot = {
  placeId: "node/1001",
  name: "Community Library",
  address: "1 Main Street, Flint",
  latitude: 42.9137,
  longitude: -83.7051,
  category: "library",
};
const mealSpot = {
  placeId: "node/1002",
  name: "Lunch Cafe",
  address: "2 Main Street, Flint",
  latitude: 42.914,
  longitude: -83.7053,
  category: "restaurant",
};

beforeAll(async () => {
  process.env.PGLITE_DATA_DIR = "memory://";
  delete process.env.DATABASE_URL;
  const db = await import("@project/db");
  prisma = db.prisma;
  studyRequestRoute = await import("../../apps/web/app/api/study-request/route");
  itineraryRoute = await import("../../apps/web/app/api/itineraries/route");
  generateRoute = await import("../../apps/web/app/api/itineraries/[id]/generate/route");
}, 30000);

beforeEach(async () => {
  await prisma.itineraryItem.deleteMany();
  await prisma.itinerary.deleteMany();
  await prisma.studyRequest.deleteMany();
  await prisma.venue.deleteMany();
  await prisma.userPreference.deleteMany();
  await prisma.user.deleteMany();
});

describe("POST /api/itineraries/:id/generate", () => {
  it("generates and persists study, meal, travel, and buffer blocks for the owner", async () => {
    await createUser("owner");
    const request = await createRequest("owner", true);
    const itinerary = await createDraft("owner", request.id);

    const response = await generateRoute.POST(
      jsonRequest(`http://localhost/api/itineraries/${itinerary.id}/generate`, {
        studySpot,
        mealSpot,
      }),
      { params: Promise.resolve({ id: itinerary.id }) },
      async () => "owner",
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(itinerary.status).toBe("draft");
    expect(body.itinerary.status).toBe("confirmed");
    expect(body.itinerary.totalStudyMin).toBe(120);
    expect(body.itinerary.items.map((item: { itemType: string }) => item.itemType)).toEqual([
      "transit", "study", "transit", "meal", "transit", "study",
    ]);
    expect(body.itinerary.items.every((item: { startTime: string; endTime: string }) =>
      new Date(item.endTime).getTime() > new Date(item.startTime).getTime(),
    )).toBe(true);
    expect(body.itinerary.items[1].venue.name).toBe("Community Library");
    expect(body.itinerary.items[3].venue.name).toBe("Lunch Cafe");
    expect(body.estimates.mode).toBe("walk");

    const persisted = await prisma.itinerary.findUnique({
      where: { id: itinerary.id },
      include: { items: { orderBy: { sequence: "asc" } } },
    });
    expect(persisted?.items).toHaveLength(6);
    expect(persisted?.status).toBe("confirmed");
    expect(await prisma.venue.count()).toBe(2);
  });

  it("rejects generation for an itinerary owned by another user", async () => {
    await createUser("owner");
    await createUser("other");
    const request = await createRequest("other", false);
    const itinerary = await createDraft("other", request.id);

    const response = await generateRoute.POST(
      jsonRequest(`http://localhost/api/itineraries/${itinerary.id}/generate`, { studySpot }),
      { params: Promise.resolve({ id: itinerary.id }) },
      async () => "owner",
    );

    expect(response.status).toBe(404);
    expect((await response.json()).error.code).toBe("NOT_FOUND");
  });

  it("rejects a plan that violates the user's commute limit", async () => {
    await createUser("owner");
    await prisma.userPreference.create({
      data: { userId: "owner", maxCommuteMin: 5 },
    });
    const request = await createRequest("owner", false);
    const itinerary = await createDraft("owner", request.id);

    const response = await generateRoute.POST(
      jsonRequest(`http://localhost/api/itineraries/${itinerary.id}/generate`, {
        studySpot: { ...studySpot, latitude: 43.1, longitude: -83.9 },
      }),
      { params: Promise.resolve({ id: itinerary.id }) },
      async () => "owner",
    );

    expect(response.status).toBe(400);
    expect((await response.json()).error.message).toContain("above your 5-minute commute preference");
    expect(await prisma.itineraryItem.count({ where: { itineraryId: itinerary.id } })).toBe(0);
  });

  it("requires a starting location and rejects malformed place identifiers", async () => {
    await createUser("owner");
    const request = await createRequest("owner", false);
    await prisma.studyRequest.update({
      where: { id: request.id },
      data: { originLat: null, originLng: null },
    });
    const itinerary = await createDraft("owner", request.id);

    const missingOrigin = await generateRoute.POST(
      jsonRequest(`http://localhost/api/itineraries/${itinerary.id}/generate`, { studySpot }),
      { params: Promise.resolve({ id: itinerary.id }) },
      async () => "owner",
    );
    expect(missingOrigin.status).toBe(400);
    expect((await missingOrigin.json()).error.message).toContain("starting location");

    const malformedPlace = await generateRoute.POST(
      jsonRequest(`http://localhost/api/itineraries/${itinerary.id}/generate`, {
        studySpot: { ...studySpot, placeId: "not-an-osm-id" },
      }),
      { params: Promise.resolve({ id: itinerary.id }) },
      async () => "owner",
    );
    expect(malformedPlace.status).toBe(400);
  });
});
