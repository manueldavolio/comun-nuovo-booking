import {centersEndpoint} from "../../../lib/centri/postgres.mjs";
import {importAction} from "../../../lib/centri/import.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request) {
  return centersEndpoint(request,importAction);
}
