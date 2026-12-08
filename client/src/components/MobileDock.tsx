import { NavLink } from "react-router-dom";
import { useT } from "../i18n";
import { APP_NAV, NavIcon } from "./appNav";

export default function MobileDock() {
  const { t } = useT();

  return (
    <nav className="mobile-dock mobile-dock--tabs" aria-label={t("dock.label")}>
      {APP_NAV.map((item) => (
        <NavLink
          key={item.id}
          to={item.to}
          end={item.end}
          className={({ isActive }) => {
            if (isActive === true) {
              return "mobile-dock__item is-active";
            }
            return "mobile-dock__item";
          }}
        >
          <NavIcon kind={item.kind} />
          <span>{t(item.labelKey)}</span>
        </NavLink>
      ))}
    </nav>
  );
}
