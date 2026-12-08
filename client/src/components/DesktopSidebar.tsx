import type { ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import { CourseFlag } from "../flag";
import { useT } from "../i18n";
import { useProfile } from "../profile";
import { APP_NAV, NavIcon, SideLogo } from "./appNav";

export default function DesktopSidebar() {
  const { t } = useT();
  const { current } = useProfile();

  let courseLink: ReactNode = null;
  if (current !== null) {
    courseLink = (
      <Link to="/courses" className="side-item side-item--foot">
        <CourseFlag code={current.courseCode} size={28} />
        <span className="side-item__label">
          {current.courseName} · {current.level}
        </span>
      </Link>
    );
  }

  return (
    <nav className="desktop-sidebar" aria-label={t("dock.label")}>
      <Link to="/" className="side-logo">
        <SideLogo />
      </Link>
      {APP_NAV.map((item) => (
        <NavLink
          key={item.id}
          to={item.to}
          end={item.end}
          className={({ isActive }) => {
            if (isActive === true) {
              return "side-item is-active";
            }
            return "side-item";
          }}
        >
          <NavIcon kind={item.kind} />
          <span className="side-item__label">{t(item.labelKey)}</span>
        </NavLink>
      ))}
      {courseLink}
    </nav>
  );
}
