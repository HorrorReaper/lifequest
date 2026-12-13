/** JSON for the integration routes: never cached, never shared. */
export const integrationJson = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
