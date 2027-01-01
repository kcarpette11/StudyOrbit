import { z } from "zod";

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

const calendarDate = z.string().refine((value) => {
  if (!datePattern.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.toISOString().slice(0, 10) === value;
}, "Enter a valid YYYY-MM-DD date");

const localTime = z.string().regex(timePattern, "Enter a valid HH:mm time");

const fields = z.object({
  planDate: calendarDate,
  windowStart: localTime,
  windowEnd: localTime,
  desiredStudyMin: z.number().int().positive(),
  originLat: z.number().min(-90).max(90).nullable().optional(),
  originLng: z.number().min(-180).max(180).nullable().optional(),
  wantsMeal: z.boolean().optional(),
  mealType: z.enum(["coffee", "lunch", "dinner"]).nullable().optional(),
}).strict();

export const CreateStudyRequest = fields
  .extend({ wantsMeal: z.boolean().default(false) })
  .superRefine((input, context) => {
    const planDate = new Date(`${input.planDate}T00:00:00.000Z`);
    const todayUtc = new Date().toISOString().slice(0, 10);
    if (planDate.toISOString().slice(0, 10) < todayUtc) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Plan date must be today or later (UTC)",
        path: ["planDate"],
      });
    }

    const [startHours, startMinutes] = input.windowStart.split(":").map(Number);
    const [endHours, endMinutes] = input.windowEnd.split(":").map(Number);
    const start = startHours * 60 + startMinutes;
    const end = endHours * 60 + endMinutes;

    if (end <= start) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Window end must be after window start",
        path: ["windowEnd"],
      });
    } else if (input.desiredStudyMin > end - start) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Study duration must fit inside the time window",
        path: ["desiredStudyMin"],
      });
    }

    const hasOriginLat = input.originLat !== undefined && input.originLat !== null;
    const hasOriginLng = input.originLng !== undefined && input.originLng !== null;
    if (hasOriginLat !== hasOriginLng) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Origin latitude and longitude must be sent together",
        path: [hasOriginLat ? "originLng" : "originLat"],
      });
    }

    const mealType = input.mealType ?? undefined;
    if (input.wantsMeal && mealType === undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Meal type is required when a meal is requested",
        path: ["mealType"],
      });
    } else if (!input.wantsMeal && mealType !== undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Meal type is only allowed when a meal is requested",
        path: ["mealType"],
      });
    }
  });

export const UpdateStudyRequest = fields.partial().strict();

export type CreateStudyRequestInput = z.infer<typeof CreateStudyRequest>;
export type UpdateStudyRequestInput = z.infer<typeof UpdateStudyRequest>;