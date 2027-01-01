// Venues: shared reference data (libraries, cafes, restaurants). Not owned by
// any user, so nothing here is filtered by userId. A study spot can carry a
// study profile (wifi, outlets, noise) in the VenueStudyProfile table.
//
//   CreateVenue      — the rules for the body of POST /api/venues
//   ListVenuesQuery  — the rules for the ?filters on GET /api/venues
//   listVenues / getVenue / createVenue — the queries

import { z } from "zod";
import { prisma } from "@project/db";
import { NOISE_LEVELS } from "./preferences";

export const VENUE_TYPES = ["library", "cafe", "restaurant", "coffee_shop", "study_room"] as const;
export const SEATING_TYPES = ["tables", "carrels", "couches"] as const;

// Reusable field rules with readable messages.
const venueType = z.enum(VENUE_TYPES, {
  errorMap: () => ({ message: `Venue type must be one of: ${VENUE_TYPES.join(", ")}.` }),
});
const noiseLevel = z.enum(NOISE_LEVELS, {
  errorMap: () => ({ message: "Noise level must be silent, quiet, moderate, or loud." }),
});

// The body of POST /api/venues.
export const CreateVenue = z
  .object({
    externalPlaceId: z
      .string({ required_error: "externalPlaceId is required." })
      .trim()
      .min(1, "externalPlaceId is required.")
      .max(200, "externalPlaceId can't be longer than 200 characters."),
    name: z
      .string({ required_error: "Name is required." })
      .trim()
      .min(1, "Name is required.")
      .max(120, "Name can't be longer than 120 characters."),
    venueType,
    address: z.string().trim().max(200, "Address can't be longer than 200 characters.").nullish(),
    lat: z
      .number({ required_error: "Latitude is required.", invalid_type_error: "Latitude must be a number." })
      .min(-90, "Latitude must be between -90 and 90.")
      .max(90, "Latitude must be between -90 and 90."),
    lng: z
      .number({ required_error: "Longitude is required.", invalid_type_error: "Longitude must be a number." })
      .min(-180, "Longitude must be between -180 and 180.")
      .max(180, "Longitude must be between -180 and 180."),
    isStudySpot: z.boolean().default(false),
    isFoodSpot: z.boolean().default(false),
    priceLevel: z.string().trim().max(20, "Price level can't be longer than 20 characters.").nullish(),
    // Optional nested object; only allowed on a study spot (checked below).
    studyProfile: z
      .object({
        hasWifi: z.boolean().default(false),
        hasOutlets: z.boolean().default(false),
        noiseLevel: noiseLevel.nullish(),
        seatingType: z
          .enum(SEATING_TYPES, {
            errorMap: () => ({ message: "Seating must be tables, carrels, or couches." }),
          })
          .nullish(),
        allowsLaptops: z.boolean().default(true),
        avgRating: z
          .number({ invalid_type_error: "Rating must be a number." })
          .int("Rating must be a whole number.")
          .min(1, "Rating must be between 1 and 5.")
          .max(5, "Rating must be between 1 and 5.")
          .nullish(),
      })
      .optional(),
  })
  // Rules that look at more than one field at a time.
  .superRefine((input, ctx) => {
    if (!input.isStudySpot && !input.isFoodSpot) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["isStudySpot"],
        message: "A venue must be a study spot, a food spot, or both.",
      });
    }
    if (input.studyProfile && !input.isStudySpot) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["studyProfile"],
        message: "Only a study spot can have a study profile.",
      });
    }
  });

export type CreateVenueInput = z.infer<typeof CreateVenue>;

// Query-string filters. Everything arrives as text, so `flag` accepts the
// words "true" / "false" and turns them into real booleans.
const flag = (name: string) =>
  z
    .enum(["true", "false"], { errorMap: () => ({ message: `${name} must be true or false.` }) })
    .transform((v) => v === "true")
    .optional();

// The filters on GET /api/venues. All optional.
export const ListVenuesQuery = z.object({
  type: venueType.optional(),
  study: flag("study"),
  food: flag("food"),
  wifi: flag("wifi"),
  outlets: flag("outlets"),
  maxNoise: noiseLevel.optional(),
  q: z.string().trim().min(1).max(80, "Search can't be longer than 80 characters.").optional(),
  // z.coerce turns the text "20" into the number 20 before checking it.
  limit: z.coerce
    .number({ invalid_type_error: "Limit must be a number." })
    .int("Limit must be a whole number.")
    .min(1, "Limit must be between 1 and 100.")
    .max(100, "Limit must be between 1 and 100.")
    .default(50),
});

export type ListVenuesFilters = z.infer<typeof ListVenuesQuery>;

// What the API sends back for one venue.
export type VenueView = {
  id: string;
  externalPlaceId: string;
  name: string;
  venueType: string;
  address: string | null;
  lat: number;
  lng: number;
  isStudySpot: boolean;
  isFoodSpot: boolean;
  priceLevel: string | null;
  studyProfile: {
    hasWifi: boolean;
    hasOutlets: boolean;
    noiseLevel: string | null;
    seatingType: string | null;
    allowsLaptops: boolean;
    avgRating: number | null;
  } | null;
};

// Copies only the public fields off a database row (drops timestamps etc.).
const toView = (v: VenueView): VenueView => ({
  id: v.id,
  externalPlaceId: v.externalPlaceId,
  name: v.name,
  venueType: v.venueType,
  address: v.address,
  lat: v.lat,
  lng: v.lng,
  isStudySpot: v.isStudySpot,
  isFoodSpot: v.isFoodSpot,
  priceLevel: v.priceLevel,
  studyProfile: v.studyProfile && {
    hasWifi: v.studyProfile.hasWifi,
    hasOutlets: v.studyProfile.hasOutlets,
    noiseLevel: v.studyProfile.noiseLevel,
    seatingType: v.studyProfile.seatingType,
    allowsLaptops: v.studyProfile.allowsLaptops,
    avgRating: v.studyProfile.avgRating,
  },
});

// List venues by name. A filter that is undefined is simply ignored by
// Prisma, which is why the `where` below needs no if-statements.
export async function listVenues(filters: ListVenuesFilters): Promise<VenueView[]> {
  // wifi / outlets / maxNoise describe the study profile, so asking for any of
  // them leaves out venues that have no profile.
  const profile: Record<string, unknown> = {};
  if (filters.wifi !== undefined) profile.hasWifi = filters.wifi;
  if (filters.outlets !== undefined) profile.hasOutlets = filters.outlets;
  if (filters.maxNoise) {
    // NOISE_LEVELS is ordered quietest → loudest, so "quiet or quieter" is
    // every level up to and including the one asked for.
    profile.noiseLevel = { in: NOISE_LEVELS.slice(0, NOISE_LEVELS.indexOf(filters.maxNoise) + 1) };
  }

  const rows = await prisma.venue.findMany({
    where: {
      venueType: filters.type,
      isStudySpot: filters.study,
      isFoodSpot: filters.food,
      name: filters.q ? { contains: filters.q, mode: "insensitive" } : undefined,
      studyProfile: Object.keys(profile).length ? profile : undefined,
    },
    include: { studyProfile: true }, // fetch the profile in the same query
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: filters.limit,
  });
  return rows.map(toView);
}

// One venue, or null when the id doesn't exist (the route turns null into 404).
export async function getVenue(id: string): Promise<VenueView | null> {
  const row = await prisma.venue.findUnique({ where: { id }, include: { studyProfile: true } });
  return row ? toView(row) : null;
}

// Create a venue and, if given, its study profile — one nested write, so
// both rows are saved or neither is. Throws Prisma P2002 when
// externalPlaceId is already taken; the route maps that to 409.
export async function createVenue(input: CreateVenueInput): Promise<VenueView> {
  const { studyProfile, ...venue } = input;
  const row = await prisma.venue.create({
    data: { ...venue, studyProfile: studyProfile ? { create: studyProfile } : undefined },
    include: { studyProfile: true },
  });
  return toView(row);
}