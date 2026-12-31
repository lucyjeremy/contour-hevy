import "server-only";

/** Endpoints and scopes from https://developers.hevy.com/authentication. The URLs can point at the local mock. */
export const HEVY_WEB = process.env.HEVY_WEB_URL ?? "https://hevy.com";
export const HEVY_API = process.env.HEVY_API_URL ?? "https://api.hevyapp.com";

export function credentials() {
  const id = process.env.HEVY_CLIENT_ID;
  const secret = process.env.HEVY_CLIENT_SECRET;
  const sessionSecret = process.env.SESSION_SECRET;
  if (!id || !secret || !sessionSecret || sessionSecret.length < 32) return null;
  return { id, secret, sessionSecret };
}

/** Must match a redirect URI registered on the Hevy OAuth app exactly. */
export function redirectUri(request: Request) {
  const base = process.env.APP_URL ?? new URL(request.url).origin;
  return new URL("/api/auth/callback", base).toString();
}
