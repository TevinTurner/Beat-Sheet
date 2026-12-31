import Link from "next/link";
import { AppHeader } from "../app-header";
import s from "./cuts.module.css";

/** A cut's pages: the top bar with no section highlighted, a breadcrumb, and the page title. */
export function CutShell({
  crumbs,
  title,
  children,
}: {
  crumbs: { href: string; label: string }[];
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className={s.page}>
      <AppHeader />
      <main className={s.main}>
        <nav aria-label="You are here" className={s.crumbs}>
          <Link href="/library">Library</Link>
          {crumbs.map((c) => (
            <span key={c.href}>
              {" / "}
              <Link href={c.href}>{c.label}</Link>
            </span>
          ))}
        </nav>
        <h1 className={s.h1}>{title}</h1>
        {children}
      </main>
    </div>
  );
}
