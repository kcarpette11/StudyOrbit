import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { DayRing } from "./DayRing";
import { PlaceRadar } from "./PlaceRadar";
import { project } from "./geo";

afterEach(cleanup);

describe("DayRing", () => {
  it("describes each activity in the window and leaves the rest as free time", () => {
    render(
      <DayRing
        windowStart="09:00"
        windowEnd="13:00"
        items={[
          { id: "a", itemType: "transit", startTime: "2026-12-01T09:00:00.000Z", endTime: "2026-12-01T09:10:00.000Z" },
          { id: "b", itemType: "study", startTime: "2026-12-01T09:10:00.000Z", endTime: "2026-12-01T11:10:00.000Z" },
          { id: "c", itemType: "meal", startTime: "2026-12-01T11:30:00.000Z", endTime: "2026-12-01T12:15:00.000Z" },
        ]}
      />,
    );
    const ring = screen.getByRole("img");
    expect(ring.getAttribute("aria-label")).toBe(
      "Day ring for 9 AM to 1 PM: 2h focused study, 45m meal break, 10m travel, 1h 5m free",
    );
  });

  it("draws nothing when the window is missing", () => {
    const { container } = render(<DayRing windowStart={null} windowEnd="13:00" items={[]} />);
    expect(container.innerHTML).toBe("");
  });
});

describe("geo.project", () => {
  it("puts a point due north straight up and due east to the right", () => {
    const center = { lat: 40.7, lng: -73.9 };
    const north = project(center, { lat: 40.705, lng: -73.9 }, { cx: 100, cy: 100, maxMeters: 1000, maxRadius: 100 });
    const east = project(center, { lat: 40.7, lng: -73.894 }, { cx: 100, cy: 100, maxMeters: 1000, maxRadius: 100 });
    expect(Math.round(north.x)).toBe(100);
    expect(north.y).toBeLessThan(100);
    expect(east.x).toBeGreaterThan(100);
    expect(Math.round(east.y)).toBe(100);
  });
});

describe("PlaceRadar", () => {
  it("numbers places in the same order as the result cards", () => {
    const { container } = render(
      <PlaceRadar
        center={{ lat: 40.7, lng: -73.9 }}
        centerIsUser
        radiusMeters={5000}
        places={[
          { id: "1", name: "A", category: "library", lat: 40.71, lng: -73.9 },
          { id: "2", name: "B", category: "cafe", lat: 40.69, lng: -73.91 },
        ]}
      />,
    );
    const labels = Array.from(container.querySelectorAll("g text")).map((node) => node.textContent);
    expect(labels).toContain("1");
    expect(labels).toContain("2");
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain("2 places within 5.0 km of your location");
  });
});
