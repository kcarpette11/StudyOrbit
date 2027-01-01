import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StudyDayPlanBuilder } from "./StudyDayPlanBuilder";

// Saving a day hands off to Home through the router.
const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const REQUEST = {
  id: "request-1",
  planDate: "2026-12-08T00:00:00.000Z",
  windowStart: "1970-01-01T14:00:00.000Z",
  windowEnd: "1970-01-01T18:00:00.000Z",
  desiredStudyMin: 180,
  wantsMeal: true,
  mealType: "coffee",
  originLat: 40.672,
  originLng: -73.968,
};

const place = (id: string, name: string, category: string, lat: number, lng: number) => ({
  placeId: `node/${id}`, name, address: null, latitude: lat, longitude: lng, category, types: [category], source: "openstreetmap",
  openStreetMapUri: `https://www.openstreetmap.org/node/${id}`,
});

function mockApi() {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === "/api/preferences") {
      return Response.json({ preferences: { maxCommuteMin: null, maxFoodWalkMin: 10, transitMode: "walk", needsWifi: true, needsOutlets: false, maxNoiseLevel: null, dietaryTags: [], bufferMin: 10 } });
    }
    if (url === "/api/itineraries/itinerary-1/generate" && init?.method === "POST") {
      return Response.json({
        itinerary: {
          id: "itinerary-1", status: "draft", totalStudyMin: 180, totalTransitMin: 12,
          items: [{ id: "a", sequence: 1, itemType: "study", startTime: "2026-12-08T14:10:00.000Z", endTime: "2026-12-08T16:10:00.000Z", notes: null, matchScore: null, venue: { name: "Central Library", address: null } }],
        },
      });
    }
    if (url.includes("type=study_spot")) return Response.json({ places: [
      place("lib", "Central Library", "library", 40.6725, -73.9685),
      place("caf", "Corner Café", "cafe", 40.674, -73.97),
      place("cow", "Brooklyn Study Hub", "study_room", 40.673, -73.969),
    ] });
    if (url.includes("type=coffee_shop")) return Response.json({ places: [place("cof", "Plaza Coffee Bar", "coffee_shop", 40.6735, -73.969)] });
    return Response.json({ places: [] });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderBuilder(request = REQUEST) {
  const onChangeDetails = vi.fn();
  render(
    <ol>
      <StudyDayPlanBuilder request={request} itineraryId="itinerary-1" firstStepId="step-4" onChangeDetails={onChangeDetails} onStartOver={vi.fn()} />
    </ol>,
  );
  return { onChangeDetails };
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("StudyDayPlanBuilder", () => {
  it("picks a study spot, then a coffee stop, then saves the day, one step at a time", async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi();
    renderBuilder();

    await screen.findByRole("radio", { name: /Central Library/ });
    const studySearches = fetchMock.mock.calls.filter(([url]) =>
      String(url).startsWith("/api/venues/discover?") && String(url).includes("type=study_spot"),
    );
    expect(studySearches).toHaveLength(1);
    expect(fetchMock.mock.calls.filter(([url]) =>
      String(url).startsWith("/api/venues/discover?") && /type=(library|cafe|study_room)/.test(String(url)),
    )).toHaveLength(0);

    const library = screen.getByRole("radio", { name: /Central Library/ });
    expect((library as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText("Top pick")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Google Maps: Central Library/ }).getAttribute("href")).toBe(
      "https://www.google.com/maps/search/?api=1&query=40.6725%2C-73.9685",
    );
    // The map stays hidden until the orb is clicked, then opens with the place's details.
    expect(screen.queryByTitle("Map of Central Library")).toBeNull();
    await user.click(screen.getByRole("button", { name: /^1 Central Library/ }));
    expect(screen.getByRole("region", { name: "Central Library details" })).toBeTruthy();
    expect(screen.getByTitle("Map of Central Library").getAttribute("src")).toBe(
      "https://www.google.com/maps?q=40.6725%2C-73.9685&output=embed",
    );
    // Picking another spot in the list moves the open map to it, and back.
    await user.click(screen.getByRole("radio", { name: /Corner Café/ }));
    expect(screen.getByTitle("Map of Corner Café")).toBeTruthy();
    expect(screen.queryByTitle("Map of Central Library")).toBeNull();
    await user.click(screen.getByRole("radio", { name: /Central Library/ }));
    expect(screen.getByTitle("Map of Central Library")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Close details for Central Library" }));
    expect(screen.queryByTitle("Map of Central Library")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Pick a coffee stop" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("heading", { name: "Pick a coffee stop" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Places around Central Library, north up" })).toBeTruthy();
    expect(screen.queryByTitle("Map of Plaza Coffee Bar")).toBeNull();
    await user.click(screen.getByRole("button", { name: /^1 Plaza Coffee Bar/ }));
    expect(screen.getByTitle("Map of Plaza Coffee Bar")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Save your day" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByText("Central Library, then Plaza Coffee Bar")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Save my day" }));

    expect(await screen.findByText(/Saved to My itineraries/)).toBeTruthy();
    // the page cuts to a star, then goes Home to fly it into the orbit
    expect(screen.getByText("Saved. Adding it to your orbit…")).toBeTruthy();
    await waitFor(() => expect(push).toHaveBeenCalledWith("/?arrived=request-1"), { timeout: 2000 });
    expect(screen.getByRole("link", { name: "Open My itineraries" }).getAttribute("href")).toBe("/itineraries");
    expect(screen.getByRole("link", { name: "Central Library on Google Maps (opens in a new tab)" }).getAttribute("href")).toBe(
      "https://www.google.com/maps/search/?api=1&query=Central%20Library",
    );
    const generate = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/generate"));
    // only the fields the save endpoint's strict schema accepts, nothing from discovery
    const sent = JSON.parse(String(generate?.[1]?.body));
    const fields = ["address", "category", "latitude", "longitude", "name", "placeId"];
    expect(Object.keys(sent.studySpot).sort()).toEqual(fields);
    expect(Object.keys(sent.mealSpot).sort()).toEqual(fields);
    expect(sent).toMatchObject({ studySpot: { placeId: "node/lib" }, mealSpot: { placeId: "node/cof" } });
  });

  it("shows why saving failed next to the Save button", async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi();
    const fallback = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).endsWith("/generate")
        ? Response.json({ error: { code: "VALIDATION", message: "This plan needs about 300 minutes." } }, { status: 400 })
        : fallback(input, init),
    );
    renderBuilder({ ...REQUEST, wantsMeal: false, mealType: null } as unknown as typeof REQUEST);
    await screen.findByRole("radio", { name: /Central Library/ });
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Save my day" }));
    expect((await screen.findByRole("alert")).textContent).toBe("This plan needs about 300 minutes.");
  });

  it("sends people back to add a starting location when the day has none", async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi();
    const { onChangeDetails } = renderBuilder({ ...REQUEST, originLat: null, originLng: null } as unknown as typeof REQUEST);
    await user.click(await screen.findByRole("button", { name: "Add where you'll start" }));
    expect(onChangeDetails).toHaveBeenCalledOnce();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
