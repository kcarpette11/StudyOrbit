import { describe, expect, it } from "vitest";
import { googleMapsEmbedUrl, googleMapsUrl } from "./maps";

describe("googleMapsUrl", () => {
  it("searches by name and address when the address is known", () => {
    expect(googleMapsUrl({ name: "Central Library", address: "789 Yonge St", latitude: 43.67, longitude: -79.39 })).toBe(
      "https://www.google.com/maps/search/?api=1&query=Central%20Library%2C%20789%20Yonge%20St",
    );
  });

  it("drops a pin on the coordinates when there is no address", () => {
    expect(googleMapsUrl({ name: "Corner Café", address: null, latitude: 43.67, longitude: -79.39 })).toBe(
      "https://www.google.com/maps/search/?api=1&query=43.67%2C-79.39",
    );
  });

  it("falls back to the name alone", () => {
    expect(googleMapsUrl({ name: "Corner Café" })).toBe("https://www.google.com/maps/search/?api=1&query=Corner%20Caf%C3%A9");
  });

  it("embeds the same search as a map with no key", () => {
    expect(googleMapsEmbedUrl({ name: "Central Library", address: "789 Yonge St", latitude: 43.67, longitude: -79.39 })).toBe(
      "https://www.google.com/maps?q=Central%20Library%2C%20789%20Yonge%20St&output=embed",
    );
  });
});
