import { type ReactNode, useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import Toast from "../components/Toast";
import { useT } from "../i18n";
import { LexBubble, useLexOpen } from "../lex";
import { Pronounce } from "../speak";
import type { MistakeList, WeakWord } from "../types";

export default function Mistakes() {
  const { t } = useT();
  const [data, setData] = useState<MistakeList | null>(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [mascotOpen, setCoachOpen] = useLexOpen();
  const [toast, setToast] = useState<{ message: string; undo?: () => void } | null>(null);

  useEffect(() => {
    api
      .getMistakes()
      .then(setData)
      .catch((err: Error) => setError(err.message));
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  async function clearWord(word: WeakWord) {
    if (data === null) {
      return;
    }
    setBusyId(word.id);
    setError("");
    const snapshot = data;
    try {
      await api.clearMistakes(word.id);
      setData((current) => {
        if (current === null) {
          return current;
        }
        const words = current.words.filter((item) => item.id !== word.id);
        return {
          words,
          totalMistakes: Math.max(0, current.totalMistakes - word.missCount),
          thisWeek: current.thisWeek,
        };
      });
      setToast({
        message: t("mistakes.clearedToast"),
        undo: () => setData(snapshot),
      });
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(t("mistakes.clearError"));
      }
    } finally {
      setBusyId(null);
    }
  }

  if (error !== "" && data === null) {
    return <div className="card empty">{error}</div>;
  }

  if (data === null) {
    return <p className="muted">{t("mistakes.loading")}</p>;
  }

  let worst: WeakWord | null = null;
  if (data.words.length > 0) {
    worst = data.words[0];
  }

  let toastNode: ReactNode = null;
  if (toast !== null) {
    let actionLabel: string | undefined = undefined;
    if (toast.undo !== undefined) {
      actionLabel = t("common.toastUndo");
    }
    toastNode = (
      <Toast
        message={toast.message}
        actionLabel={actionLabel}
        onAction={toast.undo}
        onDismiss={dismissToast}
      />
    );
  }

  let lexMood: "think" | "cheer" = "cheer";
  let lexLine = t("mistakes.lexEmpty");
  let lexActions: ReactNode = (
    <div className="mascot-actions">
      <Link className="button" to="/practice?mode=gap">
        {t("dash.start")}
      </Link>
    </div>
  );
  if (worst !== null) {
    lexMood = "think";
    lexLine = t("mistakes.lexWorst", { word: worst.word, n: worst.missCount });
    lexActions = (
      <div className="mascot-actions">
        <Link className="button primary" to="/practice?mode=weak">
          {t("mistakes.lexPractice")}
        </Link>
      </div>
    );
  }

  let practiceAction: ReactNode = null;
  if (data.words.length > 0) {
    practiceAction = (
      <div className="form-actions" style={{ marginTop: 0, marginBottom: 18 }}>
        <Link className="button primary" to="/practice?mode=weak">
          {t("mistakes.practice")}
        </Link>
      </div>
    );
  }

  let errorNode: ReactNode = null;
  if (error !== "") {
    errorNode = <p className="error">{error}</p>;
  }

  let listContent: ReactNode = null;
  if (data.words.length === 0) {
    listContent = (
      <div className="card empty">
        <h2>{t("mistakes.empty")}</h2>
        <p className="muted">{t("mistakes.emptyHint")}</p>
        <Link className="button primary" to="/practice?mode=gap">
          {t("mistakes.startPractice")}
        </Link>
      </div>
    );
  } else {
    listContent = (
      <div className="mistake-list">
        {data.words.map((word) => {
          let cardClassName = "card mistake-card";
          if (worst !== null && word.id === worst.id) {
            cardClassName = "card mistake-card is-pick";
          }

          let meaning = t("mistakes.noMeaning");
          if (word.translation !== "") {
            meaning = word.translation;
          } else if (word.definition !== "") {
            meaning = word.definition;
          }

          let missBadgeText = t("mistakes.missCountPlural", { n: word.missCount });
          if (word.missCount === 1) {
            missBadgeText = t("mistakes.missCount", { n: word.missCount });
          }

          let clearLabel = t("mistakes.clear");
          if (busyId === word.id) {
            clearLabel = t("mistakes.clearing");
          }

          return (
            <article key={word.id} className={cardClassName}>
              <div className="mistake-head">
                <div>
                  <h2>
                    <Link to={`/words/${word.id}`}>{word.word}</Link>
                    <Pronounce word={word.word} ipa={word.ipa} courseCode={word.courseCode} />
                  </h2>
                  <p className="muted">{meaning}</p>
                </div>
                <span className="badge">{missBadgeText}</span>
              </div>

              <ul className="attempt-list">
                {word.attempts.map((attempt) => {
                  let attemptSummary: ReactNode = null;
                  if (attempt.givenAnswer !== "") {
                    attemptSummary = (
                      <p>
                        {t("mistakes.wroteExpected", {
                          given: attempt.givenAnswer,
                          expected: attempt.expected,
                        })}
                      </p>
                    );
                  } else {
                    attemptSummary = (
                      <p>
                        {t("mistakes.markedAgain", { expected: attempt.expected })}
                      </p>
                    );
                  }

                  let promptSuffix = "";
                  if (attempt.prompt !== "") {
                    promptSuffix = ` · ${clip(attempt.prompt, 80)}`;
                  }

                  return (
                    <li key={attempt.id} className="attempt-row">
                      <div>
                        {attemptSummary}
                        <p className="muted small">
                          {t(`practice.${attempt.exerciseType}`)}
                          {promptSuffix}
                        </p>
                      </div>
                      <span className="muted small">{timeAgo(attempt.createdAt, t)}</span>
                    </li>
                  );
                })}
              </ul>

              <div className="form-actions">
                <Link className="button primary" to="/practice?mode=weak">
                  {t("mistakes.practiseWord")}
                </Link>
                <Link className="button" to={`/words/${word.id}`}>
                  {t("mistakes.editWord")}
                </Link>
                <button type="button" disabled={busyId === word.id} onClick={() => void clearWord(word)}>
                  {clearLabel}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    );
  }

  return (
    <>
      {toastNode}
      <LexBubble
        mood={lexMood}
        line={lexLine}
        open={mascotOpen}
        onOpen={setCoachOpen}
        className="mascot-practice"
      >
        {lexActions}
      </LexBubble>
      <div className="eyebrow">{t("mistakes.eyebrow")}</div>
      <h1>{t("mistakes.title")}</h1>
      <p className="muted">{t("mistakes.lead")}</p>

      <div className="grid">
        <div className="card">
          <div className="stat">{data.words.length}</div>
          <div className="statlabel">{t("mistakes.statWeak")}</div>
        </div>
        <div className="card">
          <div className="stat">{data.thisWeek}</div>
          <div className="statlabel">{t("mistakes.statWeek")}</div>
        </div>
        <div className="card">
          <div className="stat">{data.totalMistakes}</div>
          <div className="statlabel">{t("mistakes.statTotal")}</div>
        </div>
      </div>

      {practiceAction}

      {errorNode}

      {listContent}
    </>
  );
}

function clip(value: string, max: number) {
  if (value.length > max) {
    return `${value.slice(0, max - 1).trim()}…`;
  }
  return value;
}

function timeAgo(iso: string, t: (key: string, vars?: Record<string, string | number>) => string) {
  const ms = Date.now() - new Date(iso).getTime();
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 1) {
    return t("mistakes.timeJustNow");
  }
  if (minutes < 60) {
    return t("mistakes.timeMinutes", { n: minutes });
  }
  const hours = Math.round(minutes / 60);
  if (hours < 24) {
    return t("mistakes.timeHours", { n: hours });
  }
  const days = Math.round(hours / 24);
  return t("mistakes.timeDays", { n: days });
}
