import { connection } from "next/server";
import { credentials } from "@/lib/hevy/config";
import { readSession } from "@/lib/hevy/session";

export async function GET() {
  // Without this, a build that runs before the credentials are set would freeze the answer.
  await connection();
  const session = await readSession();
  const user = session?.refresh && session.userId ? { id: session.userId, username: session.username ?? "" } : null;
  return Response.json({ available: credentials() !== null, user }, { headers: { "Cache-Control": "no-store" } });
}
