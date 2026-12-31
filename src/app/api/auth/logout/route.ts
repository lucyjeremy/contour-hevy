import { readSession } from "@/lib/hevy/session";

export async function POST() {
  const session = await readSession();
  session?.destroy();
  return new Response(null, { status: 204 });
}
