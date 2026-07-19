import { NavLink } from "react-router-dom";
import { useAppState } from "../../state/store";
import { isProfileArmed, ratedCount } from "../../lib/selectors";

const TABS = [
  { to: "/", label: "Bibliothèque", end: true },
  { to: "/recos", label: "Recommandations", end: false },
  { to: "/profil", label: "Profil", end: false },
];

/** Navigation par onglets en bas d'écran, pastille sur Profil quand le portrait est armé. */
export function TabBar() {
  const state = useAppState();
  const armed = isProfileArmed(state.profile, ratedCount(state.library));

  return (
    <nav
      aria-label="Navigation principale"
      className="fixed bottom-0 inset-x-0 bg-paper border-t border-ink z-10"
    >
      <ul className="m-0 p-0 list-none flex max-w-2xl mx-auto">
        {TABS.map((tab) => (
          <li key={tab.to} className="flex-1">
            <NavLink
              to={tab.to}
              end={tab.end}
              className={({ isActive }) =>
                `flex items-center justify-center gap-1.5 min-h-[52px] px-1 text-sm font-semibold border-t-2 -mt-px ${
                  isActive
                    ? "border-t-gold text-ink bg-gold-pale"
                    : "border-t-transparent text-ink-soft hover:text-ink"
                }`
              }
            >
              <span>{tab.label}</span>
              {tab.to === "/profil" && armed ? (
                <span
                  className="w-2 h-2 bg-gold inline-block"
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
