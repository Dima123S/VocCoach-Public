import { type ReactNode, useEffect, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import { Avatar } from "../avatar";
import { CourseFlag } from "../flag";
import { useT } from "../i18n";
import { useProfile } from "../profile";
import type { Course } from "../types";

const GOALS = [20, 50, 100] as const;

function RowChevron() {
  return <span className="row-list__chev" aria-hidden="true">›</span>;
}

function memberSinceLabel(createdAt: string, locale: string) {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime()) === true) {
    return "";
  }
  return date.toLocaleDateString(locale, { month: "long", year: "numeric" });
}

export default function ProfileHub() {
  const { t, lang } = useT();
  const { user, logout } = useAuth();
  const { current, profiles, select, update, startCourse } = useProfile();
  const [courses, setCourses] = useState<Course[]>([]);
  const [goalBusy, setGoalBusy] = useState(false);

  let currentId: number | null = null;
  if (current !== null) {
    currentId = current.id;
  }

  useEffect(() => {
    api.getCourses().then(setCourses).catch(() => setCourses([]));
  }, [currentId]);

  let initial = "?";
  if (current !== null) {
    const firstChar = current.name.trim().charAt(0).toUpperCase();
    if (firstChar !== "") {
      initial = firstChar;
    }
  }

  let locale = "en-US";
  if (lang === "ru") {
    locale = "ru-RU";
  } else if (lang === "uk") {
    locale = "uk-UA";
  } else if (lang === "pl") {
    locale = "pl-PL";
  }

  let since = "";
  if (current !== null && current.createdAt !== "") {
    since = memberSinceLabel(current.createdAt, locale);
  }

  async function setDailyGoal(goal: number) {
    if (current === null || current.dailyGoal === goal) {
      return;
    }
    setGoalBusy(true);
    try {
      await update(current.id, {
        name: current.name,
        level: current.level,
        avatar: current.avatar,
        nativeLang: current.nativeLang,
        dailyGoal: goal,
        courseCode: current.courseCode,
      });
    } finally {
      setGoalBusy(false);
    }
  }

  const goalLabels: Record<number, string> = {
    20: t("profileHub.goalEasy"),
    50: t("profileHub.goalNormal"),
    100: t("profileHub.goalSerious"),
  };

  let avatarNode: ReactNode = <div className="avatar">{initial}</div>;
  let profileHeading = t("profileHub.title");
  if (current !== null) {
    avatarNode = <Avatar profile={current} size={72} preview={false} />;
    profileHeading = current.name;
  }

  let profileSubline: string | undefined = undefined;
  if (since !== "") {
    profileSubline = t("profileHub.memberSince", { date: since });
  } else if (user !== null) {
    profileSubline = user.email;
  }

  let profilesSection: ReactNode = null;
  if (profiles.length > 0) {
    profilesSection = (
      <section className="card">
        <h3>{t("profileHub.profilesTitle")}</h3>
        <div className="prof-chips">
          {profiles.map((profile) => {
            let chipClassName = "prof-chip";
            if (current !== null && profile.id === current.id) {
              chipClassName = "prof-chip on";
            }
            return (
              <button
                key={profile.id}
                type="button"
                className={chipClassName}
                onClick={() => select(profile.id)}
              >
                <Avatar profile={profile} size={40} preview={false} />
                {profile.name}
              </button>
            );
          })}
          <Link to="/profiles" className="prof-chip add">
            + {t("profileHub.addProfile")}
          </Link>
        </div>
      </section>
    );
  }

  let coursesSection: ReactNode = null;
  if (courses.length > 0) {
    const enrolledCourses = courses.filter((c) => c.enrolled === true);
    let currentLevel = "";
    if (current !== null) {
      currentLevel = current.level;
    }
    coursesSection = (
      <section className="card">
        <h3>{t("profileHub.coursesTitle")}</h3>
        <div className="row-list">
          {enrolledCourses.map((course) => {
            let courseTag: ReactNode = null;
            let chevronChar = "›";
            if (course.current === true) {
              courseTag = (
                <span className="tag brand">{currentLevel} · {t("profileHub.current")}</span>
              );
              chevronChar = "✓";
            } else {
              courseTag = <span className="tag">{course.masteryPercent}%</span>;
            }
            return (
              <button
                key={course.code}
                type="button"
                className="row-list__item"
                onClick={() => {
                  if (course.current === false) {
                    void startCourse(course.code);
                  }
                }}
              >
                <CourseFlag code={course.code} size={28} />
                {course.name}
                {courseTag}
                <span className="row-list__chev" aria-hidden="true">
                  {chevronChar}
                </span>
              </button>
            );
          })}
          <Link to="/courses" className="row-list__item">
            {t("profileHub.allCourses")}
            <RowChevron />
          </Link>
        </div>
      </section>
    );
  }

  let dailyGoalSection: ReactNode = null;
  if (current !== null) {
    dailyGoalSection = (
      <section className="card">
        <h3>{t("profileHub.dailyGoalTitle")}</h3>
        <div className="seg" role="group" aria-label={t("profileHub.dailyGoalTitle")}>
          {GOALS.map((goal) => {
            let goalButtonClassName: string | undefined = undefined;
            if (current.dailyGoal === goal) {
              goalButtonClassName = "on";
            }
            return (
              <button
                key={goal}
                type="button"
                className={goalButtonClassName}
                disabled={goalBusy}
                onClick={() => void setDailyGoal(goal)}
              >
                {goalLabels[goal]} · {goal} XP
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  let teacherLink: ReactNode = null;
  if (user !== null && user.isTeacher === true) {
    teacherLink = (
      <Link to="/teacher" className="row-list__item">
        {t("nav.teacher")}
        <RowChevron />
      </Link>
    );
  }

  let adminLink: ReactNode = null;
  if (user !== null && user.isAdmin === true) {
    adminLink = (
      <NavLink to="/admin" className="row-list__item">
        {t("nav.admin")}
        <RowChevron />
      </NavLink>
    );
  }

  return (
    <div className="proto-page hub-page">
      <div className="prof-h">
        {avatarNode}
        <div>
          <h1>{profileHeading}</h1>
          <p className="muted">{profileSubline}</p>
        </div>
      </div>

      {profilesSection}

      {coursesSection}

      {dailyGoalSection}

      <section className="card">
        <div className="row-list">
          <Link to="/settings" className="row-list__item">
            {t("nav.settings")}
            <RowChevron />
          </Link>
          <Link to="/mistakes" className="row-list__item">
            {t("nav.mistakes")}
            <RowChevron />
          </Link>
          {teacherLink}
          {adminLink}
          <button type="button" className="row-list__item row-list__item--danger" onClick={() => void logout()}>
            {t("nav.logout")}
          </button>
        </div>
      </section>
    </div>
  );
}
