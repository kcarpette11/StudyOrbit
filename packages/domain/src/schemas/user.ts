import { z } from "zod";

// The rules. Anything not listed here is not allowed in.
export const CreateUser = z.object({
    email: z.string().trim().min(1, "Email is required").toLowerCase().email("Enter a valid email").max(254),
    name: z.string().trim().min(1, "Name is required").max(100),
    homeAddress: z.string().trim().min(1).max(300).optional(),
    homeLat: z.number().min(-90).max(90).optional(),
    homeLng: z.number().min(-180).max(180).optional(),
    timezone: z.string().refine((tz) => {
        try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; }
        catch { return false; }
      }, "Unknown timezone").optional(),
  })
  .refine(
    (d) => (d.homeLat === undefined) === (d.homeLng === undefined),
    { message: "homeLat and homeLng must be sent together", path: ["homeLng"] },
  );

export type CreateUserInput = z.infer<typeof CreateUser>;