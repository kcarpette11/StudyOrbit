import { handlers } from "@project/auth";
import { log } from "@project/log";

function monitorAuth(handler: typeof handlers.GET): typeof handlers.GET {
  return async (request) => {
    const startedAt = performance.now();
    let status = 500;

    try {
      const response = await handler(request);
      status = response.status;
      return response;
    } finally {
      const fields = {
        route: "/api/auth/*",
        method: request.method,
        status,
        durationMs: Math.round(performance.now() - startedAt),
      };
      // Auth requests can carry OAuth codes and cookies. Log only these fields.
      if (status >= 500) log.error(fields, "Auth request completed");
      else if (status >= 400) log.warn(fields, "Auth request completed");
      else log.info(fields, "Auth request completed");
    }
  };
}

export const GET = monitorAuth(handlers.GET);
export const POST = monitorAuth(handlers.POST);
