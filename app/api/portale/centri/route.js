import {areaRequest} from "@/lib/portale/access.mjs";
import {services} from "@/lib/portale/session";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request){return areaRequest(request,services,"directory")}
