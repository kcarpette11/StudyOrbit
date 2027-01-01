
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

type PrismaClient = import("@project/db").PrismaClient;

const mockedAuth = vi.hoisted(() => ({
  userId: "owner",
}));

vi.mock("@project/auth", () => ({
  currentUserId: async () => mockedAuth.userId,
}));

let prisma: PrismaClient;
let studyRequestRoute: typeof import("../../apps/web/app/api/study-request/route");
let itineraryRoute: typeof import("../../apps/web/app/api/itineraries/route");
let itineraryDetailRoute: typeof import("../../apps/web/app/api/itineraries/[id]/route");
let itineraryGenerateRoute: typeof import("../../apps/web/app/api/itineraries/[id]/generate/route");

const futureDate = () =>
  new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

const validRequestInput = () => ({
  planDate: futureDate(),
  windowStart: "09:00",
  windowEnd: "12:00",
  desiredStudyMin: 120,
});

const jsonRequest = (url: string, method: string, body: unknown) =>
  new Request(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

async function createUser(id: string) {
  await prisma.user.create({
    data: { id, email: `${id}@example.test`, name: id },
  });
}

async function createStudyRequestAs(userId: string) {
  const response = await studyRequestRoute.POST(
    jsonRequest(
      "http://localhost/api/study-request",
      "POST",
      validRequestInput(),
    ),
    undefined,
    async () => userId,
  );

  expect(response.status).toBe(201);
  return (await response.json()).request;
}

async function createItineraryAs(userId: string, requestId: string) {
  return itineraryRoute.POST(
    jsonRequest(
      "http://localhost/api/itineraries",
      "POST",
      { requestId },
    ),
    undefined,
    async () => userId,
  );
}

beforeAll(async () => {
  process.env.PGLITE_DATA_DIR = "memory://";
  delete process.env.DATABASE_URL;

  const db = await import("@project/db");
  prisma = db.prisma;

  studyRequestRoute = await import(
    "../../apps/web/app/api/study-request/route"
  );
  itineraryRoute = await import(
    "../../apps/web/app/api/itineraries/route"
  );
  itineraryDetailRoute = await import(
    "../../apps/web/app/api/itineraries/[id]/route"
  );
  itineraryGenerateRoute = await import(
    "../../apps/web/app/api/itineraries/[id]/generate/route"
  );
}, 30000);

beforeEach(async () => {
  await prisma.studyRequest.deleteMany();
  await prisma.user.deleteMany();
  mockedAuth.userId = "owner";
});

describe("Itinerary routes", () => {
  it("creates a draft itinerary from the user's study request", async () => {
    await createUser("owner");
    const request = await createStudyRequestAs("owner");

    const response = await createItineraryAs("owner", request.id);
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.itinerary).toMatchObject({
      requestId: request.id,
      userId: "owner",
      status: "draft",
      totalStudyMin: 0,
      totalTransitMin: 0,
      items: [],
    });
    expect(body.itinerary.planDate).toBeTruthy();
  });

  it("lists only the current user's itineraries", async () => {
    await createUser("owner");
    await createUser("other");

    const ownerRequest = await createStudyRequestAs("owner");
    const otherRequest = await createStudyRequestAs("other");

    expect(
      (await createItineraryAs("owner", ownerRequest.id)).status,
    ).toBe(201);
    expect(
      (await createItineraryAs("other", otherRequest.id)).status,
    ).toBe(201);

    const response = await itineraryRoute.GET(
      new Request("http://localhost/api/itineraries"),
      undefined,
      async () => "owner",
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.itineraries).toHaveLength(1);
    expect(body.itineraries[0].userId).toBe("owner");
    expect(body.itineraries[0].requestId).toBe(ownerRequest.id);
  });

  it("retrieves an owned itinerary by ID", async () => {
    await createUser("owner");
    const request = await createStudyRequestAs("owner");
    const createdResponse = await createItineraryAs("owner", request.id);
    const { itinerary } = await createdResponse.json();

    const response = await itineraryDetailRoute.GET(
      new Request(`http://localhost/api/itineraries/${itinerary.id}`),
      { params: Promise.resolve({ id: itinerary.id }) },
      async () => "owner",
    );

    expect(response.status).toBe(200);
    expect((await response.json()).itinerary.id).toBe(itinerary.id);
  });

  it("does not allow creating an itinerary from another user's request", async () => {
    await createUser("owner");
    await createUser("other");

    const foreignRequest = await createStudyRequestAs("other");
    const response = await createItineraryAs("owner", foreignRequest.id);

    expect(response.status).toBe(404);
    expect((await response.json()).error.code).toBe("NOT_FOUND");
  });

  it("rejects duplicate itineraries for the same study request", async () => {
    await createUser("owner");
    const request = await createStudyRequestAs("owner");

    const first = await createItineraryAs("owner", request.id);
    const second = await createItineraryAs("owner", request.id);

    expect(first.status).toBe(201);
    expect(second.status).toBe(409);
    expect((await second.json()).error.code).toBe("CONFLICT");
  });

  it("generates and persists a study itinerary with travel, buffers, and a meal", async () => {
    await createUser("owner");
    const requestResponse = await studyRequestRoute.POST(
      jsonRequest("http://localhost/api/study-request", "POST", {
        ...validRequestInput(),
        windowEnd: "15:00",
        desiredStudyMin: 120,
        originLat: 42.9136,
        originLng: -83.705,
        wantsMeal: true,
        mealType: "lunch",
      }),
      undefined,
      async () => "owner",
    );
    expect(requestResponse.status).toBe(201);
    const request = (await requestResponse.json()).request;
    const draftResponse = await createItineraryAs("owner", request.id);
    const { itinerary } = await draftResponse.json();

    await prisma.userPreference.create({
      data: {
        userId: "owner",
        transitMode: "walk",
        maxFoodWalkMin: 15,
        bufferMin: 5,
      },
    });

    const response = await itineraryGenerateRoute.POST(
      jsonRequest(`http://localhost/api/itineraries/${itinerary.id}/generate`, "POST", {
        studySpot: {
          placeId: "node/123",
          name: "Central Study Library",
          address: "123 Main Street, Flint",
          latitude: 42.9137,
          longitude: -83.7051,
          category: "library",
        },
        mealSpot: {
          placeId: "node/456",
          name: "Downtown Cafe",
          address: "12 Main Street, Flint",
          latitude: 42.914,
          longitude: -83.7052,
          category: "restaurant",
        },
      }),
      { params: Promise.resolve({ id: itinerary.id }) },
      async () => "owner",
    );

    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.itinerary.totalStudyMin).toBe(120);
    expect(body.itinerary.totalTransitMin).toBeGreaterThan(0);
    expect(body.itinerary.items.map((item: { itemType: string }) => item.itemType)).toEqual([
      "transit", "buffer", "study", "transit", "buffer", "meal", "transit", "buffer", "study",
    ]);
    expect(body.itinerary.items[0].startTime).toBeTruthy();
    expect(body.itinerary.items[5].venue.name).toBe("Downtown Cafe");
    expect(body.estimates.estimationMethod).toContain("straight-line");
    const saved = await prisma.itineraryItem.findMany({
      where: { itineraryId: itinerary.id },
      orderBy: { sequence: "asc" },
    });
    expect(saved).toHaveLength(9);
    expect(await prisma.venue.count()).toBe(2);
  });

  it("does not allow generating another user's itinerary", async () => {
    await createUser("owner");
    await createUser("other");
    const request = await createStudyRequestAs("other");
    const draft = await createItineraryAs("other", request.id);
    const { itinerary } = await draft.json();

    const response = await itineraryGenerateRoute.POST(
      jsonRequest(`http://localhost/api/itineraries/${itinerary.id}/generate`, "POST", {
        studySpot: {
          placeId: "node/123",
          name: "Central Study Library",
          address: null,
          latitude: 42.9137,
          longitude: -83.7051,
          category: "library",
        },
        mealSpot: null,
      }),
      { params: Promise.resolve({ id: itinerary.id }) },
      async () => "owner",
    );

    expect(response.status).toBe(404);
    expect((await response.json()).error.code).toBe("NOT_FOUND");
  });

  it("returns the same 404 for another user's itinerary and an unknown ID", async () => {
    await createUser("owner");
    await createUser("other");

    const request = await createStudyRequestAs("owner");
    const createdResponse = await createItineraryAs("owner", request.id);
    expect(createdResponse.status).toBe(201);
    const { itinerary } = await createdResponse.json();

    const getDetailAs = (id: string, userId: string) =>
      itineraryDetailRoute.GET(
        new Request(`http://localhost/api/itineraries/${id}`),
        { params: Promise.resolve({ id }) },
        async () => userId,
      );

    const owned = await getDetailAs(itinerary.id, "owner");
    expect(owned.status).toBe(200);
    expect((await owned.json()).itinerary.id).toBe(itinerary.id);

    const foreign = await getDetailAs(itinerary.id, "other");
    const missing = await getDetailAs("missing-itinerary", "other");
    expect(foreign.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(await foreign.json()).toEqual(await missing.json());
  });

  it("allows an owner to delete their itinerary", async () => {
    await createUser("owner");
    const request = await createStudyRequestAs("owner");
    const created = await createItineraryAs("owner", request.id);
    const { itinerary } = await created.json();

    const response = await itineraryDetailRoute.DELETE(
      new Request(`http://localhost/api/itineraries/${itinerary.id}`, { method: "DELETE" }),
      { params: Promise.resolve({ id: itinerary.id }) },
      async () => "owner",
    );

    expect(response.status).toBe(200);
    expect((await response.json()).success).toBe(true);
    expect(await prisma.itinerary.findUnique({ where: { id: itinerary.id } })).toBeNull();
  });

  it("does not allow deleting another user's itinerary", async () => {
    await createUser("owner");
    await createUser("other");
    const request = await createStudyRequestAs("other");
    const created = await createItineraryAs("other", request.id);
    const { itinerary } = await created.json();

    const response = await itineraryDetailRoute.DELETE(
      new Request(`http://localhost/api/itineraries/${itinerary.id}`, { method: "DELETE" }),
      { params: Promise.resolve({ id: itinerary.id }) },
      async () => "owner",
    );

    expect(response.status).toBe(404);
    expect((await response.json()).error.code).toBe("NOT_FOUND");
    expect(await prisma.itinerary.findUnique({ where: { id: itinerary.id } })).not.toBeNull();
  });

  it("rejects invalid input and unauthenticated requests", async () => {
    await createUser("owner");

    const invalid = await itineraryRoute.POST(
      jsonRequest("http://localhost/api/itineraries", "POST", {
        requestId: "request-123",
        userId: "other",
      }),
      undefined,
      async () => "owner",
    );

    expect(invalid.status).toBe(400);
    expect((await invalid.json()).error.code).toBe("VALIDATION");

    const unauthenticated = await itineraryRoute.GET(
      new Request("http://localhost/api/itineraries"),
      undefined,
      async () => "",
    );

    expect(unauthenticated.status).toBe(401);
    expect((await unauthenticated.json()).error.code).toBe(
      "UNAUTHENTICATED",
    );
  });
});
