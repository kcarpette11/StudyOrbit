import { describe, expect, it } from "vitest";
import { CreateStudyRequest, UpdateStudyRequest } from "../src/schemas/study-request";

const futureDate = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)
  .toISOString()
  .slice(0, 10);

const validRequest = {
  planDate: futureDate,
  windowStart: "09:00",
  windowEnd: "12:00",
  desiredStudyMin: 120,
};

describe("CreateStudyRequest", () => {
  it("accepts valid required fields and defaults wantsMeal to false", () => {
    const result = CreateStudyRequest.safeParse(validRequest);

    expect(result.success).toBe(true);
    if (result.success) expect(result.data.wantsMeal).toBe(false);
  });

  it("rejects invalid calendar dates and dates in the past", () => {
    expect(CreateStudyRequest.safeParse({ ...validRequest, planDate: "2026-02-31" }).success).toBe(false);

    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    expect(CreateStudyRequest.safeParse({ ...validRequest, planDate: yesterday }).success).toBe(false);
  });

  it("rejects invalid or reversed time windows", () => {
    expect(CreateStudyRequest.safeParse({ ...validRequest, windowStart: "9am" }).success).toBe(false);
    expect(CreateStudyRequest.safeParse({ ...validRequest, windowEnd: "09:00" }).success).toBe(false);
  });

  it("requires a positive integer study duration that fits the window", () => {
    expect(CreateStudyRequest.safeParse({ ...validRequest, desiredStudyMin: 0 }).success).toBe(false);
    expect(CreateStudyRequest.safeParse({ ...validRequest, desiredStudyMin: 181 }).success).toBe(false);
    expect(CreateStudyRequest.safeParse({ ...validRequest, desiredStudyMin: 30.5 }).success).toBe(false);
  });

  it("requires origin coordinates together and within geographic bounds", () => {
    expect(CreateStudyRequest.safeParse({ ...validRequest, originLat: 40 }).success).toBe(false);
    expect(CreateStudyRequest.safeParse({ ...validRequest, originLat: 91, originLng: 0 }).success).toBe(false);
    expect(CreateStudyRequest.safeParse({ ...validRequest, originLat: 40, originLng: -73 }).success).toBe(true);
  });

  it("requires a supported meal type only when a meal is requested", () => {
    expect(CreateStudyRequest.safeParse({ ...validRequest, wantsMeal: true }).success).toBe(false);
    expect(CreateStudyRequest.safeParse({ ...validRequest, wantsMeal: true, mealType: "lunch" }).success).toBe(true);
    expect(CreateStudyRequest.safeParse({ ...validRequest, mealType: "lunch" }).success).toBe(false);
    expect(CreateStudyRequest.safeParse({ ...validRequest, wantsMeal: true, mealType: "snack" }).success).toBe(false);
  });

  it("rejects fields outside the request contract", () => {
    expect(CreateStudyRequest.safeParse({ ...validRequest, userId: "someone-else" }).success).toBe(false);
  });
});

describe("UpdateStudyRequest", () => {
  it("accepts partial fields but rejects unknown fields", () => {
    expect(UpdateStudyRequest.safeParse({ desiredStudyMin: 60 }).success).toBe(true);
    expect(UpdateStudyRequest.safeParse({ originLat: null, originLng: null, mealType: null }).success).toBe(true);
    expect(UpdateStudyRequest.safeParse({ userId: "someone-else" }).success).toBe(false);
  });

  it("does not accept an empty patch", () => {
    expect(Object.keys(UpdateStudyRequest.parse({}))).toHaveLength(0);
  });
});