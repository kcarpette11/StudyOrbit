import { describe, it, expect } from "vitest";
import { CreateUser } from "../src/schemas/user";

const good = { email: "test@example.com", name: "Zahin" };

describe("CreateUser", () => {
  it("accepts just email and name", () => {
    expect(CreateUser.safeParse(good).success).toBe(true);
  });
  it("rejects a missing email", () => {
    expect(CreateUser.safeParse({ name: "Zahin" }).success).toBe(false);
  });
  it("rejects a bad email", () => {
    expect(CreateUser.safeParse({ ...good, email: "nope" }).success).toBe(false);
  });
  it("rejects a missing name, though the column allows null for OAuth sign-ups", () => {
    expect(CreateUser.safeParse({ email: "test@example.com" }).success).toBe(false);
  });
  it("rejects a blank name", () => {
    expect(CreateUser.safeParse({ ...good, name: "   " }).success).toBe(false);
  });
  it("rejects a latitude that's not on Earth", () => {
    expect(CreateUser.safeParse({ ...good, homeLat: 200, homeLng: 0 }).success).toBe(false);
  });
  it("rejects lat without lng", () => {
    expect(CreateUser.safeParse({ ...good, homeLat: 40 }).success).toBe(false);
  });
  it("rejects a number sent as text", () => {
    expect(CreateUser.safeParse({ ...good, homeLat: "40", homeLng: "-73" }).success).toBe(false);
  });
  it("rejects a fake timezone", () => {
    expect(CreateUser.safeParse({ ...good, timezone: "Mars/Olympus" }).success).toBe(false);
  });
});