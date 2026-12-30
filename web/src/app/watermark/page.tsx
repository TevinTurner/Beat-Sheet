import type { Metadata } from "next";
import { requireOwnerPage } from "@/lib/auth";
import { loadStation } from "@/lib/watermark-data";
import { workerReady } from "@/lib/worker";
import { Station } from "./station";

export const metadata: Metadata = { title: "Watermark · Beat Sheet" };

export default async function WatermarkPage({ searchParams }: PageProps<"/watermark">) {
  await requireOwnerPage();
  const station = await loadStation();
  // The library's file menu links here with ?files=<id>,<id> to start with those chosen.
  const q = await searchParams;
  const asked = typeof q.files === "string" ? q.files.split(",") : [];
  const preselect = asked.filter((id) => station.candidates.some((c) => c.id === id));
  return <Station {...station} preselect={preselect} workerReady={workerReady()} />;
}
