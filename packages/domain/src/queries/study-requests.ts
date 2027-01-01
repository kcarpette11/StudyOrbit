import { prisma } from "@project/db";
import {
  CreateStudyRequest,
  type CreateStudyRequestInput,
  type UpdateStudyRequestInput,
} from "../schemas/study-request";

function toTimeValue(value: string) {
  return value.length === 5 ? `${value}:00` : value;
}

function toDatabaseData(input: CreateStudyRequestInput) {
  return {
    planDate: new Date(`${input.planDate}T00:00:00.000Z`),
    windowStart: toTimeValue(input.windowStart),
    windowEnd: toTimeValue(input.windowEnd),
    desiredStudyMin: input.desiredStudyMin,
    originLat: input.originLat ?? null,
    originLng: input.originLng ?? null,
    wantsMeal: input.wantsMeal,
    mealType: input.mealType ?? null,
  };
}

function toInputData(request: {
  planDate: Date;
  windowStart: Date | string;
  windowEnd: Date | string;
  desiredStudyMin: number;
  originLat: number | null;
  originLng: number | null;
  wantsMeal: boolean;
  mealType: string | null;
}) {
  const toClock = (value: Date | string) => {
    if (typeof value === "string") return value.slice(0, 5);
    return value.toISOString().slice(11, 16);
  };

  return {
    planDate: request.planDate.toISOString().slice(0, 10),
    windowStart: toClock(request.windowStart),
    windowEnd: toClock(request.windowEnd),
    desiredStudyMin: request.desiredStudyMin,
    originLat: request.originLat,
    originLng: request.originLng,
    wantsMeal: request.wantsMeal,
    mealType: request.mealType,
  };
}

export function listStudyRequests(userId: string) {
  return prisma.studyRequest.findMany({
    where: { userId },
    orderBy: [{ planDate: "asc" }, { windowStart: "asc" }],
  });
}

export function findStudyRequest(userId: string, requestId: string) {
  return prisma.studyRequest.findFirst({
    where: { id: requestId, userId },
  });
}

export async function createStudyRequest(userId: string, input: CreateStudyRequestInput) {
  const rows = await prisma.$queryRaw<Array<{
    id: string;
    userId: string;
    planDate: Date;
    windowStart: Date;
    windowEnd: Date;
    desiredStudyMin: number;
    originLat: number | null;
    originLng: number | null;
    wantsMeal: boolean;
    mealType: string | null;
    createdAt: Date;
    updatedAt: Date;
  }>>`
    INSERT INTO "StudyRequest"
      ("id", "userId", "planDate", "windowStart", "windowEnd", "desiredStudyMin", "originLat", "originLng", "wantsMeal", "mealType", "createdAt", "updatedAt")
    VALUES (
      gen_random_uuid()::text,
      ${userId},
      ${new Date(`${input.planDate}T00:00:00.000Z`)},
      ${toTimeValue(input.windowStart)},
      ${toTimeValue(input.windowEnd)},
      ${input.desiredStudyMin},
      ${input.originLat ?? null},
      ${input.originLng ?? null},
      ${input.wantsMeal},
      ${input.mealType ?? null},
      NOW(),
      NOW()
    )
    RETURNING *
  `;

  return rows[0];
}

export async function updateStudyRequest(
  userId: string,
  requestId: string,
  patch: UpdateStudyRequestInput,
) {
  const existing = await prisma.studyRequest.findFirst({
    where: { id: requestId, userId },
  });
  if (!existing) return { kind: "not-found" as const };

  // Validate merged state so PATCH cannot break cross-field request rules.
  const parsed = CreateStudyRequest.safeParse({ ...toInputData(existing), ...patch });
  if (!parsed.success) {
    return {
      kind: "invalid" as const,
      message: parsed.error.issues[0]?.message ?? "Invalid request",
    };
  }

  const rows = await prisma.$queryRaw<Array<{
    id: string;
    userId: string;
    planDate: Date;
    windowStart: Date;
    windowEnd: Date;
    desiredStudyMin: number;
    originLat: number | null;
    originLng: number | null;
    wantsMeal: boolean;
    mealType: string | null;
    createdAt: Date;
    updatedAt: Date;
  }>>`
    UPDATE "StudyRequest"
    SET
      "planDate" = ${new Date(`${parsed.data.planDate}T00:00:00.000Z`)},
      "windowStart" = ${toTimeValue(parsed.data.windowStart)},
      "windowEnd" = ${toTimeValue(parsed.data.windowEnd)},
      "desiredStudyMin" = ${parsed.data.desiredStudyMin},
      "originLat" = ${parsed.data.originLat ?? null},
      "originLng" = ${parsed.data.originLng ?? null},
      "wantsMeal" = ${parsed.data.wantsMeal},
      "mealType" = ${parsed.data.mealType ?? null},
      "updatedAt" = NOW()
    WHERE "id" = ${requestId} AND "userId" = ${userId}
    RETURNING *
  `;

  return { kind: "updated" as const, request: rows[0] };
}


export async function deleteStudyRequest(
  userId: string,
  requestId: string,
) {
  const result = await prisma.studyRequest.deleteMany({
    where: {
      id: requestId,
      userId,
    },
  });

  if (result.count === 0) {
    return { kind: "not-found" as const };
  }

  return { kind: "deleted" as const };
}
