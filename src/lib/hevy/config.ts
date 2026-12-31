import "server-only";
import { createHash } from "node:crypto";

/** Endpoints and scopes from https://developers.hevy.com/authentication. The URLs can point at the local mock. */
export const HEVY_WEB = process.env.HEVY_WEB_URL ?? "https://hevy.com";
export const HEVY_API = process.env.HEVY_API_URL ?? "https://api.hevyapp.com";

export function credentials() {
  const id = process.env.HEVY_CLIENT_ID;
  const secret = process.env.HEVY_CLIENT_SECRET;
  if (!id || !secret) return null;
  // One secret to look after instead of two. Rotating it at Hevy also signs everyone out here.
  const cookieKey = createHash("sha256").update(`contour session cookie:${secret}`).digest("hex");
  return { id, secret, cookieKey };
}

/** Where this copy lives. On Vercel that is always the production address, the only one Hevy knows. */
export function appUrl(request: Request, path: string): URL {
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return new URL(path, process.env.APP_URL || (vercel ? `https://${vercel}` : request.url));
}

/** Must match a redirect URI registered on the Hevy OAuth app exactly. */
export const redirectUri = (request: Request) => appUrl(request, "/api/auth/callback").toString();
