import { useEffect, useId, useRef } from "react";
import type { ReactNode } from "react";
import styles from "./Catalogue.module.css";

/** Feuille modale rendue dans la couche native du navigateur. */
export default function Sheet({ title, onClose, className = "", children }: {
  title: string;
  onClose: () => void;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const trigger = document.activeElement;
    const overflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={`sheet ${styles.dialog} ${className}`}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const { top, bottom, left, right } = event.currentTarget.getBoundingClientRect();
        if (event.clientY < top || event.clientY > bottom || event.clientX < left || event.clientX > right) onClose();
      }}
    >
      <div className={styles.sheetHead}>
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="reset-btn" onClick={onClose}>Fermer</button>
      </div>
      {children}
    </dialog>
  );
}
