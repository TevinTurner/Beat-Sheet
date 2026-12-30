import Link from "next/link";
import s from "./tabs.module.css";

type Tab = { href: string; label: string; icon: React.ReactNode };

const TABS: Tab[] = [
  {
    href: "/home",
    label: "Home",
    icon: <path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" />,
  },
  {
    href: "/library",
    label: "Library",
    icon: (
      <path d="M3.5 7a1.5 1.5 0 0 1 1.5-1.5h4.4l2 2H19A1.5 1.5 0 0 1 20.5 9v9A1.5 1.5 0 0 1 19 19.5H5A1.5 1.5 0 0 1 3.5 18z" />
    ),
  },
];

/**
 * The main sections. Across the top on a computer; a bar along the bottom on a phone, within
 * reach of a thumb. Watermark and Settings join as they're built.
 */
export function Tabs({ current }: { current: "Home" | "Library" }) {
  return (
    <>
      <nav className={s.tabs} aria-label="Beat Sheet">
        {TABS.map((t) => (
          <Link key={t.href} href={t.href} className={s.tab} aria-current={t.label === current ? "page" : undefined}>
            {t.label}
          </Link>
        ))}
      </nav>
      <nav className={s.bottom} aria-label="Beat Sheet sections">
        {TABS.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className={s.bottomTab}
            aria-current={t.label === current ? "page" : undefined}
          >
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" className={s.icon}>
              {t.icon}
            </svg>
            {t.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
