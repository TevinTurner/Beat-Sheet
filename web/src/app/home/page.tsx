import type { Metadata } from "next";
import { attentionNow } from "@/lib/attention";
import { requireOwnerPage } from "@/lib/auth";
import { loadLibrary } from "@/lib/library-data";
import { Home } from "./home";

export const metadata: Metadata = { title: "Home · Beat Sheet" };

export default async function HomePage() {
  await requireOwnerPage();
  const { data, failed } = await loadLibrary();
  // Worked out fresh each time Home opens; nothing runs in the background.
  const items = attentionNow(data);
  return <Home data={data} loadError={failed} items={items} />;
}
