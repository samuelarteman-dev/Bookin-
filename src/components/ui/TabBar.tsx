import { NavLink } from "react-router-dom";
import { LibraryBig, Sparkles, UserRound, type LucideIcon } from "lucide-react";
import { useAppState } from "../../state/store";
import { isProfileArmed, ratedCount } from "../../lib/selectors";

const TABS: { to: string; label: string; icon: LucideIcon; end: boolean }[] = [
  { to: "/", label: "Bibliothèque", icon: LibraryBig, end: true },
  { to: "/recos", label: "Recommandations", icon: Sparkles, end: false },
  { to: "/profil", label: "Profil", icon: UserRound, end: false },
];

/** Navigation par onglets en bas d'écran, pastille sur Profil quand le portrait est armé. */
export function TabBar() {
  const state = useAppState();
  const armed = isProfileArmed(state.profile, ratedCount(state.library));

  return (
    <nav
      aria-label="Navigation principale"
      className="fixed bottom-0 inset-x-0 bg-paper-raised border-t border-ink z-10 shadow-[0_-2px_8px_rgb(74_52_14/0.08)]"
    >
      <ul className="m-0 p-0 list-none flex max-w-2xl mx-auto">
        {TABS.map((tab) => (
          <li key={tab.to} className="flex-1">
            <NavLink
              to={tab.to}
              end={tab.end}
              className={({ isActive }) =>
                `relative flex flex-col items-center justify-center gap-0.5 min-h-[56px] px-1 text-xs font-semibold border-t-2 -mt-px transition-colors duration-150 ${
                  isActive
                    ? "border-t-gold text-ink bg-gold-pale"
                    : "border-t-transparent text-ink-soft hover:text-ink"
                }`
              }
            >
              <tab.icon size={20} aria-hidden="true" />
              <span>{tab.label}</span>
              {tab.to === "/profil" && armed ? (
                <span
                  className="absolute top-1.5 right-[calc(50%-1.4rem)] w-2 h-2 bg-gold rounded-full"
                  role="img"
                  aria-label="Portrait à régénérer"
                />
              ) : null}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
