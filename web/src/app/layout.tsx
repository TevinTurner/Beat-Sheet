import type { Metadata } from "next";
import { Instrument_Sans } from "next/font/google";
import "./globals.css";

// Self-hosted at build time by next/font: no requests to Google from the browser.
const ui = Instrument_Sans({ subsets: ["latin"], variable: "--font-ui" });

export const metadata: Metadata = {
  title: "Beat Sheet",
  description: "A private editing tool for Small Hours Pictures.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={ui.variable}>
      <body>{children}</body>
    </html>
  );
}
