import Link from "next/link";
import s from "./tabs.module.css";

const TABS = [
  { href: "/home", label: "Home" },
  { href: "/library", label: "Library" },
] as const;

/** The top tabs. Watermark and Settings join as they're built. */
export function Tabs({ current }: { current: (typeof TABS)[number]["label"] }) {
  return (
    <nav className={s.tabs} aria-label="Beat Sheet">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} className={s.tab} aria-current={t.label === current ? "page" : undefined}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
