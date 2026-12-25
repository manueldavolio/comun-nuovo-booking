import { NextResponse } from "next/server";
import { isValidEmail, normalizeEmail } from "@/lib/booking-email";
import { cnSelection } from "@/lib/cn-availability";
import { calcTotalCents } from "@/lib/pricing";
import { supabase } from "@/lib/supabase";

type Body = {
  resourceId: string;
  startISO: string;
  endISO: string;
  minutes: number; // 60 o 90
  payMode: "FULL" | "DEPOSIT";
  userName: string;
  userEmail: string;
  userPhone?: string;
};

const DEPOSIT_CENTS = Number(process.env.BOOKING_DEPOSIT_CENTS || "500");

export async function POST(req: Request) {
  const body = (await req.json()) as Body;

  const userEmail = normalizeEmail(body?.userEmail ?? "");

  if (
    !body?.resourceId ||
    !body?.startISO ||
    !body?.endISO ||
    !body?.userName?.trim() ||
    !userEmail ||
    !isValidEmail(userEmail) ||
    !["FULL", "DEPOSIT"].includes(body.payMode) ||
    ![60, 90].includes(body.minutes)
  ) {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  if (process.env.CN_ONLINE_PAYMENTS !== "enabled" || !process.env.STRIPE_SECRET_KEY?.trim() || !process.env.STRIPE_WEBHOOK_SECRET?.trim()) {
    return NextResponse.json({ error: "Pagamento online non disponibile." }, { status: 503 });
  }
  const { stripe } = await import("@/lib/stripe");
  const selected = await cnSelection({ ...body, minutes: Number(body.minutes) }).catch(() => undefined);
  if (selected === undefined) {
    return NextResponse.json({ error: "Calendario temporaneamente non disponibile." }, { status: 503 });
  }
  if (!selected) {
    return NextResponse.json({ error: "Orario non più disponibile. Scegline un altro." }, { status: 409 });
  }

  const totalCents = calcTotalCents(selected.name, body.minutes, selected.startISO);
  const amountCents = body.payMode === "FULL" ? totalCents : DEPOSIT_CENTS;
  const userPhone = body.userPhone?.trim() || null;

  const { data: booking, error: bErr } = await supabase
    .from("bookings")
    .insert({
      resource_id: body.resourceId,
      user_name: body.userName.trim(),
      user_email: userEmail,
      user_phone: userPhone,
      start_ts: selected.startISO,
      end_ts: selected.endISO,
      status: "PENDING_PAYMENT",
      pay_mode: body.payMode,
      total_amount_cents: totalCents,
      deposit_amount_cents: DEPOSIT_CENTS,
      currency: "eur",
    })
    .select("id")
    .single();

  if (bErr) {
    return NextResponse.json(
      { error: "Slot non disponibile (già prenotato). Riprova." },
      { status: 409 }
    );
  }

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    payment_method_types: ["card"],
    line_items: [
      {
        price_data: {
          currency: "eur",
          product_data: {
            name:
              body.payMode === "FULL"
                ? `Prenotazione ${selected.name}`
                : `Caparra 5€ - ${selected.name}`,
          },
          unit_amount: amountCents,
        },
        quantity: 1,
      },
    ],
    success_url: `${baseUrl}/prenota?success=1`,
    cancel_url: `${baseUrl}/prenota?canceled=1`,
    metadata: {
      bookingId: booking.id,
      payMode: body.payMode,
      resourceName: selected.name,
    },
  });

  await supabase.from("bookings").update({ stripe_session_id: session.id }).eq("id", booking.id);

  return NextResponse.json({ checkoutUrl: session.url });
}
