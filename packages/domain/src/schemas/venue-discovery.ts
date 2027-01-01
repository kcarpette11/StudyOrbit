import { z } from "zod";

// Live discovery must be anchored to a browser location or a typed place.
// We never guess a student's location from the server's IP address.
export const DiscoverVenuesQuery = z
  .object({
    // Treat an explicitly blank query parameter as invalid instead of coercing it to 0.
    // Missing coordinates remain optional, and the numeric value 0 stays valid.
    lat: z.preprocess(
      (value) => (typeof value === "string" && value.trim() === "" ? Number.NaN : value),
      z.coerce.number().finite().min(-90).max(90).optional(),
    ),
    lng: z.preprocess(
      (value) => (typeof value === "string" && value.trim() === "" ? Number.NaN : value),
      z.coerce.number().finite().min(-180).max(180).optional(),
    ),
    radius: z.coerce.number().int().min(100).max(10_000).default(5_000),
    type: z.enum(["library", "cafe", "restaurant", "coffee_shop", "study_room", "study_spot"]).optional(),
    q: z.string().trim().min(1).max(80).optional(),
    location: z.string().trim().min(2).max(120).optional(),
    limit: z.coerce.number().int().min(1).max(20).default(20),
  })
  .superRefine((input, ctx) => {
    const hasLat = input.lat !== undefined;
    const hasLng = input.lng !== undefined;

    if (hasLat !== hasLng) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [hasLat ? "lng" : "lat"],
        message: "Latitude and longitude must be supplied together.",
      });
    }

    if (!hasLat && !input.location) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["location"],
        message: "Share your location or enter a city/neighborhood to search.",
      });
    }
  });

export type DiscoverVenuesFilters = z.infer<typeof DiscoverVenuesQuery>;
