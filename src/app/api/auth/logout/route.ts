import { readSession } from "@/lib/hevy/session";

export async function POST(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return new Response(null, { status: 403 });
  const session = await readSession();
  session?.destroy();
  return new Response(null, { status: 204 });
}
