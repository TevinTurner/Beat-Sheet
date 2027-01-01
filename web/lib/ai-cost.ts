/** BeatSheet's own AI spending limit, in US dollars per calendar month (UTC). */
export const MONTHLY_CAP_USD = Number(process.env.AI_MONTHLY_CAP_USD ?? 10) || 10;

export const DIRECTOR_MODEL = "claude-sonnet-5-6";

/** Prices in dollars per million tokens. An unknown model (a safety fallback) is priced high, not low. */
const PRICES: { match: RegExp; input: number; output: number }[] = [
  { match: /^claude-sonnet-5/, input: 2, output: 10 },
  { match: /^claude-sonnet-4-6/, input: 3, output: 15 },
  { match: /^claude-opus-5-[56]/, input: 4, output: 20 },
  { match: /^claude-haiku-5/, input: 0.1, output: 0.5 },
];
const UNKNOWN = { input: 10, output: 50 };

export type Usage = {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
};

/** What one response cost. Cache writes bill at 1.25x input, cache reads at 0.1x. */
export function costUsd(model: string, usage: Usage): number {
  const p = PRICES.find((x) => x.match.test(model)) ?? UNKNOWN;
  const write = usage.cache_creation_input_tokens ?? 0;
  const read = usage.cache_read_input_tokens ?? 0;
  const dollars =
    (usage.input_tokens * p.input + write * p.input * 1.25 + read * p.input * 0.1 + usage.output_tokens * p.output) /
    1_000_000;
  return Math.round(dollars * 1_000_000) / 1_000_000;
}
