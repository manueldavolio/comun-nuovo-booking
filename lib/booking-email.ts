import { Resend } from "resend";

export type BookingEmailParams = {
  customerEmail: string;
  customerName: string;
  fieldName: string;
  timeLabel: string;
  bookingId?: string;
  totalCents?: number | null;
  userPhone?: string | null;
};

const resend = process.env.RESEND_API_KEY
  ? new Resend(process.env.RESEND_API_KEY)
  : null;

export function normalizeEmail(email: string) {
  return (email || "").trim().toLowerCase();
}

export function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email));
}

function bookingFromAddress() {
  return (
    process.env.BOOKING_EMAIL_FROM ||
    process.env.RESEND_FROM_EMAIL ||
    "Comun Nuovo <onboarding@resend.dev>"
  );
}

function adminNotificationEmail() {
  return process.env.ADMIN_EMAIL || "info@asibergamo.it";
}

function formatEuro(cents: number | null | undefined) {
  if (cents == null) return null;
  return `${(cents / 100).toFixed(2)} €`;
}

function printable(input: BookingEmailParams) {
  function escape(value: string) {
    return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"',"&quot;").replaceAll("'", "&#39;");
  }
  return {...input,customerName:escape(input.customerName),customerEmail:escape(input.customerEmail),
    fieldName:escape(input.fieldName),userPhone:escape(input.userPhone||""),timeLabel:escape(input.timeLabel)};
}

function customerHtml(params: BookingEmailParams) {
  const total = formatEuro(params.totalCents);
  return `
    <h2>Prenotazione confermata</h2>
    <p>Ciao <b>${params.customerName}</b>,</p>
    <p>La tua prenotazione è confermata.</p>
    <p><b>Spazio:</b> ${params.fieldName}</p>
    <p><b>Orario:</b> ${params.timeLabel}</p>
    ${total ? `<p><b>Importo:</b> ${total}</p>` : ""}
    <p style="margin-top:16px;opacity:0.85;">Comun Nuovo – Bergamo</p>
  `;
}

function adminHtml(params: BookingEmailParams) {
  const siteUrl=process.env.NEXT_PUBLIC_SITE_URL||process.env.NEXT_PUBLIC_BASE_URL||"";
  const agenda=/^https:\/\/[a-z0-9.-]+\/?$/i.test(siteUrl)&&!/^https:\/\/(www\.)?tapandplay\.it\/?$/i.test(siteUrl)
    ? siteUrl.replace(/\/$/,"")+"/admin/calendario"
    : "https://tapandplay.it/area?vista=admin&amp;center=comun-nuovo";
  return `
    <h2>Nuova prenotazione</h2>
    <p><b>Spazio</b> ${params.fieldName}</p>
    <p><b>Orario</b> ${params.timeLabel}</p>
    <p>Accedi all’agenda riservata per consultare i dettagli.</p>
    <p><a href="${agenda}">Apri l’agenda</a></p>
  `;
}

/** Invia conferma al cliente e notifica interna. Non lancia errori verso il chiamante. */
export async function sendBookingConfirmationEmails(
  params: BookingEmailParams
): Promise<void> {
  if (!resend) {
    console.log("Email non inviate: RESEND_API_KEY mancante");
    return;
  }

  const to = normalizeEmail(params.customerEmail);
  if (!isValidEmail(to)) {
    console.log("Email cliente non inviata: indirizzo non valido");
    return;
  }

  const subjectBase = `${params.fieldName} – ${params.timeLabel}`;

  try {
    const customerResult = await resend.emails.send({
      from: bookingFromAddress(),
      to,
      subject: `Conferma prenotazione: ${subjectBase}`,
      html: customerHtml(printable(params)),
    });
    if (customerResult.error) {
      console.error("Errore email conferma cliente.");
    }
  } catch {
    console.error("Errore invio email conferma cliente.");
  }

  try {
    const adminResult = await resend.emails.send({
      from: bookingFromAddress(),
      to: adminNotificationEmail(),
      subject: `Nuova prenotazione: ${subjectBase}`,
      html: adminHtml(printable(params)),
    });
    if (adminResult.error) {
      console.error("Errore email notifica admin.");
    }
  } catch {
    console.error("Errore invio email notifica admin.");
  }
}
