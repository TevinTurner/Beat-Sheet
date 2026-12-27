import Image from "next/image";
import styles from "./page.module.css";

// Milestone 0: a holding page. Sign-in arrives in milestone 1 (docs/BUILD-ORDER.md).
export default function Home() {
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
        <p className={styles.status}>Being built. Sign-in comes next.</p>
      </div>
    </main>
  );
}
