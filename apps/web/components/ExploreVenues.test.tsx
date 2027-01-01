import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ExploreVenues } from "./ExploreVenues";

const PLACES = [
  {
    placeId: "ChIJ-study-place",
    name: "Central Study Library",
    address: "123 Main Street, Brooklyn, NY",
    latitude: 40.7,
    longitude: -73.9,
    category: "library",
    types: ["library", "point_of_interest"],
    openStreetMapUri: "https://www.openstreetmap.org/node/123",
    source: "openstreetmap" as const,
  },
];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ExploreVenues", () => {
  it("searches a typed city through the live discovery endpoint", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({ places: PLACES, attribution: { provider: "OpenStreetMap", required: true } }),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<ExploreVenues />);
    await user.type(screen.getByLabelText("City or neighborhood"), "Brooklyn, NY");
    await user.click(screen.getByRole("button", { name: "Search study spots" }));

    expect(await screen.findByText("Central Study Library")).toBeTruthy();
    expect(screen.getByText(/©/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "OpenStreetMap contributors" })).toBeTruthy();
    // each card opens the place and directions in Google Maps
    expect(screen.getByRole("link", { name: "Central Study Library on Google Maps (opens in a new tab)" }).getAttribute("href")).toContain(
      "https://www.google.com/maps/search/?api=1&query=Central%20Study%20Library",
    );
    expect(screen.getByRole("link", { name: "Directions to Central Study Library (opens in a new tab)" }).getAttribute("href")).toContain(
      "https://www.google.com/maps/dir/?api=1&destination=",
    );

    const [url] = fetchMock.mock.calls[0] as [string];
    expect(String(url)).toContain("/api/venues/discover?");
    expect(String(url)).toContain("location=Brooklyn%2C+NY");
    expect(String(url)).toContain("radius=5000");
  });

  it("shows a clear message when location and city are both missing", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(<ExploreVenues />);
    await user.click(screen.getByRole("button", { name: "Search study spots" }));

    expect(screen.getByRole("alert").textContent).toContain(
      "Share your current location or enter a city/neighborhood first.",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows a helpful message when the free place service is busy", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json(
          { error: { code: "SERVICE_UNAVAILABLE", message: "The free OpenStreetMap search service is busy." } },
          { status: 503 },
        ),
      ),
    );

    render(<ExploreVenues />);
    await user.type(screen.getByLabelText("City or neighborhood"), "Brooklyn, NY");
    await user.click(screen.getByRole("button", { name: "Search study spots" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("The free OpenStreetMap search service is busy.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});
