import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "../api";
import { CourseFlag } from "../flag";
import { useT } from "../i18n";
import { VOCAB_TOPICS } from "../topics";
import type { TeacherOverview, TeacherStudentActivity, TeacherTopicPick, Word } from "../types";
import { filterVocab } from "../vocabSearch";

const LOCALE: Record<string, string> = {
  en: "en-GB",
  ru: "ru-RU",
  uk: "uk-UA",
  pl: "pl-PL",
};

function formatWhen(iso: string, lang: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime()) === true) {
    return "";
  }
  const rawLocale: string | undefined = LOCALE[lang];
  let locale = "en-GB";
  if (rawLocale !== undefined && rawLocale !== "") {
    locale = rawLocale;
  }
  return date.toLocaleString(locale, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

type Props = {
  readOnly?: boolean;
};

export default function TeacherStudents({ readOnly = false }: Props) {
  const { t, lang } = useT();
  const [data, setData] = useState<TeacherOverview | null>(null);
  const [error, setError] = useState("");
  const [email, setEmail] = useState("");
  const [addBusy, setAddBusy] = useState(false);
  const [addOk, setAddOk] = useState("");
  const [vocabStudentId, setVocabStudentId] = useState<number | null>(null);
  const [vocabProfileId, setVocabProfileId] = useState<number | null>(null);
  const [allWords, setAllWords] = useState<Word[] | null>(null);
  const [topicWords, setTopicWords] = useState<Word[] | null>(null);
  const [topicReasons, setTopicReasons] = useState<Record<number, string>>({});
  const [topicSource, setTopicSource] = useState<"ai" | "heuristic" | "">("");
  const [topicUsedAi, setTopicUsedAi] = useState(false);
  const [topicProvider, setTopicProvider] = useState<TeacherTopicPick["provider"]>("none");
  const [vocabBusy, setVocabBusy] = useState(false);
  const [topicBusy, setTopicBusy] = useState(false);
  const [vocabTitle, setVocabTitle] = useState("");
  const [topicFilter, setTopicFilter] = useState("");
  const [textFilter, setTextFilter] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [activity, setActivity] = useState<TeacherStudentActivity | null>(null);
  const [activityBusy, setActivityBusy] = useState(false);

  const hasTopicFilter = topicFilter.trim().length >= 2;
  let baseWords: Word[] | null = allWords;
  if (hasTopicFilter === true) {
    baseWords = topicWords;
  }

  const visibleWords = useMemo(() => {
    if (baseWords === null) {
      return null;
    }
    return filterVocab(baseWords, textFilter);
  }, [baseWords, textFilter]);

  const load = useCallback(() => api.getTeacherOverview().then(setData), []);

  useEffect(() => {
    load().catch((err: Error) => setError(err.message));
  }, [load]);

  useEffect(() => {
    if (selectedId === null || selectedId === 0) {
      setActivity(null);
      return;
    }
    setActivityBusy(true);
    api
      .getTeacherStudentActivity(selectedId, 14)
      .then(setActivity)
      .catch(() => setActivity(null))
      .finally(() => setActivityBusy(false));
  }, [selectedId]);

  useEffect(() => {
    const topic = topicFilter.trim();
    if (
      topic.length < 2 ||
      vocabStudentId === null ||
      vocabStudentId === 0 ||
      vocabProfileId === null ||
      vocabProfileId === 0 ||
      allWords === null ||
      allWords.length === 0
    ) {
      setTopicWords(null);
      setTopicReasons({});
      setTopicSource("");
      setTopicUsedAi(false);
      setTopicProvider("none");
      return;
    }

    const activeStudentId = vocabStudentId;
    const activeProfileId = vocabProfileId;
    const timer = window.setTimeout(() => {
      setTopicBusy(true);
      api
        .pickTeacherTopicWords(activeStudentId, activeProfileId, topic)
        .then((result) => {
          setTopicWords(result.words);
          setTopicReasons(result.reasons);
          setTopicSource(result.source);
          setTopicUsedAi(result.usedAi);
          setTopicProvider(result.provider);
        })
        .catch((err: Error) => setError(err.message))
        .finally(() => setTopicBusy(false));
    }, 650);

    return () => window.clearTimeout(timer);
  }, [topicFilter, vocabStudentId, vocabProfileId, allWords]);

  async function onAdd(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setAddOk("");
    setAddBusy(true);
    try {
      const result = await api.addTeacherStudent(email.trim());
      if (result.linked === true) {
        setAddOk(t("teacher.addLinked", { email: result.email }));
      } else {
        setAddOk(t("teacher.addPending", { email: result.email }));
      }
      setEmail("");
      await load();
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(String(err));
      }
    } finally {
      setAddBusy(false);
    }
  }

  async function removeStudent(id: number) {
    setError("");
    try {
      await api.removeTeacherStudent(id);
      if (vocabStudentId === id) {
        setVocabStudentId(null);
        setVocabProfileId(null);
        setAllWords(null);
        setTopicWords(null);
      }
      if (selectedId === id) {
        setSelectedId(null);
      }
      await load();
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(String(err));
      }
    }
  }

  async function revokeInvite(inviteEmail: string) {
    setError("");
    try {
      await api.revokeTeacherInvite(inviteEmail);
      await load();
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(String(err));
      }
    }
  }

  async function openVocabulary(studentId: number, profileId: number, label: string) {
    setVocabStudentId(studentId);
    setVocabProfileId(profileId);
    setVocabTitle(label);
    setVocabBusy(true);
    setAllWords(null);
    setTopicWords(null);
    setTopicFilter("");
    setTextFilter("");
    setTopicReasons({});
    setTopicSource("");
    setTopicUsedAi(false);
    setTopicProvider("none");
    try {
      const result = await api.getTeacherStudentVocabulary(studentId, profileId);
      setAllWords(result.words);
      setVocabTitle(`${label} · ${result.profile.courseName}`);
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(String(err));
      }
    } finally {
      setVocabBusy(false);
    }
  }

  if (data === null) {
    return <p className="muted">{t("common.loading")}</p>;
  }

  const foundSelected = data.students.find((s) => s.id === selectedId);
  let selected: TeacherOverview["students"][number] | null = null;
  if (foundSelected !== undefined) {
    selected = foundSelected;
  }

  let errorNode: ReactNode = null;
  if (error !== "") {
    errorNode = <p className="error">{error}</p>;
  }

  let readOnlyNoticeNode: ReactNode = null;
  if (readOnly === true) {
    readOnlyNoticeNode = <p className="muted small">{t("teacher.rosterReadOnly")}</p>;
  }

  let addStudentCardNode: ReactNode = null;
  if (readOnly === false) {
    let addBtnLabel = t("teacher.addBtn");
    if (addBusy === true) {
      addBtnLabel = t("common.loading");
    }
    let addOkNode: ReactNode = null;
    if (addOk !== "") {
      addOkNode = <p className="muted small">{addOk}</p>;
    }
    addStudentCardNode = (
      <div className="card">
        <h2>{t("teacher.addTitle")}</h2>
        <p className="muted small">{t("teacher.addHint")}</p>
        <form className="admin-search" onSubmit={(event) => void onAdd(event)}>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder={t("teacher.addEmail")}
            aria-label={t("teacher.addEmail")}
            required
          />
          <button type="submit" className="button primary" disabled={addBusy}>
            {addBtnLabel}
          </button>
        </form>
        {addOkNode}
      </div>
    );
  }

  let pendingCardNode: ReactNode = null;
  if (readOnly === false && data.pendingStudents.length > 0) {
    pendingCardNode = (
      <div className="card" style={{ marginTop: 18 }}>
        <h2>{t("teacher.pendingTitle")}</h2>
        <p className="muted small">{t("teacher.pendingHint")}</p>
        <ul className="admin-list admin-pending-list">
          {data.pendingStudents.map((row) => (
            <li key={row.email}>
              <div>
                <strong>{row.email}</strong>
                <span className="muted small">{t("teacher.pendingBadge")}</span>
              </div>
              <button type="button" className="button" onClick={() => void revokeInvite(row.email)}>
                {t("teacher.revokeInvite")}
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  let studentsContentNode: ReactNode = null;
  if (data.students.length === 0) {
    studentsContentNode = <p className="muted small">{t("teacher.empty")}</p>;
  } else {
    studentsContentNode = (
      <ul className="admin-user-list">
        {data.students.map((student) => {
          let removeButtonNode: ReactNode = null;
          if (readOnly === false) {
            removeButtonNode = (
              <button type="button" className="button" onClick={() => void removeStudent(student.id)}>
                {t("teacher.removeStudent")}
              </button>
            );
          }
          return (
            <li key={student.id}>
              <div className="admin-user-main">
                <strong>{student.name}</strong>
                <span className="muted small">{student.email}</span>
                <div className="teacher-student-stats muted small">
                  <span>{t("teacher.reviews7d", { n: student.reviewsLast7Days })}</span>
                  <span> · </span>
                  <span>{t("teacher.mistakesWeek", { n: student.mistakesThisWeek })}</span>
                </div>
                <p className="admin-subtitle teacher-profiles-heading">{t("teacher.profilesTitle")}</p>
                <ul className="teacher-profile-chips">
                  {student.profiles.map((profile) => (
                    <li key={profile.id}>
                      <span className="teacher-profile-badge">{t("teacher.profileBadge")}</span>
                      <CourseFlag code={profile.courseCode} size={20} />
                      <span>{profile.name}</span>
                      <span className="muted">
                        {profile.practiceToday}/{profile.dailyGoal} · 🔥{profile.streak} · {profile.wordCount}{" "}
                        {t("teacher.words")}
                      </span>
                      <button
                        type="button"
                        className="button"
                        onClick={() =>
                          void openVocabulary(
                            student.id,
                            profile.id,
                            `${student.name} — ${profile.name}`,
                          )
                        }
                      >
                        {t("teacher.viewVocab")}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="admin-user-actions">
                <button type="button" className="button primary" onClick={() => setSelectedId(student.id)}>
                  {t("teacher.viewActivity")}
                </button>
                {removeButtonNode}
              </div>
            </li>
          );
        })}
      </ul>
    );
  }

  let selectedActivityCardNode: ReactNode = null;
  if (selected !== null) {
    let activityBodyNode: ReactNode = null;
    if (activityBusy === true || activity === null) {
      activityBodyNode = <p className="muted">{t("common.loading")}</p>;
    } else {
      let recentReviewsNode: ReactNode = null;
      if (activity.recentReviews.length === 0) {
        recentReviewsNode = <p className="muted small">{t("teacher.noPractice")}</p>;
      } else {
        recentReviewsNode = (
          <ul className="admin-list">
            {activity.recentReviews.map((row, index) => {
              let profileNameNode: ReactNode = null;
              if (row.profileName !== "") {
                profileNameNode = <span className="muted small"> — {row.profileName}</span>;
              }
              return (
                <li key={`${row.at}-${index}`}>
                  <span>{formatWhen(row.at, lang)}</span>
                  {profileNameNode}
                </li>
              );
            })}
          </ul>
        );
      }

      let recentMistakesNode: ReactNode = null;
      if (activity.recentMistakes.length === 0) {
        recentMistakesNode = <p className="muted small">{t("teacher.noMistakes")}</p>;
      } else {
        recentMistakesNode = (
          <ul className="admin-list">
            {activity.recentMistakes.map((row, index) => {
              let givenAnswerText = "—";
              if (row.givenAnswer !== "") {
                givenAnswerText = row.givenAnswer;
              }
              return (
                <li key={`${row.at}-${index}`}>
                  <span>{formatWhen(row.at, lang)}</span>
                  <span className="muted small">
                    {" "}
                    — {row.profileName}: {givenAnswerText} → {row.expected}
                  </span>
                </li>
              );
            })}
          </ul>
        );
      }

      activityBodyNode = (
        <>
          <p className="muted small">{t("teacher.activityHint", { days: activity.days })}</p>
          <h3 className="admin-subtitle">{t("teacher.recentPractice")}</h3>
          {recentReviewsNode}
          <h3 className="admin-subtitle">{t("teacher.recentMistakes")}</h3>
          {recentMistakesNode}
        </>
      );
    }

    selectedActivityCardNode = (
      <div className="card" style={{ marginTop: 18 }}>
        <h2>{t("teacher.activityTitle", { name: selected.name })}</h2>
        {activityBodyNode}
      </div>
    );
  }

  let vocabCardNode: ReactNode = null;
  if (
    vocabProfileId !== null &&
    vocabProfileId !== 0 &&
    vocabStudentId !== null &&
    vocabStudentId !== 0
  ) {
    let vocabBodyNode: ReactNode = null;
    if (vocabBusy === true) {
      vocabBodyNode = <p className="muted">{t("common.loading")}</p>;
    } else if (allWords !== null && allWords.length === 0) {
      vocabBodyNode = <p className="muted small">{t("teacher.vocabEmpty")}</p>;
    } else if (allWords !== null) {
      let topicStatusNode: ReactNode = null;
      if (hasTopicFilter === true) {
        let topicStatusText = t("teacher.topicHeuristicOnly");
        if (topicBusy === true) {
          topicStatusText = t("teacher.topicAiBusy");
        } else if (topicSource === "ai") {
          if (topicProvider === "pollinations") {
            topicStatusText = t("teacher.topicFreeAiDone");
          } else {
            topicStatusText = t("teacher.topicAiDone");
          }
        } else if (topicUsedAi === true) {
          topicStatusText = t("teacher.topicHeuristic");
        }
        topicStatusNode = <p className="muted small">{topicStatusText}</p>;
      }

      let topicNoMatchNode: ReactNode = null;
      if (
        hasTopicFilter === true &&
        topicBusy === false &&
        visibleWords !== null &&
        visibleWords.length === 0
      ) {
        topicNoMatchNode = <p className="muted small">{t("teacher.topicNoMatch")}</p>;
      }

      let matchCountNode: ReactNode = null;
      if (visibleWords !== null && visibleWords.length > 0) {
        matchCountNode = (
          <p className="muted small">
            {t("teacher.matchCount", {
              n: visibleWords.length,
              total: allWords.length,
            })}
          </p>
        );
      }

      let aiWhyHeaderNode: ReactNode = null;
      if (hasTopicFilter === true) {
        aiWhyHeaderNode = <th>{t("teacher.aiWhy")}</th>;
      }

      let wordsForTable: Word[] = [];
      if (visibleWords !== null) {
        wordsForTable = visibleWords;
      }

      vocabBodyNode = (
        <>
          <div className="admin-vocab-toolbar">
            <label className="admin-field admin-field-grow">
              <span className="admin-field-label">{t("teacher.topicFilter")}</span>
              <input
                type="text"
                list="teacher-topic-suggestions"
                value={topicFilter}
                onChange={(event) => setTopicFilter(event.target.value)}
                placeholder={t("teacher.topicPlaceholder")}
                aria-label={t("teacher.topicFilter")}
              />
              <datalist id="teacher-topic-suggestions">
                {VOCAB_TOPICS.map((topic) => (
                  <option key={topic} value={t(`suggest.topics.${topic}`)} />
                ))}
              </datalist>
            </label>
            <label className="admin-field admin-field-grow">
              <span className="admin-field-label">{t("teacher.textFilter")}</span>
              <input
                type="search"
                value={textFilter}
                onChange={(event) => setTextFilter(event.target.value)}
                placeholder={t("teacher.textFilterPlaceholder")}
                aria-label={t("teacher.textFilter")}
              />
            </label>
          </div>
          {topicStatusNode}
          {topicNoMatchNode}
          {matchCountNode}
          <div className="table-card admin-vocab-table">
            <table>
              <thead>
                <tr>
                  <th>{t("vocab.word")}</th>
                  <th>{t("practice.translationLabel")}</th>
                  <th>{t("vocab.status")}</th>
                  {aiWhyHeaderNode}
                </tr>
              </thead>
              <tbody>
                {wordsForTable.map((word) => {
                  let meaningText = "—";
                  if (word.translation !== "") {
                    meaningText = word.translation;
                  } else if (word.definition !== "") {
                    meaningText = word.definition;
                  }
                  let aiWhyCellNode: ReactNode = null;
                  if (hasTopicFilter === true) {
                    const rawReason: string | undefined = topicReasons[word.id];
                    let reasonText = "—";
                    if (rawReason !== undefined && rawReason !== "") {
                      reasonText = rawReason;
                    }
                    aiWhyCellNode = <td className="muted small">{reasonText}</td>;
                  }
                  return (
                    <tr key={word.id}>
                      <td>{word.word}</td>
                      <td>{meaningText}</td>
                      <td>{word.status}</td>
                      {aiWhyCellNode}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      );
    }

    vocabCardNode = (
      <div className="card" style={{ marginTop: 18 }}>
        <h2>{t("teacher.vocabTitle", { name: vocabTitle })}</h2>
        {vocabBodyNode}
      </div>
    );
  }

  return (
    <div className="admin-tab-panel">
      {errorNode}
      {readOnlyNoticeNode}
      {addStudentCardNode}
      {pendingCardNode}

      <div className="card" style={{ marginTop: 18 }}>
        <h2>{t("teacher.studentsTitle")}</h2>
        {studentsContentNode}
      </div>

      {selectedActivityCardNode}
      {vocabCardNode}
    </div>
  );
}
