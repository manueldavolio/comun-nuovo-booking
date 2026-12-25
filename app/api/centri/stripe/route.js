import {stripeEndpoint} from "../../../../lib/centri/postgres.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request) {
  return stripeEndpoint(request);
}
