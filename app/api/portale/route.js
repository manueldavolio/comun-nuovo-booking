import { readPortal } from "@/lib/portale/server";
import { PortalInputError } from "@/lib/portale/catalog.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const reply = (data, status = 200) => Response.json(data, {
  status, headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" }
});

export async function GET(request) {
  const params = new URL(request.url).searchParams;
  const duration = params.get("minutes") ?? "60";
  if (params.getAll("date").length > 1 || params.getAll("minutes").length > 1 ||
      !["60", "90"].includes(duration)) {
    return reply({ error: "Verifica giorno e durata." }, 400);
  }
  try {
    return reply(await readPortal(params.get("date"), Number(duration)));
  } catch (error) {
    if (error instanceof PortalInputError) return reply({ error: error.message }, 400);
    return reply({ error: "Disponibilità temporaneamente non consultabili. Riprova tra poco." }, 503);
  }
}
