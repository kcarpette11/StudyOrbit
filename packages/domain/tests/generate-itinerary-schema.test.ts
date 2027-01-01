import { describe, expect, it } from "vitest";
import { GenerateItineraryInput } from "../src/schemas/generate-itinerary";

const studySpot = {
  placeId: "node/123",
  name: "Central Library",
  address: null,
  latitude: 42.9,
  longitude: -83.7,
  category: "library",
};

describe("GenerateItineraryInput", () => {
  it("accepts a study spot without a meal", () => {
    expect(GenerateItineraryInput.safeParse({ studySpot, mealSpot: null }).success).toBe(true);
  });

  it("accepts a study spot with a restaurant meal option", () => {
    expect(GenerateItineraryInput.safeParse({
      studySpot,
      mealSpot: { ...studySpot, placeId: "node/456", name: "Cafe", category: "restaurant" },
    }).success).toBe(true);
  });

  it("rejects a restaurant as the study spot", () => {
    expect(GenerateItineraryInput.safeParse({
      studySpot: { ...studySpot, category: "restaurant" },
      mealSpot: null,
    }).success).toBe(false);
  });

  it("rejects a library as the meal venue", () => {
    expect(GenerateItineraryInput.safeParse({
      studySpot,
      mealSpot: { ...studySpot, placeId: "node/456", category: "library" },
    }).success).toBe(false);
  });

  it("rejects invalid external place IDs and extra client-controlled fields", () => {
    expect(GenerateItineraryInput.safeParse({
      studySpot: { ...studySpot, placeId: "arbitrary-id" },
      mealSpot: null,
    }).success).toBe(false);
    expect(GenerateItineraryInput.safeParse({
      studySpot,
      mealSpot: null,
      userId: "someone-else",
    }).success).toBe(false);
  });
});
