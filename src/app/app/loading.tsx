import styles from "./loading.module.css";

export default function WorkspaceLoading() {
  return (
    <main className={`content ${styles.page}`} aria-label="Loading workspace page" aria-busy="true">
      <div className={styles.title}><i className={styles.placeholder} /><i className={styles.placeholder} /></div>
      <div className={styles.toolbar}><i className={styles.placeholder} /><i className={styles.placeholder} /><i className={styles.placeholder} /></div>
      <div className={styles.grid}>
        <div className={`card ${styles.card}`}><i /><i /><i /></div>
        <div className={`card ${styles.card}`}><i /><i /><i /></div>
        <div className={`card ${styles.card} ${styles.wide}`}><i /><i /><i /><i /></div>
      </div>
    </main>
  );
}
