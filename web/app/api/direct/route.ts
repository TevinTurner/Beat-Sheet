import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { DIRECTOR_MODEL, MONTHLY_CAP_USD, costUsd, type Usage } from "@/lib/ai-cost";
import { fail, guard } from "@/lib/api";
import { SYSTEM_PROMPT, buildUserContent } from "@/lib/director-prompt";
import {
  BeatSheetPlanSchema,
  DirectRequestSchema,
  plainText,
  sanitizePlan,
  type BeatSheetPlan,
} from "@/lib/edl-schema";
import { checkPlan, repairPlan } from "@/lib/plan-checks";
import { DirectorNoteSchema } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** A cut with a retry can take a couple of minutes. */
export const maxDuration = 300;

/** Requests stay well under Vercel's 4.5 MB body limit: metadata, transcripts and small stills only. */
const MAX_BODY = 4_000_000;
const ATTEMPTS = 2;

export type DirectEvent =
  | { type: "stage"; stage: "playbook" | "posters" | "checking" | "retry" }
  | {
      type: "done";
      plan: BeatSheetPlan;
      projectId: string | null;
      costUsd: number;
      monthUsd: number;
      capUsd: number;
      warnings: string[];
    }
  | { type: "error"; error: string };

function source(s: { name: string; size: number; footageId?: string | null }) {
  return { name: plainText(s.name, 200), size: s.size, footageId: s.footageId ?? null };
}

export async function POST(request: Request) {
  const g = await guard("direct", 4);
  if (g instanceof NextResponse) return g;
  const { user, supabase } = g;

  if (!process.env.ANTHROPIC_API_KEY)
    return fail(503, "The AI director isn't set up yet (ANTHROPIC_API_KEY is missing).");

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_BODY) return fail(413, "That's too much to send at once. Use fewer clips.");
  const raw = await request.text();
  if (raw.length > MAX_BODY) return fail(413, "That's too much to send at once. Use fewer clips.");

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail(400, "That request wasn't readable.");
  }
  const parsed = DirectRequestSchema.safeParse(body);
  if (!parsed.success) return fail(400, "Some of the clip details weren't valid. Reload the dailies and try again.");
  const note = DirectorNoteSchema.safeParse(parsed.data.directorNote);
  if (!note.success) return fail(400, note.error.issues[0]?.message ?? "The director note isn't valid.");
  const req = { ...parsed.data, directorNote: note.data };
  const clipIds = new Set(req.clips.map((c) => c.id));
  if (req.frames.some((f) => !clipIds.has(f.clipId))) return fail(400, "A still doesn't belong to any clip.");

  // The app's own monthly limit, on top of the Anthropic workspace's.
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const { data: rows, error: usageError } = await supabase
    .from("ai_usage")
    .select("cost_usd")
    .gte("created_at", monthStart.toISOString());
  if (usageError) return fail(500, "Couldn't check this month's AI spending. Try again.");
  const spent = (rows ?? []).reduce((s, r) => s + Number(r.cost_usd), 0);
  if (spent >= MONTHLY_CAP_USD)
    return fail(
      402,
      `BeatSheet has spent $${spent.toFixed(2)} on AI this month, its $${MONTHLY_CAP_USD} limit. Auto-direct comes back on the 1st.`,
    );

  const client = new Anthropic();
  const content = buildUserContent(req, note.data);

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: DirectEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      const usage: { model: string; usage: Usage }[] = [];
      let projectId: string | null = null;
      try {
        send({ type: "stage", stage: "playbook" });
        let plan: BeatSheetPlan | null = null;
        let problems: string[] = [];
        let previous = "";
        for (let attempt = 1; attempt <= ATTEMPTS && (plan === null || problems.length > 0); attempt++) {
          if (attempt > 1) send({ type: "stage", stage: "retry" });
          const feedback: Anthropic.ContentBlockParam[] =
            attempt > 1
              ? [
                  {
                    type: "text",
                    text: previous
                      ? `Your previous plan had these problems. Fix every one and return the whole plan again.\n- ${problems.join("\n- ")}\n\nPrevious plan:\n${previous}`
                      : "Your previous reply didn't match the schema. Return the whole plan again, matching it exactly.",
                  },
                ]
              : [];
          let sawPosters = false;
          let text = "";
          const run = client.beta.messages.stream(
            {
              model: DIRECTOR_MODEL,
              max_tokens: 24_000,
              betas: ["server-side-fallback-2026-07-01"],
              fallbacks: "default",
              system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
              messages: [{ role: "user", content: [...content, ...feedback] }],
              output_config: { effort: "medium", format: betaZodOutputFormat(BeatSheetPlanSchema) },
            },
            { signal: request.signal },
          );
          run.on("text", (delta) => {
            text += delta;
            if (!sawPosters && text.includes('"posterPlan"')) {
              sawPosters = true;
              send({ type: "stage", stage: "posters" });
            }
          });
          let message;
          try {
            message = await run.finalMessage();
          } catch (err) {
            if (err instanceof Anthropic.APIError || request.signal.aborted) throw err;
            // The reply wasn't valid JSON for the schema: try again.
            const partial = run.currentMessage;
            if (partial) usage.push({ model: partial.model, usage: partial.usage });
            plan = null;
            previous = "";
            continue;
          }
          usage.push({ model: message.model, usage: message.usage });
          if (message.stop_reason === "refusal")
            throw new UserFacing("The director declined this cut. Try a different director note.");
          if (message.stop_reason !== "end_turn" || !message.parsed_output) {
            plan = null;
            previous = "";
            continue;
          }
          send({ type: "stage", stage: "checking" });
          plan = repairPlan(sanitizePlan(message.parsed_output), req);
          problems = checkPlan(plan, req);
          previous = JSON.stringify(plan);
        }
        if (!plan) throw new UserFacing("The director couldn't produce a usable plan. Try again, or re-roll.");

        const { data: project, error } = await supabase
          .from("projects")
          .insert({
            user_id: user.id,
            title: `${req.seriesTitle || "Untitled"} · ${req.cutFormat}`.slice(0, 120),
            aspect_ratio: req.aspectRatio,
            cut_format: req.cutFormat,
            genre_trope: req.genreTrope,
            director_note: req.directorNote || null,
            edl_json: {
              edl: plan.edl,
              colorLut: plan.colorLut,
              musicDuckingDb: plan.musicDuckingDb,
              warnings: problems,
              // What a saved cut needs to find its footage again and re-roll without listening again.
              clips: req.clips.map((c) => {
                const src = req.sources?.clips.find((s) => s.id === c.id);
                return {
                  id: c.id,
                  label: c.label,
                  durationSec: c.durationSec,
                  name: src ? plainText(src.name, 200) : null,
                  size: src?.size ?? null,
                  footageId: src?.footageId ?? null,
                  hasAudio: c.hasAudio,
                  energyPeaksSec: c.energyPeaksSec,
                  dialogue: c.dialogue,
                };
              }),
              score: req.sources?.score ? source(req.sources.score) : null,
              stamp: req.sources?.stamp ? source(req.sources.stamp) : null,
              // A short fingerprint of each part of the request, to see which part changed between two runs.
              print: content.map((b) => createHash("sha256").update(JSON.stringify(b)).digest("hex").slice(0, 8)),
            },
            poster_plan_json: plan.posterPlan,
            seo_copy_json: plan.seoCopy,
          })
          .select("id")
          .single();
        if (!error) projectId = project.id;

        const cost = usage.reduce((s, u) => s + costUsd(u.model, u.usage), 0);
        send({
          type: "done",
          plan,
          projectId,
          costUsd: cost,
          monthUsd: spent + cost,
          capUsd: MONTHLY_CAP_USD,
          warnings: problems,
        });
      } catch (err) {
        send({ type: "error", error: explain(err) });
      } finally {
        if (usage.length > 0) {
          await supabase.from("ai_usage").insert(
            usage.map((u) => ({
              user_id: user.id,
              project_id: projectId,
              route: "direct",
              model: u.model.slice(0, 80),
              input_tokens: u.usage.input_tokens,
              output_tokens: u.usage.output_tokens,
              cache_read_tokens: u.usage.cache_read_input_tokens ?? 0,
              cache_write_tokens: u.usage.cache_creation_input_tokens ?? 0,
              cost_usd: costUsd(u.model, u.usage),
            })),
          );
        }
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}

class UserFacing extends Error {}

function explain(err: unknown): string {
  if (err instanceof UserFacing) return err.message;
  if (err instanceof Anthropic.APIError) {
    if (err.status === 401 || err.status === 403) return "The AI key was refused. Check ANTHROPIC_API_KEY in Vercel.";
    if (err.status === 429) return "The AI is busy or the workspace limit was reached. Wait a minute and try again.";
    if (err.status === 400 && /credit|billing|limit/i.test(err.message))
      return "The Anthropic workspace is out of credit or at its spending limit.";
    if ((err.status ?? 0) >= 500) return "The AI service had a problem. Try again in a moment.";
  }
  if (err instanceof Error && err.name === "AbortError") return "Stopped.";
  return "Something went wrong while directing. Try again.";
}
