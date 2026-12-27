import type { Metadata } from "next";
import { Caveat, Courier_Prime, Instrument_Sans } from "next/font/google";
import "./globals.css";

// Self-hosted at build time by next/font: no requests to Google from the browser.
const type = Courier_Prime({ weight: ["400", "700"], subsets: ["latin"], variable: "--font-type" });
const ui = Instrument_Sans({ subsets: ["latin"], variable: "--font-ui" });
const hand = Caveat({ subsets: ["latin"], variable: "--font-hand" });

export const metadata: Metadata = {
  title: "Beat Sheet",
  description: "A private editing tool for Small Hours Pictures.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${type.variable} ${ui.variable} ${hand.variable}`}>
      <body>{children}</body>
    </html>
  );
}
