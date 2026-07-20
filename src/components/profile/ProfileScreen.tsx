import { useEffect, useRef, useState } from "react";
import { useActions, useAppState, type FailureCode } from "../../state/store";
import { isProfileArmed, ratedCount } from "../../lib/selectors";
import { usePageTitle } from "../../lib/usePageTitle";
import { Ornament } from "../ui/Ornament";
import { PortraitBlock } from "./PortraitBlock";
import { PersonalizationPanel } from "./PersonalizationPanel";
import { StatsBlock } from "./StatsBlock";
import { RejectsList } from "./RejectsList";
import { ExportImport } from "./ExportImport";

/**
 * Profil : portrait, audace, statistiques, export/import, rejetés.
 * La régénération automatique du portrait ne se tente qu'à l'ouverture de
 * cet écran, une seule fois par franchissement (SPEC §8.5).
 */
export function ProfileScreen() {
  usePageTitle("Profil");
  const state = useAppState();
  const actions = useActions();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<FailureCode | null>(null);
  const autoTried = useRef(false);

  const runGenerate = async (kind: "manual" | "auto") => {
    setError(null);
    setLoading(true);
    const res = await actions.generateProfile(kind);
    setLoading(false);
    if (!res.ok && res.code !== "guard") setError(res.code);
  };

  useEffect(() => {
    if (autoTried.current) return;
    autoTried.current = true;
    const rated = ratedCount(state.library);
    if (
      state.online &&
      isProfileArmed(state.profile, rated) &&
      state.meta.profileAutoTriedAtCount !== rated
    ) {
      void runGenerate("auto");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex flex-col gap-5">
      <header className="pt-4 text-center flex flex-col items-center gap-1">
        <p className="overline m-0">Bookiné</p>
        <h1 className="font-serif text-3xl m-0">Profil</h1>
        <Ornament variant="arc" className="w-60 h-7 text-ink" />
      </header>

      <PortraitBlock
        loading={loading}
        error={error}
        onGenerate={() => {
          void runGenerate("manual");
        }}
      />

      <PersonalizationPanel />

      <Ornament variant="rule" className="w-full h-2 text-ink-faint" />

      <StatsBlock />

      <Ornament variant="rule" className="w-full h-2 text-ink-faint" />

      <RejectsList />

      <Ornament variant="rule" className="w-full h-2 text-ink-faint" />

      <ExportImport />

      <Ornament variant="cul-de-lampe" className="w-20 h-8 text-ink-faint self-center" />
    </div>
  );
}
