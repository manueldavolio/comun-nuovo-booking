import {exitGuest} from "@/lib/centri/comun-nuovo.mjs";
export const runtime="nodejs";
export async function POST(request){return exitGuest(request)}
