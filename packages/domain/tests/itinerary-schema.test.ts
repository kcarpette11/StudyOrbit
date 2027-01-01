
import { describe, expect, it } from "vitest";
import { CreateItinerary } from "../src/schemas/itinerary";

describe("CreateItinerary", () => {
  it("accepts a valid study request ID", () => {
    expect(
      CreateItinerary.safeParse({ requestId: "request-123" }).success,
    ).toBe(true);
  });

  it("rejects a missing or empty study request ID", () => {
    expect(CreateItinerary.safeParse({}).success).toBe(false);
    expect(CreateItinerary.safeParse({ requestId: "" }).success).toBe(false);
    expect(CreateItinerary.safeParse({ requestId: "   " }).success).toBe(false);
  });

  it("rejects fields outside the creation contract", () => {
    expect(
      CreateItinerary.safeParse({
        requestId: "request-123",
        userId: "someone-else",
      }).success,
    ).toBe(false);
  });
});
