import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HomeDashboard } from "./HomeDashboard";

function dayKey(offset: number) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}T00:00:00.000Z`;
}

const REQUESTS = [
  { id: "r1", planDate: dayKey(1), windowStart: "1970-01-01T09:00:00.000Z", windowEnd: "1970-01-01T13:00:00.000Z", desiredStudyMin: 120, wantsMeal: true, mealType: "lunch" },
  { id: "r2", planDate: dayKey(3), windowStart: "1970-01-01T14:00:00.000Z", windowEnd: "1970-01-01T18:00:00.000Z", desiredStudyMin: 90, wantsMeal: false, mealType: null },
  { id: "old", planDate: dayKey(-5), windowStart: "1970-01-01T09:00:00.000Z", windowEnd: "1970-01-01T10:00:00.000Z", desiredStudyMin: 60, wantsMeal: false, mealType: null },
];
const ITINERARIES = [
  // every saved day has an itinerary: an empty draft until its schedule is generated
  { id: "i0", requestId: "r1", planDate: dayKey(1), status: "draft", totalStudyMin: 0, totalTransitMin: 0, items: [] },
  { id: "i1", requestId: "r2", planDate: dayKey(3), status: "confirmed", totalStudyMin: 90, totalTransitMin: 10, items: [{ id: "a" }] },
];

function mockApi(options: { requests?: unknown[]; itineraries?: unknown[]; fail?: boolean } = {}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (options.fail) return Response.json({ error: { message: "Unable to load right now." } }, { status: 500 });
    if (url === "/api/study-request") return Response.json({ requests: options.requests ?? REQUESTS });
    if (url === "/api/itineraries") return Response.json({ itineraries: options.itineraries ?? ITINERARIES });
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("HomeDashboard", () => {
  it("greets the user and leads with the next session", async () => {
    mockApi();
    render(<HomeDashboard userName="Zakiah Almontaser" />);
    expect(await screen.findByText(/, Zakiah/)).toBeTruthy();
    expect(await screen.findByRole("heading", { level: 2, name: "Tomorrow, 9:00 AM – 1:00 PM" })).toBeTruthy();
    expect(screen.getByText("2 h of focus and a lunch break. Build the day to pick a study spot nearby.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Build my day" }).getAttribute("href")).toBe("/planner?request=r1");
    // 120 + 90 min over two days; the past request is left out.
    expect(screen.getByText("3 h 30 over 2 days")).toBeTruthy();
    // The session after the next one is listed with its state.
    expect(screen.getByText("2:00 – 6:00 PM")).toBeTruthy();
    expect(screen.getAllByText("Day built").length).toBe(1);
    // One planet per upcoming session.
    expect(document.querySelectorAll(".so-orbit__moving .so-orbit__tag").length).toBe(2);
  });

  it("names the study spot and the break once the day is built", async () => {
    mockApi({
      requests: [REQUESTS[0]],
      itineraries: [
        {
          id: "i9", requestId: "r1", planDate: dayKey(1), status: "draft", totalStudyMin: 120, totalTransitMin: 15,
          items: [
            { id: "a", itemType: "transit", venue: null },
            { id: "b", itemType: "study", venue: { name: "Central Library" } },
            { id: "c", itemType: "meal", venue: { name: "Corner Café" } },
          ],
        },
      ],
    });
    render(<HomeDashboard />);
    expect(await screen.findByText("Central Library, then lunch at Corner Café. 2 h of focus.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open itinerary" }).getAttribute("href")).toBe("/itineraries");
    expect(screen.getByText("Nothing else planned yet.")).toBeTruthy();
  });

  it("leaves out a day whose itinerary was deleted on My itineraries", async () => {
    // r1's itinerary is gone; only r2's remains
    mockApi({ itineraries: [ITINERARIES[1]] });
    render(<HomeDashboard />);
    expect(await screen.findByText("1 h 30 over 1 day")).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 2, name: /^Tomorrow/ })).toBeNull();
    expect(document.querySelectorAll(".so-orbit__moving .so-orbit__tag").length).toBe(1);
  });

  it("leaves a plan that already ended today out of the orbit and Next up", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 6, 15, 0)); // Sunday, 3 PM
    const ended = { id: "e1", planDate: "2026-12-06T00:00:00.000Z", windowStart: "1970-01-01T09:00:00.000Z", windowEnd: "1970-01-01T13:00:00.000Z", desiredStudyMin: 120, wantsMeal: false, mealType: null };
    const later = { ...ended, id: "l1", planDate: "2026-12-08T00:00:00.000Z" };
    mockApi({
      requests: [ended, later],
      itineraries: [
        { id: "ie", requestId: "e1", planDate: ended.planDate, status: "confirmed", totalStudyMin: 120, totalTransitMin: 0, items: [{ id: "x" }] },
        { id: "il", requestId: "l1", planDate: later.planDate, status: "draft", totalStudyMin: 0, totalTransitMin: 0, items: [] },
      ],
    });
    render(<HomeDashboard />);
    expect(await screen.findByRole("heading", { level: 2, name: "Tuesday, 9:00 AM – 1:00 PM" })).toBeTruthy();
    // one planet: the later plan; today's ended one is gone
    expect(document.querySelectorAll(".so-orbit__moving .so-orbit__tag")).toHaveLength(1);
    expect(document.querySelector(".so-orbit__moving animateMotion")?.getAttribute("repeatCount")).toBe("indefinite");
  });

  it("pauses and resumes the orbit, stars included", async () => {
    mockApi();
    render(<HomeDashboard />);
    const pause = await screen.findByRole("button", { name: "Pause the orbit animation" });
    fireEvent.click(pause);
    expect(screen.getByRole("button", { name: "Play the orbit animation" }).getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector(".so-orbit")?.classList.contains("is-paused")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Play the orbit animation" }));
    expect(document.querySelector(".so-orbit")?.classList.contains("is-paused")).toBe(false);
  });

  it("lands a just-saved plan: a waiting star that clears once Home has loaded", async () => {
    window.history.replaceState(null, "", "/?arrived=r1");
    mockApi();
    render(<HomeDashboard />);
    expect(document.querySelector(".so-comet")).toBeTruthy();
    // the arrival is read once; a reload won't replay it
    expect(window.location.search).toBe("");
    await screen.findByRole("heading", { level: 2, name: "Tomorrow, 9:00 AM – 1:00 PM" });
    await waitFor(() => expect(document.querySelector(".so-comet")).toBeNull());
  });

  it("starts someone with nothing planned on their first study day", async () => {
    mockApi({ requests: [], itineraries: [] });
    render(<HomeDashboard />);
    expect(await screen.findByRole("heading", { name: "Plan your first study day" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Set preferences" })).toBeTruthy();
    expect(screen.getByText("Nothing planned", { selector: "p" })).toBeTruthy();
    expect(screen.getByText("Your study days show up here.")).toBeTruthy();
    // No sample planets standing in for sessions that don't exist.
    expect(document.querySelectorAll(".so-orbit__moving .so-orbit__tag").length).toBe(0);
  });

  it("explains a failed load and can retry", async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi({ fail: true });
    render(<HomeDashboard />);
    expect((await screen.findByRole("alert")).textContent).toContain("Unable to load right now.");

    fetchMock.mockImplementation(async (input: RequestInfo | URL) =>
      String(input) === "/api/study-request" ? Response.json({ requests: REQUESTS }) : Response.json({ itineraries: ITINERARIES }),
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { level: 2, name: "Tomorrow, 9:00 AM – 1:00 PM" })).toBeTruthy();
  });
});
