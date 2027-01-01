
import { prisma } from "@project/db";

export async function createItinerary(
  userId: string,
  requestId: string,
) {
  // Find the study request owned by this user.
  const studyRequest = await prisma.studyRequest.findFirst({
    where: { id: requestId, userId },
    select: {
      id: true,
      userId: true,
      planDate: true,
    },
  });

  if (!studyRequest) {
    return { kind: "not-found" as const };
  }

  // Check whether an itinerary already exists for this request.
  const existing = await prisma.itinerary.findUnique({
    where: { requestId },
    select: { id: true },
  });

  if (existing) {
    return { kind: "already-exists" as const };
  }

  // Create the draft itinerary.
  try {
    const itinerary = await prisma.itinerary.create({
      data: {
        requestId: studyRequest.id,
        userId: studyRequest.userId,
        planDate: studyRequest.planDate,
        status: "draft",
      },
      include: {
        items: {
          orderBy: { sequence: "asc" },
        },
      },
    });

    return { kind: "created" as const, itinerary };
  } catch (error) {
    // Handle a duplicate created by a concurrent request.
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return { kind: "already-exists" as const };
    }

    throw error;
  }
}

export function listItineraries(userId: string) {
  return prisma.itinerary.findMany({
    where: { userId },
    orderBy: [{ planDate: "asc" }, { createdAt: "asc" }],
    include: {
      request: {
        select: {
          windowStart: true,
          windowEnd: true,
          wantsMeal: true,
          mealType: true,
        },
      },
      items: {
        orderBy: { sequence: "asc" },
        include: { venue: true },
      },
    },
  });
}

export function findItinerary(
  userId: string,
  itineraryId: string,
) {
  return prisma.itinerary.findFirst({
    where: {
      id: itineraryId,
      userId,
    },
    include: {
      request: {
        select: {
          windowStart: true,
          windowEnd: true,
          wantsMeal: true,
          mealType: true,
        },
      },
      items: {
        orderBy: { sequence: "asc" },
        include: { venue: true },
      },
    },
  });
}

export async function deleteItinerary(userId: string, itineraryId: string) {
  const result = await prisma.itinerary.deleteMany({
    where: { id: itineraryId, userId },
  });

  return result.count > 0
    ? { kind: "deleted" as const }
    : { kind: "not-found" as const };
}
