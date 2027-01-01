import type { Config } from "tailwindcss";

/** BeatSheet's cinema-console tokens. Loaded by app/globals.css through Tailwind's @config. */
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        obsidian: "#0D0D0F",
        "slate-matte": "#16161A",
        "console-elevated": "#1E1E24",
        "lightbox-warm": "#1A1815",
        hairline: "rgba(255, 255, 255, 0.08)",
        "amber-tungsten": "#E5A93C",
        "tally-red": "#E04F44",
        "ink-primary": "#F4F4F5",
        "ink-muted": "#8E8E98",
      },
      fontFamily: {
        serif: ["var(--font-instrument-serif)", "Georgia", "serif"],
        mono: ["var(--font-jetbrains-mono)", "ui-monospace", "monospace"],
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
      },
    },
  },
};
export default config;
