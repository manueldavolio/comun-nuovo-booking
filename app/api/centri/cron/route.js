import {cronEndpoint} from "../../../../lib/centri/postgres.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request) {
  return cronEndpoint(request);
}
export const POST = GET;
