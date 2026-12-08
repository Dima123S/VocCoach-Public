import { type ReactNode, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { CourseFlag } from "../flag";
import { useT } from "../i18n";
import { useProfile } from "../profile";
import type { Course } from "../types";

export default function Courses() {
  const navigate = useNavigate();
  const { t } = useT();
  const { current, startCourse } = useProfile();
  const [courses, setCourses] = useState<Course[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  let currentId: number | null = null;
  let currentCourseCode: string | null = null;
  if (current !== null) {
    currentId = current.id;
    currentCourseCode = current.courseCode;
  }

  useEffect(() => {
    api
      .getCourses()
      .then(setCourses)
      .catch((err: Error) => setError(err.message));
  }, [currentId, currentCourseCode]);

  async function choose(course: Course) {
    if (course.current === true) {
      navigate("/");
      return;
    }
    setError("");
    setBusy(course.code);
    try {
      await startCourse(course.code);
      navigate("/");
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Could not start course");
      }
    } finally {
      setBusy(null);
    }
  }

  const learning = courses.filter((course) => course.enrolled === true);
  const available = courses.filter((course) => course.enrolled === false);

  let subtitle = "Pick a course to start learning.";
  if (current !== null) {
    subtitle = `Courses for ${current.name}. Switch anytime — each language keeps its own words and progress.`;
  }

  let errorNode: ReactNode = null;
  if (error !== "") {
    errorNode = <p className="error">{error}</p>;
  }

  let learningSection: ReactNode = null;
  if (learning.length > 0) {
    learningSection = (
      <section className="course-section">
        <h2>{t("courses.yours")}</h2>
        <div className="course-grid">
          {learning.map((course) => (
            <CourseCard
              key={course.code}
              course={course}
              busy={busy === course.code}
              onChoose={() => choose(course)}
            />
          ))}
        </div>
      </section>
    );
  }

  let availableSection: ReactNode = null;
  if (available.length > 0) {
    availableSection = (
      <section className="course-section">
        <h2>{t("courses.more")}</h2>
        <div className="course-grid">
          {available.map((course) => (
            <CourseCard
              key={course.code}
              course={course}
              busy={busy === course.code}
              onChoose={() => choose(course)}
            />
          ))}
        </div>
      </section>
    );
  }

  let loadingNode: ReactNode = null;
  if (courses.length === 0 && error === "") {
    loadingNode = <p className="muted">Loading courses…</p>;
  }

  return (
    <>
      <div className="eyebrow">{t("courses.eyebrow")}</div>
      <h1>{t("courses.title")}</h1>
      <p className="muted">{subtitle}</p>

      {errorNode}
      {learningSection}
      {availableSection}
      {loadingNode}
    </>
  );
}

function CourseCard({
  course,
  busy,
  onChoose,
}: {
  course: Course;
  busy: boolean;
  onChoose: () => void;
}) {
  const { t } = useT();

  let label = t("courses.start");
  if (course.current === true) {
    label = t("courses.continue");
  } else if (course.enrolled === true) {
    label = t("courses.switch");
  }

  const ring = Math.min(100, course.masteryPercent);

  let cardClassName = "course-card";
  if (course.current === true) {
    cardClassName = "course-card current";
  }

  let enrolledInfo: ReactNode = null;
  if (course.enrolled === true) {
    enrolledInfo = (
      <span className="muted small">
        {course.wordCount} words · {course.masteryPercent}% mastered
      </span>
    );
  } else {
    enrolledInfo = <span className="muted small">New course</span>;
  }

  let currentBadge: ReactNode = null;
  if (course.current === true) {
    currentBadge = <span className="badge">Learning now</span>;
  }

  let ctaClassName = "button";
  if (course.current === true) {
    ctaClassName = "button primary";
  }

  let ctaText = label;
  if (busy === true) {
    ctaText = "…";
  }

  return (
    <button
      type="button"
      className={cardClassName}
      onClick={onChoose}
      disabled={busy}
    >
      <span
        className="course-flag-ring"
        style={{
          background: `conic-gradient(var(--accent) ${ring}%, var(--border) 0)`,
        }}
      >
        <span className="course-flag">
          <CourseFlag code={course.code} size={80} />
        </span>
      </span>
      <strong>{course.name}</strong>
      <span className="muted small">{course.nativeName}</span>
      <span className="course-tagline">{course.tagline}</span>
      {enrolledInfo}
      {currentBadge}
      <span className={ctaClassName}>{ctaText}</span>
    </button>
  );
}
