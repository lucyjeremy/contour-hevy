import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { appUrl, credentials, HEVY_WEB, redirectUri } from "@/lib/hevy/config";
import { readSession } from "@/lib/hevy/session";

export async function GET(request: Request) {
  const c = credentials();
  const session = await readSession();
  if (!c || !session) return NextResponse.redirect(appUrl(request, "/?connect=unavailable"));
  session.state = randomBytes(24).toString("base64url");
  await session.save();
  const url = new URL("/oauth/authorize", HEVY_WEB);
  url.searchParams.set("client_id", c.id);
  url.searchParams.set("redirect_uri", redirectUri(request));
  url.searchParams.set("state", session.state);
  return NextResponse.redirect(url);
}
