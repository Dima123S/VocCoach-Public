import { FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useT } from "../i18n";
import { useProfile } from "../profile";
import {
  answersMatch,
  autoRatingForCheckedAnswer,
  buildSession,
  classifyAnswer,
  expectedExerciseAnswer,
  isDailyLessonMode,
  isPracticeMode,
  PRIMARY_PRACTICE_MODE,
  remainingDailyQuota,
  SECONDARY_PRACTICE_MODES,
  wordHintPrefix,
  xpForRating,
  type AnswerMatch,
  type Exercise,
  type PracticeMode,
} from "../practice/exercises";
import { LexBubble, useLexOpen } from "../lex";
import { type MascotMood } from "../mascot";
import { Pronounce, SpeakButton, speak } from "../speak";
import type { Rating, Word } from "../types";
import { normalizeSearch, unknownLemmas } from "../vocabSearch";

type SessionSummary = {
  xp: number;
  correct: number;
  again: number;
  total: number;
  durationMs: number;
};

async function loadDue(mode: PracticeMode): Promise<Word[]> {
  if (mode === "weak") {
    return api.getWeakWords();
  }
  return api.getDueWords();
}

function parsePracticeMode(value: string | null): PracticeMode | null {
  if (isPracticeMode(value) === true) {
    return value;
  }
  return null;
}

export default function Practice() {
  const { t } = useT();
  const { current, refresh } = useProfile();
  const [params, setParams] = useSearchParams();
  const mode = parsePracticeMode(params.get("mode"));

  const [active, setActive] = useState<Exercise[] | null>(null);
  const [retries, setRetries] = useState<Exercise[]>([]);
  const [planTotal, setPlanTotal] = useState(0);
  const [completedSteps, setCompletedSteps] = useState(0);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [draft, setDraft] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [answerMatch, setAnswerMatch] = useState<AnswerMatch | null>(null);
  const [gaveUp, setGaveUp] = useState(false);
  const [hintLevel, setHintLevel] = useState(0);
  const [library, setLibrary] = useState<Word[]>([]);
  const [savingLemma, setSavingLemma] = useState("");
  const [addError, setAddError] = useState("");
  const [sessionStats, setSessionStats] = useState({
    xp: 0,
    correct: 0,
    again: 0,
    streak: 0,
    bestStreak: 0,
    startedAt: 0,
  });
  const [mascotOpen, setCoachOpen] = useLexOpen();
  const [goalDone, setGoalDone] = useState(false);
  const reviewsInSessionRef = useRef(0);
  const quotaRef = useRef<{ goal: number; startToday: number } | null>(null);

  const queue = active;
  let currentId: number | undefined = undefined;
  if (current !== null) {
    currentId = current.id;
  }

  useEffect(() => {
    if (mode === null) {
      setActive(null);
      setGoalDone(false);
      return;
    }

    setError("");
    setActive(null);
    setRetries([]);
    setSummary(null);
    setPlanTotal(0);
    setCompletedSteps(0);
    setGoalDone(false);
    reviewsInSessionRef.current = 0;
    quotaRef.current = null;
    resetCard();

    const dailyLesson = isDailyLessonMode(mode);
    if (dailyLesson === true && current === null) {
      return;
    }

    let goal = 10;
    let startToday = 0;
    if (current !== null) {
      goal = current.dailyGoal;
      startToday = current.practiceToday;
    }
    const remaining = remainingDailyQuota(startToday, goal);

    if (dailyLesson === true && remaining === 0) {
      setActive([]);
      setGoalDone(true);
      return;
    }

    Promise.all([loadDue(mode), api.getWords()])
      .then(([due, words]) => {
        setLibrary(words);
        let sessionMode: PracticeMode = mode;
        if (mode === "weak") {
          sessionMode = "mixed";
        }
        let limit: number | undefined = undefined;
        if (dailyLesson === true) {
          limit = remaining;
        }
        const session = buildSession(sessionMode, due, words, { limit });
        if (dailyLesson === true) {
          quotaRef.current = { goal, startToday };
        }
        setActive(session);
        setPlanTotal(session.length);
        setSessionStats({
          xp: 0,
          correct: 0,
          again: 0,
          streak: 0,
          bestStreak: 0,
          startedAt: Date.now(),
        });
        if (session.length > 0) {
          void api.trackEvent("lesson_started", { mode, cards: session.length });
        }
      })
      .catch((err: Error) => setError(err.message));
  }, [mode, currentId]);

  function start(next: PracticeMode) {
    setParams({ mode: next });
  }

  function resetCard() {
    setRevealed(false);
    setDraft("");
    setPicked(null);
    setChecked(false);
    setAnswerMatch(null);
    setGaveUp(false);
    setHintLevel(0);
    setSavingLemma("");
    setAddError("");
  }

  function checkAnswer(answer: string) {
    if (queue === null || queue.length === 0 || checked === true) {
      return;
    }
    setGaveUp(false);
    setChecked(true);
    setAnswerMatch(classifyAnswer(answer, expectedExerciseAnswer(queue[0])));
  }

  function applyHint() {
    if (queue === null || queue.length === 0 || checked === true) {
      return;
    }
    const word = expectedExerciseAnswer(queue[0]);
    const nextLevel = hintLevel + 1;
    const prefix = wordHintPrefix(word, nextLevel);
    if (prefix === "") {
      return;
    }
    setHintLevel(nextLevel);
    setDraft(prefix);
  }

  function giveUp() {
    if (queue === null || queue.length === 0 || checked === true) {
      return;
    }
    setGaveUp(true);
    setChecked(true);
    setAnswerMatch("no");
  }

  async function addUnknown(lemma: string) {
    if (queue === null || queue.length === 0 || savingLemma !== "" || vocabHasNow(lemma) === true) {
      return;
    }
    const target = queue[0].word;
    const same = normalizeSearch(lemma) === normalizeSearch(target.word);
    setSavingLemma(lemma);
    setAddError("");
    try {
      let translation = "";
      let definition = "";
      let example = "";
      let level = target.level;
      let topic = "";
      let notes = "";
      let ipa = "";
      if (same === true) {
        translation = target.translation;
        definition = target.definition;
        example = target.example;
        topic = target.topic;
        notes = target.notes;
        ipa = target.ipa;
      } else {
        try {
          let enrichLevel = target.level;
          if (current !== null) {
            enrichLevel = current.level;
          }
          const context = await api.enrichWord({ word: lemma, level: enrichLevel });
          if (context.translation !== "") {
            translation = context.translation;
          }
          if (context.definition !== "") {
            definition = context.definition;
          }
          if (context.example !== "") {
            example = context.example;
          }
          const enrichedLevel: string | null | undefined = context.level;
          if (enrichedLevel !== undefined && enrichedLevel !== null && enrichedLevel !== "") {
            level = context.level;
          }
          if (context.topic !== "") {
            topic = context.topic;
          }
          if (context.notes !== "") {
            notes = context.notes;
          }
          if (context.ipa !== "") {
            ipa = context.ipa;
          }
        } catch {}
      }
      let wordValue = lemma;
      let source = "Practice";
      if (same === true) {
        wordValue = target.word;
        if (target.source !== "") {
          source = target.source;
        }
      }
      const created = await api.createWord({
        word: wordValue,
        translation,
        definition,
        example,
        level,
        topic,
        source,
        notes,
        ipa,
      });
      setLibrary((words) => [...words, created]);
      await refresh();
    } catch (err) {
      if (err instanceof Error) {
        setAddError(err.message);
      } else {
        setAddError(t("practice.addError"));
      }
    } finally {
      setSavingLemma("");
    }
  }

  function vocabHasNow(lemma: string) {
    return unknownLemmas([lemma], library).length === 0;
  }

  async function finishCard(rating: Rating) {
    if (queue === null || queue.length === 0 || busy === true) {
      return;
    }
    const current = queue[0];
    setBusy(true);
    try {
      let answer = "";
      let correct: boolean | undefined = undefined;
      if (current.type !== "flashcard") {
        if (picked !== null && picked !== "") {
          answer = picked;
        } else {
          answer = draft;
        }
        correct = answerMatch === "exact" || answerMatch === "typo";
      }
      const updated = await api.reviewWord(current.word.id, rating, {
        answer,
        correct,
        exerciseType: current.type,
        prompt: current.prompt,
        contextId: current.contextId,
      });
      await refresh();
      reviewsInSessionRef.current += 1;

      const xpGain = xpForRating(rating);
      const nextStats = { ...sessionStats };
      if (rating === "Again") {
        nextStats.again += 1;
        nextStats.streak = 0;
      } else {
        nextStats.correct += 1;
        nextStats.xp += xpGain;
        nextStats.streak += 1;
        nextStats.bestStreak = Math.max(nextStats.bestStreak, nextStats.streak);
      }
      setSessionStats(nextStats);

      const quota = quotaRef.current;
      const hitDailyGoal =
        isDailyLessonMode(mode) === true &&
        quota !== null &&
        quota.startToday + reviewsInSessionRef.current >= quota.goal;

      let rest: Exercise[] = [];
      let retryQueue: Exercise[] = [];
      if (hitDailyGoal === false) {
        rest = queue.slice(1);
        retryQueue = retries;
      }
      if (hitDailyGoal === false && rating === "Again") {
        retryQueue = [...retries, { ...current, word: updated }];
      } else if (rating !== "Again") {
        setCompletedSteps((n) => n + 1);
      }

      if (rest.length === 0) {
        if (retryQueue.length > 0) {
          setActive(retryQueue);
          setRetries([]);
        } else {
          setActive([]);
          if (hitDailyGoal === true) {
            setGoalDone(true);
          }
          const done: SessionSummary = {
            xp: nextStats.xp,
            correct: nextStats.correct,
            again: nextStats.again,
            total: planTotal,
            durationMs: Date.now() - sessionStats.startedAt,
          };
          setSummary(done);
          void api.trackEvent("lesson_summary", {
            mode,
            xp: done.xp,
            correct: done.correct,
            again: done.again,
            planned: planTotal,
            goalDone: hitDailyGoal,
          });
        }
      } else {
        setActive(rest);
        setRetries(retryQueue);
      }
      resetCard();
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Could not save review");
      }
    } finally {
      setBusy(false);
    }
  }

  if (mode === null) {
    return <ModePicker onStart={start} />;
  }

  if (error !== "") {
    return <div className="card empty">{error}</div>;
  }

  if (queue === null) {
    return <p className="muted">{t("common.loading")}</p>;
  }

  if (summary !== null) {
    const minutes = Math.max(1, Math.round(summary.durationMs / 60_000));
    let accuracy = 100;
    if (summary.correct + summary.again > 0) {
      accuracy = Math.round((summary.correct / (summary.correct + summary.again)) * 100);
    }
    let streakSuffix = "";
    if (sessionStats.bestStreak > 1) {
      streakSuffix = ` · ${t("practice.summaryStreak", { n: sessionStats.bestStreak })}`;
    }
    return (
      <div className="card practice-summary">
        <div className="eyebrow">{t("practice.summaryEyebrow")}</div>
        <h1>{t("practice.summaryTitle")}</h1>
        <div className="practice-summary__grid">
          <div>
            <div className="stat">{summary.xp}</div>
            <div className="statlabel">{t("practice.summaryXp")}</div>
          </div>
          <div>
            <div className="stat">{accuracy}%</div>
            <div className="statlabel">{t("practice.summaryAccuracy")}</div>
          </div>
          <div>
            <div className="stat">{minutes}</div>
            <div className="statlabel">{t("practice.summaryMinutes")}</div>
          </div>
        </div>
        <p className="muted">
          {t("practice.summaryCards", { n: summary.correct, total: summary.total })}
          {streakSuffix}
        </p>
        <div className="form-actions">
          <Link className="button primary" to="/">
            {t("nav.learn")}
          </Link>
          <button type="button" onClick={() => setParams({})}>
            {t("practice.exercises")}
          </button>
        </div>
      </div>
    );
  }

  if (queue.length === 0) {
    let practiceToday = 0;
    let dailyGoal = 10;
    if (current !== null) {
      practiceToday = current.practiceToday;
      dailyGoal = current.dailyGoal;
    }
    const dailyGoalReached = isDailyLessonMode(mode) === true && practiceToday >= dailyGoal;
    if (goalDone === true || dailyGoalReached === true) {
      return (
        <>
          <LexBubble
            mood="cheer"
            line={t("practice.lexGoal")}
            open={mascotOpen}
            onOpen={setCoachOpen}
            className="mascot-practice"
          >
            <div className="mascot-actions">
              <Link className="button primary" to="/">
                {t("nav.learn")}
              </Link>
            </div>
          </LexBubble>
          <div className="card empty">
            <h2>{t("practice.goalDoneTitle")}</h2>
            <p className="muted">{t("practice.goalDoneHint")}</p>
            <div className="form-actions" style={{ justifyContent: "center" }}>
              <Link className="button primary" to="/">
                {t("nav.learn")}
              </Link>
              <button type="button" onClick={() => setParams({})}>
                {t("practice.exercises")}
              </button>
            </div>
          </div>
        </>
      );
    }

    let emptyLine = t("practice.lexEmptyDeck");
    let emptyTitle = t("practice.noWords");
    let emptyHint = t("practice.noWordsHint");
    let emptyActionTo = "/words/new";
    let emptyActionLabel = t("word.addTitle");

    if (mode === "weak") {
      emptyLine = t("practice.lexEmptyWeak");
      emptyTitle = t("practice.noWeak");
      emptyHint = t("practice.noWeakHint");
      emptyActionTo = "/mistakes";
      emptyActionLabel = t("nav.mistakes");
    } else if (isDailyLessonMode(mode) === true) {
      emptyLine = t("practice.lexEmptyGap");
      emptyTitle = t("practice.noGap");
      emptyHint = t("practice.noGapHint");
    } else if (mode === "translation") {
      emptyTitle = t("practice.noTranslation");
    }

    return (
      <>
        <LexBubble
          mood="think"
          line={emptyLine}
          open={mascotOpen}
          onOpen={setCoachOpen}
          className="mascot-practice"
        >
          <div className="mascot-actions">
            <Link className="button primary" to={emptyActionTo}>
              {emptyActionLabel}
            </Link>
          </div>
        </LexBubble>
        <div className="card empty">
          <h2>{emptyTitle}</h2>
          <p className="muted">{emptyHint}</p>
          <div className="form-actions" style={{ justifyContent: "center" }}>
            <Link className="button primary" to={emptyActionTo}>
              {emptyActionLabel}
            </Link>
            <button type="button" onClick={() => setParams({})}>
              {t("practice.exercises")}
            </button>
          </div>
        </div>
      </>
    );
  }

  const exercise = queue[0];
  const title = t(`practice.${exercise.type}`);
  let progressPct = 0;
  if (planTotal > 0) {
    progressPct = Math.min(100, Math.round((completedSteps / planTotal) * 100));
  }
  let showAnswer = checked;
  if (exercise.type === "flashcard") {
    showAnswer = revealed;
  }

  let streakLabel: string | null = null;
  if (sessionStats.streak > 0) {
    streakLabel = t("practice.inARow", { n: sessionStats.streak });
  }
  let todayLabel = "";
  if (current !== null) {
    todayLabel = ` · ${t("practice.todayCount", { today: current.practiceToday, goal: current.dailyGoal })}`;
  }
  let addErrorNode: ReactNode = null;
  if (addError !== "") {
    addErrorNode = <p className="error">{addError}</p>;
  }
  let candidateWords: string[] = [exercise.word.word];
  if (exercise.choices !== undefined) {
    candidateWords = [exercise.word.word, ...exercise.choices];
  }
  const unknownWords = unknownLemmas(candidateWords, library);

  return (
    <div className="practice-session">
      <div className="practice-toolbar">
        <button type="button" className="text-link" onClick={() => setParams({})}>
          {t("practice.exercises")}
        </button>
        <span className="muted small">
          {streakLabel}
          {todayLabel}
        </span>
      </div>
      <div className="practice-progress" aria-hidden="true">
        <div style={{ width: `${progressPct}%` }} />
      </div>
      {addErrorNode}
      <ExerciseCard
        key={`${exercise.word.id}-${exercise.type}-${completedSteps}`}
        exercise={exercise}
        title={title}
        revealed={revealed}
        draft={draft}
        picked={picked}
        checked={checked}
        answerMatch={answerMatch}
        gaveUp={gaveUp}
        busy={busy}
        hintLevel={hintLevel}
        unknownWords={unknownWords}
        savingLemma={savingLemma}
        onReveal={() => setRevealed(true)}
        onDraft={setDraft}
        onPick={(value) => {
          setPicked(value);
          setChecked(true);
          setAnswerMatch(classifyAnswer(value, expectedExerciseAnswer(exercise)));
        }}
        onCheck={() => checkAnswer(draft)}
        onHint={applyHint}
        onGiveUp={giveUp}
        onAddWord={addUnknown}
      />
      <PracticeBottomBar
        exercise={exercise}
        revealed={revealed}
        checked={checked}
        showAnswer={showAnswer}
        answerMatch={answerMatch}
        gaveUp={gaveUp}
        hintLevel={hintLevel}
        draft={draft}
        busy={busy}
        onCheck={() => checkAnswer(draft)}
        onContinue={() => {
          if (answerMatch === null) {
            return;
          }
          void finishCard(autoRatingForCheckedAnswer(answerMatch, hintLevel, gaveUp));
        }}
        onTooEasy={() => void finishCard("Easy")}
        onFlash={(rating) => void finishCard(rating)}
        onReveal={() => setRevealed(true)}
      />
    </div>
  );
}

function ModePicker({ onStart }: { onStart: (mode: PracticeMode) => void }) {
  const { t } = useT();
  const { current } = useProfile();
  const [open, setOpen] = useLexOpen();
  const [due, setDue] = useState<number | null>(null);
  const [weak, setWeak] = useState<number | null>(null);

  useEffect(() => {
    Promise.all([api.getDueWords(), api.getWeakWords()])
      .then(([dueWords, weakWords]) => {
        setDue(dueWords.length);
        setWeak(weakWords.length);
      })
      .catch(() => {
        setDue(0);
        setWeak(0);
      });
  }, []);

  let today = 0;
  let goal = 0;
  if (current !== null) {
    today = current.practiceToday;
    goal = current.dailyGoal;
  }
  let weakCount = 0;
  if (weak !== null) {
    weakCount = weak;
  }
  let dueCount = 0;
  if (due !== null) {
    dueCount = due;
  }

  let mood: MascotMood = "idle";
  let line = t("practice.lexChoose");
  let action: { label: string; run: () => void } | null = null;

  const dailyDone = goal > 0 && today >= goal;

  if (dailyDone === true) {
    mood = "cheer";
    line = t("practice.lexGoal");
    action = null;
  } else if (weakCount > 0) {
    mood = "think";
    line = t("practice.lexWeak", { n: weakCount });
    action = { label: t("practice.lexStartWeak"), run: () => onStart("weak") };
  } else if (dueCount > 0) {
    mood = "think";
    line = t("practice.lexDue", { n: dueCount });
    action = { label: t("practice.lexStartLesson"), run: () => onStart(PRIMARY_PRACTICE_MODE) };
  } else if (due === 0 && weak === 0) {
    line = t("practice.lexQuiet");
  }

  let actionNode: ReactNode = null;
  if (action !== null) {
    actionNode = (
      <div className="mascot-actions">
        <button className="primary" type="button" onClick={action.run}>
          {action.label}
        </button>
      </div>
    );
  }

  let dueBadgeNode: ReactNode = (
    <span className="practice-hero__due practice-hero__due--empty" aria-hidden="true" />
  );
  if (due !== null && due > 0) {
    dueBadgeNode = <span className="practice-hero__due">{t("practice.dueCount", { n: due })}</span>;
  }

  return (
    <>
      <LexBubble mood={mood} line={line} open={open} onOpen={setOpen} className="mascot-practice">
        {actionNode}
      </LexBubble>
      <div className="practice-picker">
        <div className="eyebrow">{t("practice.eyebrow")}</div>
        <h1>{t("practice.title")}</h1>
        <p className="muted practice-picker__lead">{t("practice.hint")}</p>

        <button
          type="button"
          className="practice-hero"
          disabled={dailyDone}
          onClick={() => {
            if (dailyDone === false) {
              onStart(PRIMARY_PRACTICE_MODE);
            }
          }}
        >
          <div className="practice-hero__top">
            <span className="practice-hero__badge">{t("practice.lessonFeatured")}</span>
            {dueBadgeNode}
          </div>
          <span className="practice-hero__gap" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
            <span />
          </span>
          <strong className="practice-hero__title">{t("practice.lesson")}</strong>
          <span className="practice-hero__hint">{t("practice.lessonHint")}</span>
          <span className="practice-hero__cta">{t("practice.startLesson")}</span>
        </button>

        <h2 className="practice-secondary__title">{t("practice.otherModes")}</h2>
        <p className="muted small practice-secondary__hint">{t("practice.otherModesHint")}</p>
        <div className="practice-secondary-grid">
          {SECONDARY_PRACTICE_MODES.map((id) => (
            <button key={id} className="practice-secondary-card" type="button" onClick={() => onStart(id)}>
              <strong>{t(`practice.${id}`)}</strong>
              <span className="muted">{t(`practice.${id}Hint`)}</span>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

function ExerciseCard({
  exercise,
  title,
  revealed,
  draft,
  picked,
  checked,
  answerMatch,
  gaveUp,
  busy: _busy,
  hintLevel,
  unknownWords,
  savingLemma,
  onReveal,
  onDraft,
  onPick,
  onCheck,
  onHint,
  onGiveUp,
  onAddWord,
}: {
  exercise: Exercise;
  title: string;
  revealed: boolean;
  draft: string;
  picked: string | null;
  checked: boolean;
  answerMatch: AnswerMatch | null;
  gaveUp: boolean;
  busy: boolean;
  hintLevel: number;
  unknownWords: string[];
  savingLemma: string;
  onReveal: () => void;
  onDraft: (value: string) => void;
  onPick: (value: string) => void;
  onCheck: () => void;
  onHint: () => void;
  onGiveUp: () => void;
  onAddWord: (lemma: string) => void;
}) {
  const { t } = useT();
  const word = exercise.word;
  let courseNameKey = "courseName.en";
  if (word.courseCode === "pl") {
    courseNameKey = "courseName.pl";
  }
  const lang = t(courseNameKey);
  const promptLabel = t(exercise.promptLabel, { lang });
  let showAnswer = checked;
  if (exercise.type === "flashcard") {
    showAnswer = revealed;
  }
  const correct = answerMatch === "exact" || answerMatch === "typo";

  let flashcardNode: ReactNode = null;
  if (exercise.type === "flashcard") {
    let revealButtonNode: ReactNode = null;
    if (revealed === false) {
      revealButtonNode = (
        <button className="primary" onClick={onReveal}>
          {t("practice.reveal")}
        </button>
      );
    }
    flashcardNode = (
      <>
        <div className="word">{word.word}</div>
        <Pronounce word={word.word} ipa={word.ipa} courseCode={word.courseCode} large />
        <p className="muted">{promptLabel}</p>
        {revealButtonNode}
      </>
    );
  }

  let choiceNode: ReactNode = null;
  if (
    exercise.type === "choice" ||
    exercise.type === "wordBank" ||
    exercise.type === "contextPick"
  ) {
    let promptNode: ReactNode = <div className="definition">{exercise.prompt}</div>;
    if (exercise.type === "wordBank") {
      promptNode = <p className="gap-text">{exercise.prompt}</p>;
    } else if (exercise.type === "contextPick") {
      promptNode = <div className="word">{exercise.prompt}</div>;
    }

    let formHintNode: ReactNode = null;
    if (exercise.formHint === true) {
      let formValue = word.word;
      if (exercise.targetForm !== undefined && exercise.targetForm !== "") {
        formValue = exercise.targetForm;
      }
      formHintNode = <p className="muted small">{t("practice.formHint", { form: formValue })}</p>;
    }

    let choiceButtonsNode: ReactNode = null;
    if (exercise.choices !== undefined) {
      choiceButtonsNode = exercise.choices.map((choice) => {
        const isPicked = picked === choice;
        let expected = word.word;
        if (exercise.expectedAnswer !== undefined && exercise.expectedAnswer !== "") {
          expected = exercise.expectedAnswer;
        }
        const isGold = answersMatch(choice, expected);
        const classParts: string[] = ["choice-btn"];
        if (checked === true && isGold === true) {
          classParts.push("is-correct");
        }
        if (checked === true && isPicked === true && isGold === false) {
          classParts.push("is-wrong");
        }
        const className = classParts.join(" ");
        return (
          <button
            key={choice}
            className={className}
            disabled={checked}
            onClick={() => onPick(choice)}
          >
            {choice}
          </button>
        );
      });
    }

    let choiceHintsNode: ReactNode = null;
    if (checked === false) {
      choiceHintsNode = (
        <HintActions
          word={word.word}
          draft={draft}
          hintLevel={hintLevel}
          onHint={onHint}
          onGiveUp={onGiveUp}
          hideSubmit
        />
      );
    }

    choiceNode = (
      <>
        <p className="muted">{promptLabel}</p>
        {promptNode}
        {formHintNode}
        <div className="options">{choiceButtonsNode}</div>
        {choiceHintsNode}
      </>
    );
  }

  let listenNode: ReactNode = null;
  if (exercise.type === "listen" && checked === false) {
    listenNode = (
      <ListenPrompt
        exercise={exercise}
        draft={draft}
        hintLevel={hintLevel}
        onDraft={onDraft}
        onCheck={onCheck}
        onHint={onHint}
        onGiveUp={onGiveUp}
      />
    );
  }

  let typePromptNode: ReactNode = null;
  if (exercise.type === "translation" || exercise.type === "gap") {
    typePromptNode = (
      <TypePrompt
        exercise={exercise}
        draft={draft}
        checked={checked}
        hintLevel={hintLevel}
        onDraft={onDraft}
        onCheck={onCheck}
        onHint={onHint}
        onGiveUp={onGiveUp}
      />
    );
  }

  let definitionText = t("practice.noDefinition");
  if (word.definition !== "") {
    definitionText = word.definition;
  }
  let translationText = "—";
  if (word.translation !== "") {
    translationText = word.translation;
  }

  let nonFlashcardAnswerNode: ReactNode = null;
  if (showAnswer === true && exercise.type !== "flashcard") {
    let feedbackClass = "feedback bad";
    if (correct === true) {
      feedbackClass = "feedback ok";
    }

    let expectedWord = word.word;
    if (exercise.expectedAnswer !== undefined && exercise.expectedAnswer !== "") {
      expectedWord = exercise.expectedAnswer;
    }

    let givenAnswer = draft;
    if (picked !== null && picked !== "") {
      givenAnswer = picked;
    }

    let feedbackText = t("practice.theWord", { word: word.word });
    if (answerMatch === "typo") {
      feedbackText = t("practice.almostTypo", { word: expectedWord });
    } else if (correct === true) {
      feedbackText = t("practice.correct");
    } else if (gaveUp === true) {
      feedbackText = t("practice.theWord", { word: word.word });
    } else if (givenAnswer !== "") {
      feedbackText = t("practice.wrongWrote", { answer: givenAnswer, word: word.word });
    }

    let exampleText = t("practice.noExample");
    let exampleSpeakNode: ReactNode = null;
    if (word.example !== "") {
      exampleText = word.example;
      exampleSpeakNode = (
        <SpeakButton
          text={word.example}
          courseCode={word.courseCode}
          label={t("practice.listenExample")}
        />
      );
    }

    let addWordNode: ReactNode = null;
    if (unknownWords.length > 0) {
      addWordNode = <AddWordOffer words={unknownWords} saving={savingLemma} onAdd={onAddWord} />;
    }

    nonFlashcardAnswerNode = (
      <>
        <p className={feedbackClass}>{feedbackText}</p>
        <div className="word">{word.word}</div>
        <Pronounce word={word.word} ipa={word.ipa} courseCode={word.courseCode} large />
        <div className="definition">{definitionText}</div>
        <p>
          <strong>{t("practice.translationLabel")}:</strong> {translationText}
        </p>
        <p>
          <em>{exampleText}</em> {exampleSpeakNode}
        </p>
        {addWordNode}
      </>
    );
  }

  let flashcardAnswerNode: ReactNode = null;
  if (showAnswer === true && exercise.type === "flashcard") {
    flashcardAnswerNode = (
      <>
        <div className="definition">{definitionText}</div>
        <p>
          <strong>{t("practice.translationLabel")}:</strong> {translationText}
        </p>
      </>
    );
  }

  return (
    <div className="practice card practice-card">
      <div className="eyebrow">
        {title} · {word.level}
      </div>
      {flashcardNode}
      {choiceNode}
      {listenNode}
      {typePromptNode}
      {nonFlashcardAnswerNode}
      {flashcardAnswerNode}
    </div>
  );
}

function PracticeBottomBar({
  exercise,
  revealed,
  checked,
  showAnswer,
  answerMatch,
  gaveUp,
  hintLevel,
  draft,
  busy,
  onCheck,
  onContinue,
  onTooEasy,
  onFlash,
  onReveal,
}: {
  exercise: Exercise;
  revealed: boolean;
  checked: boolean;
  showAnswer: boolean;
  answerMatch: AnswerMatch | null;
  gaveUp: boolean;
  hintLevel: number;
  draft: string;
  busy: boolean;
  onCheck: () => void;
  onContinue: () => void;
  onTooEasy: () => void;
  onFlash: (rating: Rating) => void;
  onReveal: () => void;
}) {
  const { t } = useT();
  const auto = exercise.type !== "flashcard";
  const canCheck = auto === true && checked === false && draft.trim().length > 0;
  const ok = answerMatch === "exact" || answerMatch === "typo";

  let barClassName = "practice-bottom-bar";
  if (showAnswer === true) {
    if (ok === true) {
      barClassName = "practice-bottom-bar is-ok";
    } else {
      barClassName = "practice-bottom-bar is-bad";
    }
  }

  let flashRevealNode: ReactNode = null;
  if (showAnswer === false && exercise.type === "flashcard" && revealed === false) {
    flashRevealNode = (
      <button type="button" className="primary" onClick={onReveal}>
        {t("practice.reveal")}
      </button>
    );
  }

  let checkNode: ReactNode = null;
  if (showAnswer === false && auto === true) {
    checkNode = (
      <button type="button" className="primary" disabled={canCheck === false} onClick={onCheck}>
        {t("practice.check")}
      </button>
    );
  }

  let flashRatingNode: ReactNode = null;
  if (showAnswer === true && exercise.type === "flashcard") {
    flashRatingNode = (
      <div className="practice-bottom-bar__row">
        <button type="button" disabled={busy} onClick={() => onFlash("Again")}>
          {t("practice.flashAgain")}
        </button>
        <button type="button" className="primary" disabled={busy} onClick={() => onFlash("Good")}>
          {t("practice.flashGood")}
        </button>
      </div>
    );
  }

  let autoNextNode: ReactNode = null;
  if (showAnswer === true && auto === true) {
    let tooEasyNode: ReactNode = null;
    if (ok === true && gaveUp === false && hintLevel === 0) {
      tooEasyNode = (
        <button type="button" className="text-link" disabled={busy} onClick={onTooEasy}>
          {t("practice.tooEasy")}
        </button>
      );
    }
    autoNextNode = (
      <div className="practice-bottom-bar__row">
        <button type="button" className="primary" disabled={busy} onClick={onContinue}>
          {t("practice.next")}
        </button>
        {tooEasyNode}
      </div>
    );
  }

  return (
    <div className={barClassName} role="region" aria-label={t("practice.bottomBar")}>
      {flashRevealNode}
      {checkNode}
      {flashRatingNode}
      {autoNextNode}
    </div>
  );
}

function TypePrompt({
  exercise,
  draft,
  checked,
  hintLevel,
  onDraft,
  onCheck,
  onHint,
  onGiveUp,
}: {
  exercise: Exercise;
  draft: string;
  checked: boolean;
  hintLevel: number;
  onDraft: (value: string) => void;
  onCheck: () => void;
  onHint: () => void;
  onGiveUp: () => void;
}) {
  const { t } = useT();
  let courseNameKey = "courseName.en";
  if (exercise.word.courseCode === "pl") {
    courseNameKey = "courseName.pl";
  }
  const lang = t(courseNameKey);

  let label = t("practice.typeFromDef");
  if (exercise.type === "gap") {
    label = t("practice.gapPrompt");
  } else if (exercise.word.translation !== "") {
    label = t("practice.typeCourseWord", { lang });
  }

  const [showTranslation, setShowTranslation] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (draft.trim() !== "") {
      onCheck();
    }
  }

  let promptNode: ReactNode = <div className="word translation-prompt">{exercise.prompt}</div>;
  if (exercise.type === "gap") {
    promptNode = <p className="gap-text">{exercise.prompt}</p>;
  }

  let formHintNode: ReactNode = null;
  if (exercise.type === "gap" && exercise.formHint === true) {
    let formValue = exercise.word.word;
    if (exercise.targetForm !== undefined && exercise.targetForm !== "") {
      formValue = exercise.targetForm;
    }
    formHintNode = <p className="muted small">{t("practice.formHint", { form: formValue })}</p>;
  }

  const hasSentenceTranslation =
    exercise.sentenceTranslation !== undefined && exercise.sentenceTranslation !== "";

  let sentenceTranslationToggleNode: ReactNode = null;
  if (exercise.type === "gap" && hasSentenceTranslation === true) {
    let toggleLabel = t("practice.showSentenceTranslation");
    if (showTranslation === true) {
      toggleLabel = t("practice.hideSentenceTranslation");
    }
    sentenceTranslationToggleNode = (
      <button
        type="button"
        className="text-link small"
        onClick={() => setShowTranslation((v) => v === false)}
      >
        {toggleLabel}
      </button>
    );
  }

  let sentenceTranslationNode: ReactNode = null;
  if (showTranslation === true && hasSentenceTranslation === true) {
    sentenceTranslationNode = <p className="muted small">{exercise.sentenceTranslation}</p>;
  }

  let hintWord = exercise.word.word;
  if (exercise.expectedAnswer !== undefined && exercise.expectedAnswer !== "") {
    hintWord = exercise.expectedAnswer;
  }

  let hintsNode: ReactNode = null;
  if (checked === false) {
    hintsNode = (
      <HintActions
        word={hintWord}
        draft={draft}
        hintLevel={hintLevel}
        onHint={onHint}
        onGiveUp={onGiveUp}
        hideSubmit
      />
    );
  }

  return (
    <>
      <p className="muted">{label}</p>
      {promptNode}
      {formHintNode}
      {sentenceTranslationToggleNode}
      {sentenceTranslationNode}
      <form onSubmit={submit}>
        <input
          className="answer-input"
          value={draft}
          onChange={(event) => onDraft(event.target.value)}
          placeholder={t("practice.courseWord", { lang })}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          autoFocus
          disabled={checked}
        />
        {hintsNode}
      </form>
    </>
  );
}

function ListenPrompt({
  exercise,
  draft,
  hintLevel,
  onDraft,
  onCheck,
  onHint,
  onGiveUp,
}: {
  exercise: Exercise;
  draft: string;
  hintLevel: number;
  onDraft: (value: string) => void;
  onCheck: () => void;
  onHint: () => void;
  onGiveUp: () => void;
}) {
  const { t } = useT();
  let courseNameKey = "courseName.en";
  if (exercise.word.courseCode === "pl") {
    courseNameKey = "courseName.pl";
  }
  const lang = t(courseNameKey);

  let audio = exercise.word.word;
  if (exercise.audio !== undefined && exercise.audio !== "") {
    audio = exercise.audio;
  }
  const sentence = audio !== exercise.word.word;
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    return () => {
      const synth: SpeechSynthesis | undefined = window.speechSynthesis;
      if (synth !== undefined) {
        synth.cancel();
      }
    };
  }, [exercise.word.id]);

  function play() {
    setPlaying(true);
    void speak(audio, exercise.word.courseCode, 0.7).finally(() => setPlaying(false));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (draft.trim() !== "") {
      onCheck();
    }
  }

  let promptText = t("practice.listenWord");
  if (sentence === true) {
    promptText = t("practice.listenSentence");
  }

  let playButtonClass = "listen-play";
  if (playing === true) {
    playButtonClass = "listen-play is-playing";
  }

  return (
    <>
      <p className="muted">{promptText}</p>
      <button
        type="button"
        className={playButtonClass}
        onClick={play}
        aria-label={t("practice.replay")}
      >
        🔊
      </button>
      <p className="muted small">{t("practice.replay")}</p>
      <form onSubmit={submit}>
        <input
          className="answer-input"
          value={draft}
          onChange={(event) => onDraft(event.target.value)}
          placeholder={t("practice.courseWord", { lang })}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          autoFocus
        />
        <HintActions
          word={exercise.word.word}
          draft={draft}
          hintLevel={hintLevel}
          onHint={onHint}
          onGiveUp={onGiveUp}
          hideSubmit
        />
      </form>
    </>
  );
}

function HintActions({
  word,
  draft,
  hintLevel,
  onHint,
  onGiveUp,
  hideSubmit,
}: {
  word: string;
  draft: string;
  hintLevel: number;
  onHint: () => void;
  onGiveUp: () => void;
  hideSubmit?: boolean;
}) {
  const { t } = useT();
  const canHintMore = wordHintPrefix(word, hintLevel + 1) !== "";

  let submitNode: ReactNode = null;
  if (hideSubmit !== true) {
    submitNode = (
      <button className="primary" type="submit" disabled={draft.trim() === ""}>
        {t("practice.check")}
      </button>
    );
  }

  let hintNode: ReactNode = null;
  if (canHintMore === true) {
    let hintLabel = t("practice.moreHint");
    if (hintLevel === 0) {
      hintLabel = t("practice.needHint");
    }
    hintNode = (
      <button type="button" onClick={onHint}>
        {hintLabel}
      </button>
    );
  }

  return (
    <div className="hint-actions">
      {submitNode}
      {hintNode}
      <button type="button" onClick={onGiveUp}>
        {t("practice.dontKnow")}
      </button>
    </div>
  );
}

function AddWordOffer({
  words,
  saving,
  onAdd,
}: {
  words: string[];
  saving: string;
  onAdd: (lemma: string) => void;
}) {
  const { t } = useT();
  return (
    <div className="hint-actions add-unknown">
      {words.map((lemma) => {
        let label = t("practice.addWord", { word: lemma });
        if (saving === lemma) {
          label = t("practice.addingWord");
        }
        return (
          <button
            key={lemma}
            className="primary"
            type="button"
            disabled={saving !== ""}
            onClick={() => onAdd(lemma)}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
