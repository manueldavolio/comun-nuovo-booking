import { NextResponse } from "next/server";
import { cnCalendar, isCalendarDay } from "@/lib/cn-availability";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const resourceId = url.searchParams.get("resourceId");
  const date = url.searchParams.get("date");
  const minutes = Number(url.searchParams.get("minutes") || "60");

  if (!resourceId || !date || !isCalendarDay(date) || ![60, 90].includes(minutes)) {
    return NextResponse.json(
      { error: "Parametri non validi (resourceId, date, minutes)" },
      { status: 400 }
    );
  }
  try {
    const { slots } = await cnCalendar(resourceId, date, minutes);
    return NextResponse.json({ slots }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Calendario temporaneamente non disponibile." }, { status: 503 });
  }
}
