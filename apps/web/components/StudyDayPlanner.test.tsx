import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StudyDayPlanner } from "./StudyDayPlanner";

// Saving a day hands off to Home through the router.
const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const TODAY = "2026-11-26";

const SAVED_REQUEST = {
  id: "request-1",
  planDate: `${TODAY}T00:00:00.000Z`,
  windowStart: "1970-01-01T09:00:00.000Z",
  windowEnd: "1970-01-01T13:00:00.000Z",
  desiredStudyMin: 120,
  wantsMeal: false,
  mealType: null,
  originLat: 40.672,
  originLng: -73.968,
};

const LIBRARY = {
  placeId: "lib", name: "Central Library", address: null, latitude: 40.6725, longitude: -73.9685,
  category: "library", openStreetMapUri: "https://www.openstreetmap.org/node/lib",
};

type Call = { method: string; url: string; body: unknown };

function mockApi(options: { existingDraft?: boolean } = {}) {
  const calls: Call[] = [];
  let stored = { ...SAVED_REQUEST };
  const drafts = options.existingDraft ? [{ id: "itinerary-1", requestId: "request-1" }] : [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, url, body });

    if (url === "/api/study-request" && method === "POST") {
      stored = { ...SAVED_REQUEST, ...body };
      return Response.json({ request: stored }, { status: 201 });
    }
    if (url === "/api/study-request/request-1" && method === "PATCH") {
      stored = { ...stored, ...body };
      return Response.json({ request: stored });
    }
    if (url === "/api/study-request/request-1" && method === "GET") return Response.json({ request: stored });
    if (url === "/api/itineraries" && method === "POST") {
      if (drafts.some((draft) => draft.requestId === body.requestId)) {
        return Response.json({ error: { code: "CONFLICT", message: "A draft already exists." } }, { status: 409 });
      }
      drafts.push({ id: "itinerary-1", requestId: body.requestId });
      return Response.json({ itinerary: drafts[drafts.length - 1] }, { status: 201 });
    }
    if (url === "/api/itineraries" && method === "GET") return Response.json({ itineraries: drafts });
    if (url === "/api/preferences") return Response.json({ preferences: null });
    if (url.startsWith("/api/venues/discover")) return Response.json({ places: url.includes("type=study_spot") ? [LIBRARY] : [] });
    throw new Error(`Unexpected request: ${method} ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { fetchMock, calls };
}

function stubLocation() {
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: { getCurrentPosition: (success: PositionCallback) => success({ coords: { latitude: 40.672, longitude: -73.968 } } as GeolocationPosition) },
  });
}

const heading = (name: string | RegExp) => screen.queryByRole("heading", { level: 2, name });

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("StudyDayPlanner", () => {
  it("opens on When alone, and each Continue adds the next step", async () => {
    const user = userEvent.setup();
    const { fetchMock } = mockApi();
    render(<StudyDayPlanner today={TODAY} />);

    expect(heading("When")).toBeTruthy();
    expect(heading("How long do you want to study?")).toBeNull();
    expect(screen.queryByText(/saved requests/i)).toBeNull();

    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(heading("How long do you want to study?")).toBeTruthy();
    expect(screen.getByText("Thu, Nov 26 · 9:00 AM – 1:00 PM")).toBeTruthy();
    expect(heading("Where you'll start")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps When open until the end time is after the start", async () => {
    const user = userEvent.setup();
    mockApi();
    render(<StudyDayPlanner today={TODAY} />);
    fireEvent.change(screen.getByLabelText("End time"), { target: { value: "08:00" } });
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("alert").textContent).toBe("The end time must be later than the start time.");
    expect(heading("How long do you want to study?")).toBeNull();
  });

  it("rejects a study duration that does not fit in the time window", async () => {
    const user = userEvent.setup();
    mockApi();
    render(<StudyDayPlanner today={TODAY} />);
    await user.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(screen.getByLabelText("Or enter minutes"), { target: { value: "300" } });
    expect(screen.getByText("Longer than your 4 h window")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("alert").textContent).toBe("Your study duration must fit inside the selected time window.");
    expect(heading("Where you'll start")).toBeNull();
  });

  it("needs a starting location before it asks about breaks", async () => {
    const user = userEvent.setup();
    mockApi();
    render(<StudyDayPlanner today={TODAY} />);
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("alert").textContent).toContain("Add where you'll start");
    expect(heading(/Breaks/)).toBeNull();
  });

  it("saves the day and its draft in one go, then opens the spot picker", async () => {
    const user = userEvent.setup();
    stubLocation();
    const { calls } = mockApi();
    render(<StudyDayPlanner today={TODAY} />);

    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Use my current location" }));
    expect(screen.getByText("Current location added")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByLabelText("Include a meal or coffee break"));
    await user.click(screen.getByRole("button", { name: "Coffee" }));
    await user.click(screen.getByRole("button", { name: "Find study spots" }));

    expect(await screen.findByRole("heading", { level: 2, name: "Pick a study spot" })).toBeTruthy();
    expect(await screen.findByRole("radio", { name: /Central Library/ })).toBeTruthy();
    const saves = calls.filter((call) => call.url === "/api/study-request");
    expect(saves).toHaveLength(1);
    expect(saves[0]).toMatchObject({ method: "POST", body: { wantsMeal: true, mealType: "coffee", originLat: 40.672, originLng: -73.968 } });
    expect(calls.some((call) => call.method === "POST" && call.url === "/api/itineraries")).toBe(true);
  });

  it("updates the saved day when a detail changes, instead of saving another", async () => {
    const user = userEvent.setup();
    const { calls } = mockApi({ existingDraft: true });
    render(<StudyDayPlanner today={TODAY} resumeRequestId="request-1" />);
    await screen.findByRole("heading", { level: 2, name: "Pick a study spot" });

    await user.click(screen.getByRole("button", { name: "Change: How long do you want to study?" }));
    await user.click(screen.getByRole("button", { name: "3 h" }));
    await user.click(screen.getByRole("button", { name: "Find study spots" }));

    expect(await screen.findByText("3 h of focus")).toBeTruthy();
    expect(calls.filter((call) => call.method === "POST" && call.url === "/api/study-request")).toHaveLength(0);
    expect(calls.find((call) => call.method === "PATCH")).toMatchObject({ url: "/api/study-request/request-1", body: { desiredStudyMin: 180 } });
  });

  it("reopens an unfinished day from a link at the spot picker", async () => {
    const { calls } = mockApi({ existingDraft: true });
    render(<StudyDayPlanner today={TODAY} resumeRequestId="request-1" />);
    expect(await screen.findByRole("heading", { level: 2, name: "Pick a study spot" })).toBeTruthy();
    expect(screen.getByText("Thu, Nov 26 · 9:00 AM – 1:00 PM")).toBeTruthy();
    // The day's existing draft is reused, not duplicated.
    expect(calls.filter((call) => call.method === "POST" && call.url === "/api/itineraries")).toHaveLength(1);
  });
});
