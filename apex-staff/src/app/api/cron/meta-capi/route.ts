import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getGhlConfig } from "@/lib/ghl";
import { runMetaCapi } from "@/lib/metaCapi";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Called hourly by the database's scheduler (see migration 0052). Public, so it only runs with the
// same secret key as the GoHighLevel webhook.
//   ?dry=1        work out what is due and return the payload, send nothing
//   ?test=CODE    send to Events Manager's Test events tab only (not counted, not recorded)
export async function POST(request: Request) {
  const admin = createAdminClient();
  const ghl = await getGhlConfig(admin);
  const url = new URL(request.url);
  if (!ghl || url.searchParams.get("key") !== ghl.webhook_key) return NextResponse.json({ error: "bad key" }, { status: 401 });
  try {
    const result = await runMetaCapi(admin, {
      dryRun: url.searchParams.get("dry") === "1",
      testEventCode: url.searchParams.get("test") || undefined,
    });
    return NextResponse.json(result, { status: result.error ? 502 : 200 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "unknown error" }, { status: 500 });
  }
}
