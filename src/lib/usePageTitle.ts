import { useEffect } from "react";

/** Balise de titre cohérente sur chaque écran : « Bibliothèque · Bookiné ». */
export function usePageTitle(title: string | null): void {
  useEffect(() => {
    document.title = title ? `${title} · Bookiné` : "Bookiné";
  }, [title]);
}
