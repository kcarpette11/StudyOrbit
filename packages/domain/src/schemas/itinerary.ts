
import { z } from "zod";

export const CreateItinerary = z.object({
  requestId: z.string().trim().min(1, "Study request ID is required"),
}).strict();

export type CreateItineraryInput = z.infer<typeof CreateItinerary>;
