import { useAppState } from "../../state/store";

/** Bandeau permanent quand le navigateur refuse d'écrire (SPEC §11). */
export function StorageBanner() {
  const { storageFull } = useAppState();
  if (!storageFull) return null;
  return (
    <p role="alert" className="m-0 bg-madder text-paper text-sm text-center px-3 py-1.5">
      Ton navigateur est plein. Exporte ta bibliothèque, c'est le moment.
    </p>
  );
}
