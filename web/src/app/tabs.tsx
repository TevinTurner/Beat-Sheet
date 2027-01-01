import Image from "next/image";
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
  {
    href: "/dailies",
    label: "Dailies",
    icon: <path d="M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z" />,
  },
  {
    href: "/watermark",
    label: "Watermark",
    icon: (
      <path d="M6 3.5h12A1.5 1.5 0 0 1 19.5 5v14a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 19V5A1.5 1.5 0 0 1 6 3.5zM8 15.5h8" />
    ),
  },
  {
    href: "/settings",
    label: "Settings",
    icon: <path d="M4 7h9m4 0h3M4 17h3m4 0h9M15 5v4M9 15v4" />,
  },
];

export type Section = "Home" | "Library" | "Dailies" | "Watermark" | "Settings";

/**
 * The main sections. A sidebar down the left on a computer (the page makes room for it in
 * globals.css); a bar along the bottom on a phone, within reach of a thumb.
 */
export function Tabs({ current }: { current?: Section }) {
  return (
    <>
      <nav className={s.rail} aria-label="Beat Sheet" data-rail="">
        <Link href="/home" className={s.railMark}>
          <Image src="/beat-sheet-lockup.svg" alt="Beat Sheet, home" width={150} height={39} priority />
        </Link>
        {TABS.map((t) => (
          <Link key={t.href} href={t.href} className={s.tab} aria-current={t.label === current ? "page" : undefined}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" className={s.icon}>
              {t.icon}
            </svg>
            {t.label}
          </Link>
        ))}
        <form action="/auth/signout" method="post" className={s.railOut}>
          <button type="submit" className={s.tab}>
            Sign out
          </button>
        </form>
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
