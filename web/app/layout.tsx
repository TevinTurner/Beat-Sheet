import type { Metadata, Viewport } from "next";
import { Inter, Instrument_Serif, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const serif = Instrument_Serif({ weight: "400", subsets: ["latin"], variable: "--font-instrument-serif" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains-mono" });
const sans = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "BeatSheet",
  description: "An AI-first short-drama trailer, fan-edit and finishing studio.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#0D0D0F", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${mono.variable} ${sans.variable}`}>
      <body className="min-h-dvh bg-obsidian font-sans text-ink-primary antialiased">{children}</body>
    </html>
  );
}
