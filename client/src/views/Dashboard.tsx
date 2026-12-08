import { type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, isApiNetworkError } from "../api";
import LessonPath, { buildLessonNodes, type LessonNode } from "../components/LessonPath";
import XpRing from "../components/XpRing";
import { useT } from "../i18n";
import { useProfile } from "../profile";
import type { Stats } from "../types";

function topicLabel(t: (key: string) => string, key: string) {
  const id = `topic.${key}`;
  const label = t(id);
  if (label === id) {
    return key;
  }
  return label;
}

export default function Dashboard() {
  const { current } = useProfile();
  const { t } = useT();
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState("");

  function loadStats() {
    setError("");
    api
      .getStats()
      .then(setStats)
      .catch((err: Error) => {
        if (isApiNetworkError(err) === true) {
          setError(t("dash.loadError"));
        } else {
          setError(err.message);
        }
      });
  }

  let currentId: number | null = null;
  let currentCourseCode: string | null = null;
  if (current !== null) {
    currentId = current.id;
    currentCourseCode = current.courseCode;
  }

  useEffect(() => {
    loadStats();
  }, [currentId, currentCourseCode]);

  if (error !== "") {
    return (
      <div className="card empty">
        <p>{error}</p>
        <button className="primary" type="button" onClick={loadStats}>
          {t("dash.retry")}
        </button>
      </div>
    );
  }

  if (stats === null || current === null) {
    return <p className="muted">{t("dash.loading")}</p>;
  }

  let goal = 10;
  if (current.dailyGoal > 0) {
    goal = current.dailyGoal;
  }

  let today = 0;
  if (current.practiceToday !== undefined && current.practiceToday !== null) {
    today = current.practiceToday;
  }

  const left = Math.max(0, goal - today);

  let streak = 0;
  if (current.streak !== undefined && current.streak !== null) {
    streak = current.streak;
  }

  let weak = 0;
  if (stats.weak !== undefined && stats.weak !== null) {
    weak = stats.weak;
  }

  const focusTopic = topicLabel(t, stats.focus.topic);
  const levelRow = stats.levels.find((row) => row.key === stats.focus.level);

  let wordsInFocus = stats.total;
  let masteredInFocus = 0;
  if (levelRow !== undefined) {
    wordsInFocus = levelRow.total;
    masteredInFocus = levelRow.mastered;
  }

  let unitDone = 0;
  if (masteredInFocus >= 10) {
    unitDone = 6;
  } else if (masteredInFocus >= 7) {
    unitDone = 4;
  } else if (masteredInFocus >= 4) {
    unitDone = 3;
  } else if (masteredInFocus >= 2) {
    unitDone = 2;
  } else if (masteredInFocus >= 1 || today > 0) {
    unitDone = 1;
  }

  const unitPct = Math.round((unitDone / 6) * 100);
  const topicsSum = stats.topics.reduce((sum, row) => sum + row.total, 0);
  let contextsTotal = stats.total;
  if (topicsSum > 0) {
    contextsTotal = topicsSum;
  }

  const showDoneUnit = masteredInFocus >= 3 || unitDone >= 2;
  const pathNodes = buildLessonNodes(unitDone);
  const foundCurrentNode = pathNodes.find((n) => n.state === "current");
  let currentNode: LessonNode | null = null;
  if (foundCurrentNode !== undefined) {
    currentNode = foundCurrentNode;
  } else if (pathNodes.length > 0) {
    currentNode = pathNodes[0];
  }

  let lessonCta = t("dash.lessonCta");
  let lessonTo = "/practice?mode=lesson";
  if (currentNode !== null) {
    lessonCta = `${t(currentNode.titleKey, currentNode.titleVars)} · ~4 ${t("dash.min")}`;
    lessonTo = currentNode.to;
  }

  let todayHeadline = t("dash.goalDone");
  if (left > 0) {
    todayHeadline = t("dash.todayHeadline", { n: left });
  }

  let todayHint = t("dash.todayStreakHint", { n: streak + 1 });
  let todayAction: ReactNode = (
    <Link className="button primary btn" to={lessonTo}>
      {lessonCta}
    </Link>
  );
  if (today >= goal) {
    todayHint = t("dash.mascotGoal");
    todayAction = (
      <Link className="button primary btn" to="/vocabulary">
        {t("dash.goalDoneCta")}
      </Link>
    );
  }

  let weakBanner: ReactNode = null;
  if (weak > 0) {
    weakBanner = (
      <Link className="weak-banner" to="/mistakes">
        <span aria-hidden="true">🏋️</span>
        <span>
          <b>{t("dash.weakBanner", { n: weak })}</b>
          <span className="muted"> {t("dash.weakBannerSuffix")}</span>
        </span>
        <span className="weak-banner__chev" aria-hidden="true">›</span>
      </Link>
    );
  }

  let doneUnitNode: ReactNode = null;
  if (showDoneUnit === true) {
    let doneCount = stats.mastered;
    if (masteredInFocus > 0) {
      doneCount = masteredInFocus;
    }
    doneUnitNode = (
      <div className="unit done-unit">
        <span className="unit-check" aria-hidden="true">✓</span>
        <div>
          <b>{t("dash.unitDoneTitle")}</b>
          <div className="muted small">
            {t("dash.unitDoneMeta", { n: Math.min(doneCount, 10) })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="proto-page hub-page dash-home">
      <section className="card today">
        <XpRing value={today} goal={goal} size={84} />
        <div>
          <div className="eyebrow">{t("dash.todayBlock")}</div>
          <h2>{todayHeadline}</h2>
          <p className="muted small">{todayHint}</p>
        </div>
        {todayAction}
      </section>

      {weakBanner}

      {doneUnitNode}

      <section className="unit">
        <div className="unit-head">
          <div>
            <div className="unit-k">{t("dash.unitKicker", { level: stats.focus.level })}</div>
            <h2>{focusTopic}</h2>
            <p>
              {t("dash.unitMeta", {
                words: wordsInFocus,
                contexts: contextsTotal,
              })}
            </p>
          </div>
          <Link className="unit-btn" to="/vocabulary">
            📖 {t("dock.words")}
          </Link>
        </div>
        <div
          className="unit-prog"
          role="progressbar"
          aria-valuenow={unitDone}
          aria-valuemin={0}
          aria-valuemax={6}
        >
          <i style={{ width: `${unitPct}%` }} />
        </div>
      </section>

      <LessonPath nodes={pathNodes} />

      <div className="unit locked">
        <span aria-hidden="true">🔒</span>
        <div>
          <b>{t("dash.unitLockedTitle")}</b>
          <div className="small">{t("dash.unitLockedHint")}</div>
        </div>
      </div>
    </div>
  );
}
