import { sendBookingConfirmationEmails, type BookingEmailParams } from "@/lib/booking-email";

const CENTER_TIME_ZONE = "Europe/Rome";

function normalizePhoneForWhatsApp(phone: string) {
  const digits = (phone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("39")) return digits;
  if (digits.startsWith("0")) return `39${digits.slice(1)}`;
  return `39${digits}`;
}

export function formatBookingTimeLabel(startISO: string, endISO: string) {
  const start = new Date(startISO);
  const end = new Date(endISO);
  const startParts = getCenterDateParts(start);
  const endParts = getCenterDateParts(end);
  const dateLabel = `${startParts.day}/${startParts.month}/${startParts.year}`;
  const timeLabel = `${startParts.hour}:${startParts.minute} - ${endParts.hour}:${endParts.minute}`;
  return `${dateLabel} • ${timeLabel}`;
}

function getCenterDateParts(date: Date) {
  const parts = new Intl.DateTimeFormat("it-IT", {
    timeZone: CENTER_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";

  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
  };
}

export async function sendWhatsAppBookingConfirmation(params: {
  to: string;
  fieldName: string;
  timeLabel: string;
}): Promise<"accepted" | "unavailable" | "rejected" | "meta190" | "unconfirmed"> {
  const token = process.env.WHATSAPP_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();

  if (!token || !phoneNumberId) {
    console.warn("WhatsApp non configurato");
    return "unavailable";
  }

  const to = normalizePhoneForWhatsApp(params.to);
  if (!to) {
    console.warn("WhatsApp non inviato per numero non valido");
    return "unavailable";
  }

  try {
    const response = await fetch(
      `https://graph.facebook.com/v22.0/${phoneNumberId}/messages`,
      {
        method: "POST",
        signal: AbortSignal.timeout(5000),
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to,
          type: "template",
          template: {
            name: "prenotazione",
            language: { code: "it" },
            components: [
              {
                type: "body",
                parameters: [
                  { type: "text", text: params.fieldName },
                  { type: "text", text: params.timeLabel },
                ],
              },
            ],
          },
        }),
      }
    );

    // Keep message contents, identifiers and recipient details out of the logs.
    const json = await response.json().catch(() => null);
    if (!response.ok || json?.error) {
      const code = Number(json?.error?.code);
      console.error("WhatsApp rifiutato da Meta", { http: response.status, code: Number.isSafeInteger(code) ? code : null });
      if (code === 190) return "meta190";
      return response.status >= 500 ? "unconfirmed" : "rejected";
    }
    // Meta acceptance is not a delivery receipt. Never retry an ambiguous result.
    if (json?.messages?.[0]?.id) return "accepted";
    console.warn("Invio WhatsApp senza conferma di Meta");
    return "unconfirmed";
  } catch {
    console.warn("Invio WhatsApp non verificato per errore di rete o timeout");
    return "unconfirmed";
  }
}

/** Email obbligatorie per il flusso; WhatsApp opzionale se c'è il telefono. */
export async function notifyBookingConfirmed(
  params: BookingEmailParams & { userPhone?: string | null }
) {
  try {
    await sendBookingConfirmationEmails(params);
  } catch (e) {
    console.error("Errore invio email post-prenotazione:", e);
  }

  const phone = params.userPhone?.trim();
  if (!phone) return;

  try {
    await sendWhatsAppBookingConfirmation({
      to: phone,
      fieldName: params.fieldName,
      timeLabel: params.timeLabel,
    });
  } catch (e) {
    console.error("Errore invio WhatsApp post-prenotazione:", e);
  }
}

export async function upsertCustomerByPhone(
  name: string,
  phone: string,
  bookingDateISO: string,
  supabase: import("@supabase/supabase-js").SupabaseClient
) {
  const trimmedPhone = phone.trim();
  if (!trimmedPhone) return;

  const { data: existing, error: findError } = await supabase
    .from("customers")
    .select("id, bookings_count")
    .eq("phone", trimmedPhone)
    .maybeSingle();

  if (findError) throw new Error(findError.message);

  if (!existing) {
    const { error: insertError } = await supabase.from("customers").insert({
      name,
      phone: trimmedPhone,
      first_booking_at: bookingDateISO,
      last_booking_at: bookingDateISO,
      bookings_count: 1,
    });
    if (insertError) throw new Error(insertError.message);
    return;
  }

  const { error: updateError } = await supabase
    .from("customers")
    .update({
      name,
      last_booking_at: bookingDateISO,
      bookings_count: (existing.bookings_count ?? 0) + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("id", existing.id);

  if (updateError) throw new Error(updateError.message);
}
