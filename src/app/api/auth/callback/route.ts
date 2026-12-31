import { NextResponse } from "next/server";
import { appUrl } from "@/lib/hevy/config";
import { readSession, requestToken } from "@/lib/hevy/session";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const home = (result: string) => NextResponse.redirect(appUrl(request, `/?connect=${result}`));

  const session = await readSession();
  if (!session) return home("unavailable");
  const expected = session.state;
  delete session.state;
  await session.save();

  if (query.get("error")) return home("declined");
  const code = query.get("code");
  if (!code || !expected || query.get("state") !== expected) return home("failed");

  try {
    const token = await requestToken({ grant_type: "authorization_code", code });
    session.access = token.access_token;
    session.refresh = token.refresh_token;
    session.expiresAt = Date.now() + token.expires_in * 1000;
    session.userId = token.user_id;
    session.username = token.username;
    await session.save();
    return home("ok");
  } catch (error) {
    console.error("OAuth callback failed:", error instanceof Error ? error.message : "unknown");
    return home("failed");
  }
}
