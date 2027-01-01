import { z } from "zod";

const PlaceForPlan = z.object({
  placeId: z.string().regex(/^(node|way|relation)\/\d+$/, "Place must have a valid OpenStreetMap ID."),
  name: z.string().trim().min(1).max(160),
  address: z.string().trim().max(300).nullable(),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  category: z.enum(["library", "cafe", "coffee_shop", "restaurant", "study_room"]),
}).strict();

export const GenerateItineraryInput = z.object({
  studySpot: PlaceForPlan.refine(
    (place) => ["library", "cafe", "coffee_shop", "study_room"].includes(place.category),
    "Choose a library, café, or study space.",
  ),
  mealSpot: PlaceForPlan.nullable().optional(),
}).strict().superRefine((input, ctx) => {
  if (input.mealSpot && !["restaurant", "cafe", "coffee_shop"].includes(input.mealSpot.category)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["mealSpot", "category"],
      message: "Choose a restaurant or café for the meal break.",
    });
  }
});

export type GenerateItineraryInput = z.infer<typeof GenerateItineraryInput>;
export type PlannedPlaceInput = z.infer<typeof PlaceForPlan>;
