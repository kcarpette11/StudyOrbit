import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ItinerariesWorkspace } from "./ItinerariesWorkspace";

const ITINERARY = {
  id: "itinerary-1",
  requestId: "request-1",
  planDate: "2026-12-01T00:00:00.000Z",
  status: "draft",
  totalStudyMin: 120,
  totalTransitMin: 18,
  createdAt: "2026-11-30T12:00:00.000Z",
  updatedAt: "2026-11-30T12:00:00.000Z",
  request: {
    windowStart: "09:00",
    windowEnd: "13:00",
    wantsMeal: true,
    mealType: "lunch",
  },
  items: [
    {
      id: "item-1",
      sequence: 1,
      itemType: "study",
      startTime: "2026-12-01T09:10:00.000Z",
      endTime: "2026-12-01T11:10:00.000Z",
      notes: "120 min focused study at Central Library.",
      matchScore: 96,
      venue: {
        id: "venue-1",
        name: "Central Library",
        address: "100 Main Street",
        venueType: "library",
      },
    },
    {
      id: "item-2",
      sequence: 2,
      itemType: "meal",
      startTime: "2026-12-01T11:30:00.000Z",
      endTime: "2026-12-01T12:15:00.000Z",
      notes: "45 min lunch break.",
      matchScore: null,
      venue: {
        id: "venue-2",
        name: "Corner Cafe",
        address: "12 Oak Avenue",
        venueType: "restaurant",
      },
    },
  ],
};

function mockApi(options: { itineraries?: typeof ITINERARY[]; fail?: boolean } = {}) {
  let rows = [...(options.itineraries ?? [ITINERARY])];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (options.fail) {
      return Response.json(
        { error: { code: "SERVER_ERROR", message: "Unable to load itineraries right now." } },
        { status: 500 },
      );
    }
    if (url === "/api/itineraries" && (init?.method ?? "GET") === "GET") {
      return Response.json({ itineraries: rows });
    }
    if (url === "/api/itineraries/itinerary-1" && init?.method === "DELETE") {
      rows = [];
      return Response.json({ success: true });
    }
    if (url === "/api/itineraries/itinerary-1") {
      return Response.json({ itinerary: rows.find((row) => row.id === "itinerary-1") ?? ITINERARY });
    }
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ItinerariesWorkspace", () => {
  it("labels a saved plan as Planned", async () => {
    mockApi({ itineraries: [{ ...ITINERARY, status: "confirmed" }] });
    render(<ItinerariesWorkspace />);
    // the chip on the list card and on the open day, once its details load
    await screen.findByText("Your timeline");
    expect(screen.getAllByText("Planned", { selector: ".so-chip" })).toHaveLength(2);
    expect(screen.queryByText("Draft", { selector: ".so-chip" })).toBeNull();
  });

  it("sends a day with no schedule back to the planner to finish it", async () => {
    mockApi({ itineraries: [{ ...ITINERARY, items: [], totalStudyMin: 0 }] });
    render(<ItinerariesWorkspace />);
    const link = await screen.findByRole("link", { name: "Finish planning this day" });
    expect(link.getAttribute("href")).toBe("/planner?request=request-1");
    expect(screen.getAllByText("Draft", { selector: ".so-chip" }).length).toBeGreaterThan(0);
  });

  it("loads a user's itineraries and shows the selected timeline", async () => {
    mockApi();
    render(<ItinerariesWorkspace />);

    expect(await screen.findByRole("heading", { name: "My itineraries" })).toBeTruthy();
    expect((await screen.findAllByText("Central Library")).length).toBeGreaterThan(0);
    expect((await screen.findAllByText("Corner Cafe")).length).toBeGreaterThan(0);
    expect(screen.getByText("120 min focused study at Central Library.")).toBeTruthy();
    expect(screen.getByText(/Meal preference: lunch break/)).toBeTruthy();
  });

  it("filters the itinerary list by place name", async () => {
    const user = userEvent.setup();
    mockApi();
    render(<ItinerariesWorkspace />);

    await screen.findAllByText("Central Library");
    await user.type(screen.getByRole("searchbox", { name: "Search itineraries" }), "Corner Cafe");

    expect((await screen.findAllByText("Corner Cafe")).length).toBeGreaterThan(0);
    expect(screen.queryByText("No matching itineraries")).toBeNull();
  });

  it("clears the detail pane when the active filters have no matches", async () => {
    const user = userEvent.setup();
    mockApi();
    render(<ItinerariesWorkspace />);

    await screen.findAllByText("Central Library");
    await user.type(
      screen.getByRole("searchbox", { name: "Search itineraries" }),
      "No such place",
    );

    expect(await screen.findByText("No matching itineraries")).toBeTruthy();
    expect(screen.queryByText("Your timeline")).toBeNull();
  });

  it("deletes an itinerary after confirmation and refreshes the list", async () => {
    const user = userEvent.setup();
    mockApi();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<ItinerariesWorkspace />);

    await screen.findAllByText("Central Library");
    await user.click(screen.getByRole("button", { name: "Delete itinerary" }));

    expect(window.confirm).toHaveBeenCalled();
    expect(await screen.findByText("No itineraries yet")).toBeTruthy();
  });

  it("shows a useful empty state when there are no itineraries", async () => {
    mockApi({ itineraries: [] });
    render(<ItinerariesWorkspace />);

    expect(await screen.findByText("No itineraries yet")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go to study planner" })).toBeTruthy();
  });

  it("shows a retry action when the list endpoint fails", async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi({ fail: true });
    render(<ItinerariesWorkspace />);

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Unable to load itineraries right now.",
    );

    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/itineraries") {
        return Response.json({ itineraries: [ITINERARY] });
      }
      if (url === "/api/itineraries/itinerary-1") {
        return Response.json({ itinerary: ITINERARY });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect((await screen.findAllByText("Central Library")).length).toBeGreaterThan(0);
  });
});
