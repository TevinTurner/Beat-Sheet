import Image from "next/image";
import { redirect } from "next/navigation";
import { getOwner } from "@/lib/auth";
import styles from "./page.module.css";

const MESSAGES: Record<string, string> = {
  "not-allowed": "That Google account isn't allowed into Beat Sheet.",
  signin: "Sign-in didn't finish. Please try again.",
  "signed-out": "You're signed out.",
  "timed-out": "You were signed out after 30 minutes without activity.",
};

export default async function SignIn({ searchParams }: PageProps<"/">) {
  if (await getOwner()) redirect("/library");
  const e = (await searchParams).e;
  const message = typeof e === "string" ? MESSAGES[e] : undefined;

  return (
    <main className={styles.main}>
      <div className={styles.card}>
        <Image
          className={styles.logo}
          src="/beat-sheet-stacked.svg"
          alt="Beat Sheet, a Small Hours Pictures tool"
          width={220}
          height={160}
          priority
        />
        <p className={styles.lede}>A private editing tool for Small Hours Pictures.</p>
        {message && (
          <p className={e === "signed-out" || e === "timed-out" ? styles.note : styles.error} role="status">
            {message}
          </p>
        )}
        <a className={styles.google} href="/auth/signin">
          Sign in with Google
        </a>
      </div>
    </main>
  );
}
