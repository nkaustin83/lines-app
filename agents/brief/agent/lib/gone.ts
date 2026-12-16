// What a door that is shut answers. No eve import, so a test can hold it.

/**
 * The answer eve gives a route that is not there, word for word, so from outside a shut door cannot be told from none.
 * Read from production, Dec 16: the same status, type, and body for every method, and no body for HEAD.
 */
export function noSuchRoute(request: Request): Response {
  const body = JSON.stringify({ error: true, status: 404, message: `Cannot find any route matching [${request.method}] ${request.url}` }, null, 2);
  return new Response(request.method === "HEAD" ? null : body, { status: 404, headers: { "content-type": "application/json; charset=utf-8" } });
}

/** The spike's door is open on this machine alone, with LINES_SPIKE at 1: never where VERCEL_ENV is set, to any value. */
export const spikeIsOpen = (env: Record<string, string | undefined> = process.env): boolean => env.LINES_SPIKE === "1" && env.VERCEL_ENV === undefined;
