import type { Metadata } from "next";
import Link from "next/link";
import { requireOwnerPage } from "@/lib/auth";
import { loadLightbox, loadScreening } from "@/lib/dailies-data";
import { loadSetScreen } from "@/lib/director-data";
import { signedUploadEndpoint } from "@/lib/files";
import { createClient } from "@/lib/supabase/server";
import { AppHeader } from "../app-header";
import s from "./dailies.module.css";
import { Lightbox } from "./lightbox";
import { ScreeningRoom } from "./screening";
import { SetRoom } from "./set-room";

export const metadata: Metadata = { title: "Dailies · Beat Sheet" };

/**
 * Dailies: the Lightbox (stills and the Soul Cinema prompt) and the Screening Room (?tab=screening),
 * which compares separate cuts (&cuts=) or one cut's A, B and C versions (&set=).
 */
export default async function DailiesPage({ searchParams }: PageProps<"/dailies">) {
  await requireOwnerPage();
  const q = await searchParams;
  const screening = q.tab === "screening";
  const supabase = await createClient();
  const set = screening && typeof q.set === "string" ? q.set : null;
  const body = set ? (
    <SetRoom screen={await loadSetScreen(supabase, set)} sets={(await loadScreening(supabase, "")).sets} />
  ) : screening ? (
    <ScreeningRoom {...await loadScreening(supabase, typeof q.cuts === "string" ? q.cuts : null)} />
  ) : (
    <Lightbox
      {...await loadLightbox(supabase)}
      storageEndpoint={signedUploadEndpoint(process.env.NEXT_PUBLIC_SUPABASE_URL!)}
      publishableKey={process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!}
    />
  );
  return (
    <div className={s.page}>
      <AppHeader current="Dailies" />
      <main className={s.main}>
        <div className={s.head}>
          <h1 className={s.h1}>Dailies</h1>
          <nav className={s.tabs} aria-label="Dailies">
            <Link href="/dailies" aria-current={screening ? undefined : "page"}>
              Lightbox
            </Link>
            <Link href="/dailies?tab=screening" aria-current={screening ? "page" : undefined}>
              Screening Room
            </Link>
          </nav>
        </div>
        {body}
      </main>
    </div>
  );
}
