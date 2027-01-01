import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

type PrismaClient = import("@project/db").PrismaClient;

const mockedAuth = vi.hoisted(() => ({
  userId: "owner",
}));

vi.mock("@project/auth", () => ({
  currentUserId: async () => mockedAuth.userId,
}));

let prisma: PrismaClient;
let collectionRoute: typeof import("../../apps/web/app/api/study-request/route");
let detailRoute: typeof import("../../apps/web/app/api/study-request/[requestId]/route");

const futureDate = (daysFromNow = 2) =>
  new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

const validInput = (overrides: Record<string, unknown> = {}) => ({
  planDate: futureDate(),
  windowStart: "09:00",
  windowEnd: "12:00",
  desiredStudyMin: 120,
  ...overrides,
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

async function createRequestAs(userId: string, input = validInput()) {
  mockedAuth.userId = userId;
  const response = await collectionRoute.POST(
    jsonRequest("http://localhost/api/study-request", "POST", input),
    undefined,
    async () => mockedAuth.userId,
  );
  expect(response.status).toBe(201);
  return (await response.json()).request;
}

beforeAll(async () => {
  process.env.PGLITE_DATA_DIR = "memory://";
  delete process.env.DATABASE_URL;

  const db = await import("@project/db");
  prisma = db.prisma;
  collectionRoute = await import("../../apps/web/app/api/study-request/route");
  detailRoute = await import("../../apps/web/app/api/study-request/[requestId]/route");
}, 30000);

beforeEach(async () => {
  await prisma.studyRequest.deleteMany();
  await prisma.user.deleteMany();
  mockedAuth.userId = "owner";
});

describe("Study Request routes", () => {
  it("resolves the identity helper for route handlers", async () => {
    const auth = await import("@project/auth");
    const { resolveUserId } = await import("../../apps/web/app/api/study-request/route-utils");

    expect(await auth.currentUserId()).toBe("owner");
    expect(await resolveUserId(async () => mockedAuth.userId)).toBe("owner");
  });

  it("creates a request for the authenticated user and returns it by ID", async () => {
    await createUser("owner");
    const response = await collectionRoute.POST(
      jsonRequest("http://localhost/api/study-request", "POST", validInput()),
      undefined,
      async () => mockedAuth.userId,
    );

    expect(response.status).toBe(201);
    const created = (await response.json()).request;
    expect(created.userId).toBe("owner");

    const detail = await detailRoute.GET(
      new Request(`http://localhost/api/study-request/${created.id}`),
      { params: Promise.resolve({ requestId: created.id }) },
      async () => mockedAuth.userId,
    );
    expect(detail.status).toBe(200);
    expect((await detail.json()).request.id).toBe(created.id);
  });

  it("lists only the current user's requests in plan order", async () => {
    await createUser("owner");
    await createUser("other");
    await createRequestAs("owner", validInput({ planDate: futureDate(3) }));
    await createRequestAs("owner", validInput({ planDate: futureDate(1) }));
    await createRequestAs("other");
    mockedAuth.userId = "owner";

    const response = await collectionRoute.GET(
      new Request("http://localhost/api/study-request"),
      undefined,
      async () => mockedAuth.userId,
    );
    const requests = (await response.json()).requests;

    expect(response.status).toBe(200);
    expect(requests).toHaveLength(2);
    expect(requests.every((request: { userId: string }) => request.userId === "owner")).toBe(true);
    expect(requests[0].planDate < requests[1].planDate).toBe(true);
  });

  it("returns 404 for a request owned by another user", async () => {
    await createUser("owner");
    await createUser("other");
    const foreignRequest = await createRequestAs("other");
    mockedAuth.userId = "owner";

    const response = await detailRoute.GET(
      new Request(`http://localhost/api/study-request/${foreignRequest.id}`),
      { params: Promise.resolve({ requestId: foreignRequest.id }) },
      async () => mockedAuth.userId,
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: { code: "NOT_FOUND", message: "Study request not found" },
    });
  });

  it("validates merged PATCH state and permits clearing optional fields", async () => {
    await createUser("owner");
    const created = await createRequestAs("owner");
    const context = { params: Promise.resolve({ requestId: created.id }) };

    const invalid = await detailRoute.PATCH(
      jsonRequest("http://localhost/api/study-request/id", "PATCH", { wantsMeal: true }),
      context,
      async () => mockedAuth.userId,
    );
    expect(invalid.status).toBe(400);

    const updated = await detailRoute.PATCH(
      jsonRequest("http://localhost/api/study-request/id", "PATCH", {
        wantsMeal: true,
        mealType: "lunch",
        originLat: 40,
        originLng: -73,
      }),
      context,
      async () => mockedAuth.userId,
    );
    expect(updated.status).toBe(200);

    const cleared = await detailRoute.PATCH(
      jsonRequest("http://localhost/api/study-request/id", "PATCH", {
        wantsMeal: false,
        mealType: null,
        originLat: null,
        originLng: null,
      }),
      context,
      async () => mockedAuth.userId,
    );
    expect(cleared.status).toBe(200);
    expect((await cleared.json()).request).toMatchObject({
      wantsMeal: false,
      mealType: null,
      originLat: null,
      originLng: null,
    });
  });

  it("returns 400 for invalid JSON, invalid input, and an empty patch", async () => {
    await createUser("owner");
    const invalidJson = await collectionRoute.POST(
      new Request("http://localhost/api/study-request", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "not json",
      }),
      undefined,
      async () => mockedAuth.userId,
    );
    expect(invalidJson.status).toBe(400);

    const invalidInput = await collectionRoute.POST(
      jsonRequest("http://localhost/api/study-request", "POST", validInput({ windowEnd: "08:00" })),
      undefined,
      async () => mockedAuth.userId,
    );
    expect(invalidInput.status).toBe(400);

    const created = await createRequestAs("owner");
    const emptyPatch = await detailRoute.PATCH(
      jsonRequest("http://localhost/api/study-request/id", "PATCH", {}),
      { params: Promise.resolve({ requestId: created.id }) },
      async () => mockedAuth.userId,
    );
    expect(emptyPatch.status).toBe(400);
  });

  it("returns 401 when the identity helper has no user", async () => {
    mockedAuth.userId = "";

    const response = await collectionRoute.GET(
      new Request("http://localhost/api/study-request"),
      undefined,
      async () => "",
    );

    expect(response.status).toBe(401);
    expect((await response.json()).error.code).toBe("UNAUTHENTICATED");
  });

  it("returns the generic 500 envelope when a query fails", async () => {
    const failure = vi.spyOn(prisma.studyRequest, "findMany").mockRejectedValueOnce(new Error("private detail"));

    const response = await collectionRoute.GET(
      new Request("http://localhost/api/study-request"),
      undefined,
      async () => mockedAuth.userId,
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: { code: "SERVER_ERROR", message: "Something went wrong" },
    });
    failure.mockRestore();
  });

  it("handles parallel requests correctly across multiple users and operations", async () => {
    await createUser("user-1");
    await createUser("user-2");

    const user1Inputs = [
      validInput({ desiredStudyMin: 60, windowStart: "08:00", windowEnd: "09:30" }),
      validInput({ desiredStudyMin: 90, windowStart: "10:00", windowEnd: "12:00" }),
      validInput({ desiredStudyMin: 120, windowStart: "13:00", windowEnd: "16:00" }),
    ];
    const user2Inputs = [
      validInput({ desiredStudyMin: 45, windowStart: "09:00", windowEnd: "10:00" }),
      validInput({ desiredStudyMin: 60, windowStart: "14:00", windowEnd: "15:30" }),
    ];

    const createPromises = [
      ...user1Inputs.map((input) =>
        collectionRoute.POST(
          jsonRequest("http://localhost/api/study-request", "POST", input),
          undefined,
          async () => "user-1",
        ),
      ),
      ...user2Inputs.map((input) =>
        collectionRoute.POST(
          jsonRequest("http://localhost/api/study-request", "POST", input),
          undefined,
          async () => "user-2",
        ),
      ),
    ];

    const createResponses = await Promise.all(createPromises);
    for (const res of createResponses) {
      expect(res.status).toBe(201);
    }

    const createdRequests = await Promise.all(createResponses.map((r) => r.json()));
    const user1Ids = createdRequests.slice(0, 3).map((r: { request: { id: string } }) => r.request.id);
    const user2Ids = createdRequests.slice(3).map((r: { request: { id: string } }) => r.request.id);

    const allIds = new Set([...user1Ids, ...user2Ids]);
    expect(allIds.size).toBe(5);

    const readPromises = [
      collectionRoute.GET(
        new Request("http://localhost/api/study-request"),
        undefined,
        async () => "user-1",
      ),
      collectionRoute.GET(
        new Request("http://localhost/api/study-request"),
        undefined,
        async () => "user-2",
      ),
      detailRoute.GET(
        new Request(`http://localhost/api/study-request/${user1Ids[0]}`),
        { params: Promise.resolve({ requestId: user1Ids[0] }) },
        async () => "user-1",
      ),
      detailRoute.GET(
        new Request(`http://localhost/api/study-request/${user2Ids[0]}`),
        { params: Promise.resolve({ requestId: user2Ids[0] }) },
        async () => "user-1",
      ),
      detailRoute.GET(
        new Request(`http://localhost/api/study-request/${user1Ids[1]}`),
        { params: Promise.resolve({ requestId: user1Ids[1] }) },
        async () => "user-2",
      ),
    ];

    const [u1ListRes, u2ListRes, u1DetailRes, cross1Res, cross2Res] = await Promise.all(readPromises);

    expect(u1ListRes.status).toBe(200);
    const u1List = (await u1ListRes.json()).requests;
    expect(u1List).toHaveLength(3);
    expect(u1List.every((r: { userId: string }) => r.userId === "user-1")).toBe(true);

    expect(u2ListRes.status).toBe(200);
    const u2List = (await u2ListRes.json()).requests;
    expect(u2List).toHaveLength(2);
    expect(u2List.every((r: { userId: string }) => r.userId === "user-2")).toBe(true);

    expect(u1DetailRes.status).toBe(200);
    expect((await u1DetailRes.json()).request.id).toBe(user1Ids[0]);

    expect(cross1Res.status).toBe(404);
    expect(cross2Res.status).toBe(404);

    const patchPromises = [
      detailRoute.PATCH(
        jsonRequest(`http://localhost/api/study-request/${user1Ids[0]}`, "PATCH", { desiredStudyMin: 75 }),
        { params: Promise.resolve({ requestId: user1Ids[0] }) },
        async () => "user-1",
      ),
      detailRoute.PATCH(
        jsonRequest(`http://localhost/api/study-request/${user2Ids[0]}`, "PATCH", { desiredStudyMin: 50 }),
        { params: Promise.resolve({ requestId: user2Ids[0] }) },
        async () => "user-2",
      ),
      detailRoute.PATCH(
        jsonRequest(`http://localhost/api/study-request/${user1Ids[1]}`, "PATCH", { desiredStudyMin: 30 }),
        { params: Promise.resolve({ requestId: user1Ids[1] }) },
        async () => "user-2",
      ),
    ];

    const [patch1Res, patch2Res, foreignPatchRes] = await Promise.all(patchPromises);
    expect(patch1Res.status).toBe(200);
    expect((await patch1Res.json()).request.desiredStudyMin).toBe(75);

    expect(patch2Res.status).toBe(200);
    expect((await patch2Res.json()).request.desiredStudyMin).toBe(50);

    expect(foreignPatchRes.status).toBe(404);
  });
});