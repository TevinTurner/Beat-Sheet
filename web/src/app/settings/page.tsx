import type { Metadata } from "next";
import { capFrom, monthStart, type AiUsageRow } from "@/lib/ai-usage";
import { requireOwnerPage } from "@/lib/auth";
import { signedUploadEndpoint, THUMB_SECONDS } from "@/lib/files";
import { createClient } from "@/lib/supabase/server";
import { loadWatermarks } from "@/lib/watermark-data";
import { loadSeriesFonts } from "@/lib/font-data";
import { SettingsScreen } from "./settings";

export const metadata: Metadata = { title: "Settings · Beat Sheet" };

export default async function SettingsPage() {
  await requireOwnerPage();
  const supabase = await createClient();
  const watermarks = await loadWatermarks(supabase);
  // The live preview uses your latest still, if you have one with a thumbnail.
  const { data: still } = await supabase
    .from("files")
    .select("thumb_path")
    .eq("kind", "still")
    .eq("status", "ready")
    .is("source_file_id", null)
    .is("deleted_at", null)
    .not("thumb_path", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const preview = still?.thumb_path
    ? (await supabase.storage.from("vault").createSignedUrl(still.thumb_path, THUMB_SECONDS)).data?.signedUrl
    : null;

  // Usage: this month's AI calls, newest first, and the cap.
  const { data: seriesRows } = await supabase
    .from("series")
    .select("id, title")
    .is("deleted_at", null)
    .order("created_at", { ascending: true });
  const fontSeries = seriesRows ?? [];
  const [{ data: calls }, { data: saved }, fonts] = await Promise.all([
    supabase
      .from("ai_usage")
      .select("id, created_at, purpose, label, batch, status, estimate_usd, cost_usd")
      .gte("created_at", monthStart())
      .order("created_at", { ascending: false })
      .limit(500),
    supabase.from("settings").select("data").maybeSingle(),
    loadSeriesFonts(
      supabase,
      fontSeries.map((x) => x.id),
    ),
  ]);

  return (
    <SettingsScreen
      usage={{ rows: (calls ?? []) as AiUsageRow[], capUsd: capFrom(saved?.data) }}
      watermarks={watermarks}
      fontSeries={fontSeries}
      fonts={fonts}
      previewUrl={preview ?? null}
      storageEndpoint={signedUploadEndpoint(process.env.NEXT_PUBLIC_SUPABASE_URL!)}
      publishableKey={process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!}
    />
  );
}
