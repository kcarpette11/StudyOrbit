import { log } from "@project/log";

// Logs one structured line per /api/itineraries request. Only these fields are
// logged: itinerary bodies and user ids stay out of telemetry.
export async function logItineraryRequest(
  request: Request,
  handle: () => Promise<Response>,
): Promise<Response> {
  const startedAt = performance.now();
  let status = 500;

  try {
    const response = await handle();
    status = response.status;
    return response;
  } finally {
    const fields = {
      route: "/api/itineraries",
      method: request.method,
      status,
      durationMs: Math.round(performance.now() - startedAt),
    };
    if (status >= 500) log.error(fields, "Itinerary request completed");
    else if (status >= 400) log.warn(fields, "Itinerary request completed");
    else log.info(fields, "Itinerary request completed");
  }
}
