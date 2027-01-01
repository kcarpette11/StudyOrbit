import { prisma } from "@project/db";
import { getPreferences } from "./preferences";
import type { GenerateItineraryInput, PlannedPlaceInput } from "./schemas/generate-itinerary";

type Coordinates = { latitude: number; longitude: number };
type PlanBlock = {
  itemType: "study" | "meal" | "transit" | "buffer";
  start: number;
  end: number;
  venue: PlannedPlaceInput | null;
  notes: string;
};

const EARTH_RADIUS_METERS = 6_371_000;
const MODE_SPEED_METERS_PER_MINUTE = {
  walk: 80,
  transit: 250,
  bike: 240,
  drive: 350,
} as const;

function distanceMeters(a: Coordinates, b: Coordinates) {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(b.latitude - a.latitude);
  const dLng = radians(b.longitude - a.longitude);
  const value =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(a.latitude)) *
      Math.cos(radians(b.latitude)) *
      Math.sin(dLng / 2) ** 2;
  return EARTH_RADIUS_METERS * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

function estimateTravelMinutes(distance: number, mode: keyof typeof MODE_SPEED_METERS_PER_MINUTE) {
  if (distance < 1) return 0;
  // A transparent planning estimate from straight-line distance and an average
  // speed. This is not turn-by-turn routing or a live traffic estimate.
  return Math.max(1, Math.ceil((distance / MODE_SPEED_METERS_PER_MINUTE[mode]) * 1.2));
}

function clockMinutes(value: Date | string) {
  const text = typeof value === "string" ? value : value.toISOString();
  const match = text.match(/(\d{2}):(\d{2})/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : 0;
}

function clockDate(planDate: Date, minutes: number) {
  const date = planDate.toISOString().slice(0, 10);
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return new Date(`${date}T${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:00.000Z`);
}

function formatDistance(meters: number) {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`;
}

function buildBlocks(
  request: {
    planDate: Date;
    windowStart: Date | string;
    windowEnd: Date | string;
    desiredStudyMin: number;
    wantsMeal: boolean;
    mealType: string | null;
    originLat: number | null;
    originLng: number | null;
  },
  input: GenerateItineraryInput,
  preferences: Awaited<ReturnType<typeof getPreferences>>,
) {
  const origin = { latitude: request.originLat!, longitude: request.originLng! };
  const studyCoordinates = {
    latitude: input.studySpot.latitude,
    longitude: input.studySpot.longitude,
  };
  const mode = preferences.transitMode;
  const outboundDistance = distanceMeters(origin, studyCoordinates);
  const outboundMinutes = estimateTravelMinutes(outboundDistance, mode);
  const mealDistance = input.mealSpot
    ? distanceMeters(studyCoordinates, {
        latitude: input.mealSpot.latitude,
        longitude: input.mealSpot.longitude,
      })
    : 0;
  const mealWalkMinutes = input.mealSpot ? estimateTravelMinutes(mealDistance, "walk") : 0;
  const mealTravelMinutes = input.mealSpot ? estimateTravelMinutes(mealDistance, mode) : 0;
  const mealDuration = input.mealSpot
    ? request.mealType === "coffee" ? 20 : 45
    : 0;
  const buffer = preferences.bufferMin;
  const start = clockMinutes(request.windowStart);
  const end = clockMinutes(request.windowEnd);
  const totalStudy = request.desiredStudyMin;
  const firstStudy = input.mealSpot ? Math.ceil(totalStudy / 2) : totalStudy;
  const secondStudy = totalStudy - firstStudy;
  const travelTotal = outboundMinutes + (input.mealSpot ? mealTravelMinutes * 2 : 0);
  const bufferTotal = buffer * (input.mealSpot ? 3 : 1);
  const totalRequired = travelTotal + bufferTotal + totalStudy + mealDuration;

  if (preferences.maxCommuteMin !== null && outboundMinutes > preferences.maxCommuteMin) {
    return {
      error: `The estimated trip to this study spot is ${outboundMinutes} minutes, above your ${preferences.maxCommuteMin}-minute commute preference. Choose a closer spot.`,
    } as const;
  }

  if (input.mealSpot && mealWalkMinutes > preferences.maxFoodWalkMin) {
    return {
      error: `That food option is beyond your ${preferences.maxFoodWalkMin}-minute walking preference. Choose a closer option.`,
    } as const;
  }

  if (totalRequired > end - start) {
    return {
      error: `This plan needs about ${totalRequired} minutes, but your time window has ${end - start} minutes. Choose a closer study spot, remove the meal, reduce the buffer, or extend your time window.`,
    } as const;
  }

  const blocks: PlanBlock[] = [];
  let cursor = start;
  const add = (itemType: PlanBlock["itemType"], duration: number, venue: PlannedPlaceInput | null, notes: string) => {
    if (duration <= 0) return;
    blocks.push({ itemType, start: cursor, end: cursor + duration, venue, notes });
    cursor += duration;
  };
  const addTravel = (distance: number, duration: number, destination: PlannedPlaceInput, label: string) => {
    if (duration > 0) add("transit", duration, destination, `${label}: about ${formatDistance(distance)} and ${duration} min by ${mode}. Straight-line estimate, not live routing.`);
    add("buffer", buffer, destination, `${buffer} min transition buffer from your saved preferences.`);
  };

  addTravel(outboundDistance, outboundMinutes, input.studySpot, `Travel to ${input.studySpot.name}`);
  add("study", firstStudy, input.studySpot, `${firstStudy} min focused study at ${input.studySpot.name}.`);

  if (input.mealSpot) {
    addTravel(mealDistance, mealTravelMinutes, input.mealSpot, `Travel to ${input.mealSpot.name}`);
    add("meal", mealDuration, input.mealSpot, `${mealDuration} min ${request.mealType ?? "meal"} break at ${input.mealSpot.name}. Dietary suitability is not verified by OpenStreetMap.`);
    addTravel(mealDistance, mealTravelMinutes, input.studySpot, `Return to ${input.studySpot.name}`);
    add("study", secondStudy, input.studySpot, `${secondStudy} min focused study at ${input.studySpot.name}.`);
  }

  return {
    blocks,
    totalStudyMin: totalStudy,
    totalTransitMin: travelTotal,
    totalBufferMin: bufferTotal,
    endTime: cursor,
    estimatedOutboundMin: outboundMinutes,
    estimatedMealWalkMin: mealTravelMinutes,
    outboundDistanceMeters: Math.round(outboundDistance),
    mealDistanceMeters: Math.round(mealDistance),
  } as const;
}

export async function generateItinerary(
  userId: string,
  itineraryId: string,
  input: GenerateItineraryInput,
) {
  const itinerary = await prisma.itinerary.findFirst({
    where: { id: itineraryId, userId },
    include: { request: true },
  });
  if (!itinerary) return { kind: "not-found" as const };

  const request = itinerary.request;
  if (request.originLat === null || request.originLng === null) {
    return { kind: "invalid" as const, message: "Add a starting location to your study request before generating a plan." };
  }
  if (input.mealSpot && !request.wantsMeal) {
    return { kind: "invalid" as const, message: "This study request does not include a meal break. Edit the request to add one first." };
  }

  const preferences = await getPreferences(userId);
  const plan = buildBlocks(request, input, preferences);
  if ("error" in plan) return { kind: "invalid" as const, message: plan.error };

  const saved = await prisma.$transaction(async (tx) => {
    const saveVenue = async (place: PlannedPlaceInput, isStudySpot: boolean, isFoodSpot: boolean) => {
      return tx.venue.upsert({
        where: { externalPlaceId: `osm:${place.placeId}` },
        create: {
          externalPlaceId: `osm:${place.placeId}`,
          name: place.name,
          venueType: place.category,
          address: place.address,
          lat: place.latitude,
          lng: place.longitude,
          isStudySpot,
          isFoodSpot,
          lastSyncedAt: new Date(),
        },
        update: {
          name: place.name,
          venueType: place.category,
          address: place.address,
          lat: place.latitude,
          lng: place.longitude,
          isStudySpot,
          isFoodSpot,
          lastSyncedAt: new Date(),
        },
      });
    };

    const studyVenue = await saveVenue(input.studySpot, true, false);
    const mealVenue = input.mealSpot
      ? await saveVenue(input.mealSpot, false, true)
      : null;

    await tx.itineraryItem.deleteMany({ where: { itineraryId } });
    await tx.itineraryItem.createMany({
      data: plan.blocks.map((block, index) => {
        const venue = block.venue?.placeId === input.studySpot.placeId
          ? studyVenue
          : block.venue?.placeId === input.mealSpot?.placeId
            ? mealVenue
            : null;
        return {
          itineraryId,
          venueId: venue?.id ?? null,
          sequence: index + 1,
          itemType: block.itemType,
          startTime: clockDate(request.planDate, block.start),
          endTime: clockDate(request.planDate, block.end),
          matchScore: block.itemType === "study"
            ? Math.max(0, Math.min(100, Math.round(
                (input.studySpot.category === "library" ? 100 : input.studySpot.category === "study_room" ? 92 : 78) -
                plan.outboundDistanceMeters / 5000 * 20,
              )))
            : null,
          notes: block.notes,
        };
      }),
    });

    return tx.itinerary.update({
      where: { id: itineraryId },
      data: {
        totalStudyMin: plan.totalStudyMin,
        totalTransitMin: plan.totalTransitMin,
        // a day with a schedule is the user's plan, no longer a draft
        status: "confirmed",
      },
      include: {
        items: {
          orderBy: { sequence: "asc" },
          include: { venue: true },
        },
      },
    });
  });

  return {
    kind: "generated" as const,
    itinerary: saved,
    estimates: {
      ...plan,
      mode: preferences.transitMode,
      bufferMinPerTransfer: preferences.bufferMin,
      estimationMethod: "straight-line distance with average mode speeds; not live routing or traffic",
    },
  };
}
