// Preferences: how far the current user will travel, what a study spot must
// have, and what they eat. One row per user (UserPreference.userId is unique).
//
//   SavePreferences  — the rules for the body of PUT /api/preferences
//   getPreferences   — read mine (or the defaults)
//   savePreferences  — create or replace mine

import { z } from "zod";
import { prisma } from "@project/db";

// The allowed values. `as const` makes these exact strings, not just string[],
// so z.enum() and TypeScript can both check against them.
export const TRANSIT_MODES = ["walk", "transit", "bike", "drive"] as const;
export const NOISE_LEVELS = ["silent", "quiet", "moderate", "loud"] as const;
export const DIETARY_TAGS = ["vegetarian", "vegan", "halal", "kosher", "gluten_free"] as const;

// Builds a "whole number of minutes between min and max" rule with readable
// messages, so the four minute fields don't repeat themselves.
const minutes = (label: string, min: number, max: number) =>
  z
    .number({
      required_error: `${label} is required.`,
      invalid_type_error: `${label} must be a number of minutes.`,
    })
    .int(`${label} must be a whole number of minutes.`)
    .min(min, `${label} must be at least ${min} minutes.`)
    .max(max, `${label} can't be more than ${max} minutes.`);

// PUT replaces the whole set, so every field is required.
export const SavePreferences = z.object({
  maxCommuteMin: minutes("Max commute", 5, 180).nullable(), // null = no limit
  maxFoodWalkMin: minutes("Max walk to food", 1, 60),
  transitMode: z.enum(TRANSIT_MODES, {
    errorMap: () => ({ message: "Transit mode must be walk, transit, bike, or drive." }),
  }),
  needsWifi: z.boolean({ required_error: "needsWifi is required.", invalid_type_error: "needsWifi must be true or false." }),
  needsOutlets: z.boolean({ required_error: "needsOutlets is required.", invalid_type_error: "needsOutlets must be true or false." }),
  maxNoiseLevel: z
    .enum(NOISE_LEVELS, {
      errorMap: () => ({ message: "Noise level must be silent, quiet, moderate, or loud." }),
    })
    .nullable(), // null = any
  dietaryTags: z
    .array(
      z.enum(DIETARY_TAGS, {
        errorMap: () => ({ message: `Dietary tags must be from: ${DIETARY_TAGS.join(", ")}.` }),
      }),
      { required_error: "dietaryTags is required.", invalid_type_error: "dietaryTags must be a list." }
    )
    // Remove duplicates and sort, so the same choice always saves the same way.
    .transform((tags) => [...new Set(tags)].sort()),
  bufferMin: minutes("Transit buffer", 0, 60),
});

export type SavePreferencesInput = z.infer<typeof SavePreferences>;
// What goes in is exactly what comes back out, so one type serves both.
export type PreferencesView = SavePreferencesInput;

// What a user who has never saved sees. Mirrors the column defaults.
export const DEFAULT_PREFERENCES: PreferencesView = {
  maxCommuteMin: null,
  maxFoodWalkMin: 10,
  transitMode: "walk",
  needsWifi: false,
  needsOutlets: false,
  maxNoiseLevel: null,
  dietaryTags: [],
  bufferMin: 0,
};

// The shape of a UserPreference row as stored. dietaryTags is one
// comma-separated string in the database ("halal,vegetarian").
type Row = {
  maxCommuteMin: number | null;
  maxFoodWalkMin: number;
  transitMode: string;
  needsWifi: boolean;
  needsOutlets: boolean;
  maxNoiseLevel: string | null;
  dietaryTags: string | null;
  bufferMin: number;
};

// Database row → API shape. Splits the tag string back into a list.
const toView = (row: Row): PreferencesView => ({
  maxCommuteMin: row.maxCommuteMin,
  maxFoodWalkMin: row.maxFoodWalkMin,
  transitMode: row.transitMode as PreferencesView["transitMode"],
  needsWifi: row.needsWifi,
  needsOutlets: row.needsOutlets,
  maxNoiseLevel: row.maxNoiseLevel as PreferencesView["maxNoiseLevel"],
  dietaryTags: (row.dietaryTags ? row.dietaryTags.split(",") : []) as PreferencesView["dietaryTags"],
  bufferMin: row.bufferMin,
});

// Reading never writes: no saved row means the defaults.
export async function getPreferences(userId: string): Promise<PreferencesView> {
  const row = await prisma.userPreference.findUnique({ where: { userId } });
  return row ? toView(row) : DEFAULT_PREFERENCES;
}

// Create or replace my preferences and return what was stored.
// Returns null when the user has no profile yet: creating the user is
// POST /api/me's job (docs/specs/users/me.md), never this one's.
export async function savePreferences(
  userId: string,
  input: SavePreferencesInput
): Promise<PreferencesView | null> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) return null;

  // API shape → database row: join the tag list; store null when it's empty.
  const data = { ...input, dietaryTags: input.dietaryTags.join(",") || null };
  const row = await prisma.userPreference.upsert({
    where: { userId },
    create: { userId, ...data },
    update: data,
  });
  return toView(row);
}