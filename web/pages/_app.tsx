import { useEffect } from "react";
import { ACCOUNT_CHANGE_KEY } from "../lib/auth";
import type { AppProps } from "next/app";
import "../styles/globals.css";

export default function App({ Component, pageProps }: AppProps) {
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key === ACCOUNT_CHANGE_KEY) window.location.reload();
    };
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("storage", changed);
    window.addEventListener("pageshow", restored);
    return () => {
      window.removeEventListener("storage", changed);
      window.removeEventListener("pageshow", restored);
    };
  }, []);
  return <Component {...pageProps} />;
}
