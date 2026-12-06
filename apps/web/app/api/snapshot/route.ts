import { snapshotReplacer } from "@q-grade/core";
import { history, snapshot } from "@/lib/data";

export async function GET() {
  if (!snapshot) return Response.json({ error: "no snapshot; run pnpm scan" }, { status: 404 });
  const body = JSON.stringify({ snapshot, history: history() }, snapshotReplacer);
  return new Response(body, { headers: { "content-type": "application/json" } });
}
