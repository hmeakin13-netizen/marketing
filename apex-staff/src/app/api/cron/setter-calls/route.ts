import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getGhlConfig } from "@/lib/ghl";
import { runSetterSync } from "@/lib/setterSync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Called every 5 minutes by the database's scheduler (see migration 0042). Public, so it only runs
// with the same secret key as the GoHighLevel webhook.
export async function POST(request: Request) {
  const admin = createAdminClient();
  const config = await getGhlConfig(admin);
  if (!config) return NextResponse.json({ error: "not connected" }, { status: 503 });
  if (new URL(request.url).searchParams.get("key") !== config.webhook_key) return NextResponse.json({ error: "bad key" }, { status: 401 });
  return NextResponse.json(await runSetterSync(admin));
}
