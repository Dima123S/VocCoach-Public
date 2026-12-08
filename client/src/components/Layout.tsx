import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../auth";
import { Avatar } from "../avatar";
import { CourseFlag } from "../flag";
import { useT } from "../i18n";
import { useProfile } from "../profile";
import DayRail from "./DayRail";
import DesktopSidebar from "./DesktopSidebar";
import MobileDock from "./MobileDock";
import ScrollDownHint from "./ScrollDownHint";
import TourButton from "./TourButton";
import Walkthrough from "./Walkthrough";

export default function Layout() {
  const { user } = useAuth();
  const { t } = useT();
  const { profiles, current, ready, error, select, refresh } = useProfile();

  const links = [
    { to: "/", label: t("nav.learn"), end: true },
    { to: "/vocabulary", label: t("nav.vocab") },
    { to: "/add", label: t("nav.addHub") },
    { to: "/progress", label: t("nav.progress") },
    { to: "/profile", label: t("nav.profile") },
  ];

  let topbarStatsContent: ReactNode = null;
  let profileSwitch: ReactNode = null;
  if (current !== null) {
    topbarStatsContent = (
      <>
        <NavLink to="/courses" className="topbar-pill">
          <CourseFlag code={current.courseCode} size={26} />
          <span>{current.level}</span>
        </NavLink>
        <NavLink to="/progress" className="topbar-pill topbar-pill--fire">
          <span aria-hidden="true">🔥</span>
          <span>{current.streak}</span>
        </NavLink>
        <NavLink to="/progress" className="topbar-pill topbar-pill--xp">
          <span aria-hidden="true">⚡</span>
          <span>
            {current.practiceToday}/{current.dailyGoal}
          </span>
        </NavLink>
      </>
    );
    profileSwitch = (
      <label className="profile-switch">
        <Avatar profile={current} />
        <select
          value={current.id}
          onChange={(event) => select(Number(event.target.value))}
          aria-label={t("nav.switchProfile")}
        >
          {profiles.map((profile) => (
            <option key={profile.id} value={profile.id}>
              {profile.name}
            </option>
          ))}
        </select>
      </label>
    );
  }

  let loadingNode: ReactNode = null;
  if (ready === false) {
    loadingNode = <p className="muted">{t("common.loading")}</p>;
  }

  let errorNode: ReactNode = null;
  if (error !== "") {
    let errorMessage = error;
    if (error === "NETWORK") {
      errorMessage = t("common.loadError");
    }
    errorNode = (
      <div className="card empty">
        <p>{errorMessage}</p>
        <button className="primary" type="button" onClick={() => void refresh()}>
          {t("common.retry")}
        </button>
      </div>
    );
  }

  let outletNode: ReactNode = null;
  if (ready === true && error === "") {
    let profileKeyPart: number | string = "none";
    let courseKeyPart = "en";
    if (current !== null) {
      profileKeyPart = current.id;
      courseKeyPart = current.courseCode;
    }
    outletNode = <Outlet key={`${profileKeyPart}-${courseKeyPart}`} />;
  }

  let tourButtonNode: ReactNode = null;
  if (user !== null) {
    tourButtonNode = <TourButton variant="float" />;
  }

  return (
    <div className="app-shell">
      <DesktopSidebar />
      <div className="app-shell__col">
        <header className="app-header app-topbar">
          <div className="app-header__top">
            <Link to="/" className="brand brand--mobile" aria-label={t("nav.dashboard")}>
              Vocabulary <span>Coach</span>
            </Link>
            <div className="topbar-stats">{topbarStatsContent}</div>
            <div className="header-tools header-tools--mobile">{profileSwitch}</div>
          </div>
          <ScrollNav>
            {links.map((link) => {
              let isEnd = link.to === "/";
              if (link.end !== undefined) {
                isEnd = link.end;
              }
              return (
                <NavLink
                  key={link.to}
                  to={link.to}
                  end={isEnd}
                  className={({ isActive }) => {
                    if (isActive === true) {
                      return "active";
                    }
                    return undefined;
                  }}
                >
                  {link.label}
                </NavLink>
              );
            })}
          </ScrollNav>
        </header>
        <main className="app-main app-main--fill">
          {loadingNode}
          {errorNode}
          {outletNode}
        </main>
      </div>
      <DayRail />
      <MobileDock />
      <ScrollDownHint />
      {tourButtonNode}
      <Walkthrough />
    </div>
  );
}

function ScrollNav({ children }: { children: ReactNode }) {
  const { t } = useT();
  const ref = useRef<HTMLElement>(null);
  const [more, setMore] = useState({ left: false, right: false });

  function update() {
    const el = ref.current;
    if (el === null) {
      return;
    }
    setMore({
      left: el.scrollLeft > 8,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 8,
    });
  }

  useEffect(() => {
    update();
    const el = ref.current;
    if (el === null) {
      return;
    }
    el.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      el.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [children]);

  function nudge(dir: -1 | 1) {
    if (ref.current !== null) {
      ref.current.scrollBy({ left: dir * 140, behavior: "smooth" });
    }
  }

  let navWrapClass = "nav-wrap nav-wrap--header";
  if (more.left === true) {
    navWrapClass += " has-left";
  }
  if (more.right === true) {
    navWrapClass += " has-right";
  }

  let prevButton: ReactNode = null;
  if (more.left === true) {
    prevButton = (
      <button
        type="button"
        className="nav-more"
        aria-label={t("nav.morePrev")}
        onClick={() => nudge(-1)}
      >
        ‹
      </button>
    );
  }

  let nextButton: ReactNode = null;
  if (more.right === true) {
    nextButton = (
      <button
        type="button"
        className="nav-more"
        aria-label={t("nav.moreNext")}
        onClick={() => nudge(1)}
      >
        ›
      </button>
    );
  }

  return (
    <div className={navWrapClass}>
      {prevButton}
      <nav ref={ref}>{children}</nav>
      {nextButton}
    </div>
  );
}
