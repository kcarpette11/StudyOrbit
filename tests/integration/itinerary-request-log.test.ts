import { beforeEach, describe, expect, it, vi } from "vitest";

const logged = vi.hoisted(() => ({
  calls: [] as Array<{ level: string; fields: Record<string, unknown>; msg: string }>,
}));

// Mock by path: @project/log is not linked at the repo root, only inside apps/web.
vi.mock("../../packages/log/src/index.ts", () => {
  const record = (level: string) => (fields: Record<string, unknown>, msg: string) =>
    logged.calls.push({ level, fields, msg });
  return { log: { info: record("info"), warn: record("warn"), error: record("error"), debug: record("debug") } };
});

vi.mock("@project/auth", () => ({ currentUserId: async () => null }));

const domain = vi.hoisted(() => ({ listItineraries: vi.fn() }));
vi.mock("@project/domain", () => ({
  CreateItinerary: { safeParse: vi.fn() },
  createItinerary: vi.fn(),
  listItineraries: domain.listItineraries,
}));

const route = await import("../../apps/web/app/api/itineraries/route");
const url = "http://localhost/api/itineraries";

describe("itinerary request log", () => {
  beforeEach(() => {
    logged.calls.length = 0;
    domain.listItineraries.mockReset();
  });

  it("logs route, method, status, and duration at info for a success", async () => {
    domain.listItineraries.mockResolvedValue([]);
    const response = await route.GET(new Request(url), undefined, async () => "owner");

    expect(response.status).toBe(200);
    expect(logged.calls).toHaveLength(1);
    expect(logged.calls[0]).toMatchObject({
      level: "info",
      msg: "Itinerary request completed",
      fields: { route: "/api/itineraries", method: "GET", status: 200 },
    });
    expect(logged.calls[0].fields.durationMs).toEqual(expect.any(Number));
  });

  it("logs a signed-out request at warn", async () => {
    const response = await route.POST(new Request(url, { method: "POST" }), undefined, async () => null);

    expect(response.status).toBe(401);
    expect(logged.calls[0]).toMatchObject({ level: "warn", fields: { method: "POST", status: 401 } });
  });

  it("logs a database failure at error without leaking it to the client", async () => {
    domain.listItineraries.mockRejectedValue(new Error("password authentication failed"));
    const response = await route.GET(new Request(url), undefined, async () => "owner");

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: { code: "SERVER_ERROR", message: "Something went wrong" } });
    expect(logged.calls[0]).toMatchObject({ level: "error", fields: { status: 500 } });
    expect(JSON.stringify(logged.calls[0].fields)).not.toContain("password");
  });
});
