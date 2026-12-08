import { FormEvent, useEffect, useRef, useState, type FocusEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { useT } from "../i18n";
import { nativeLangMeta } from "../languages";
import { useProfile } from "../profile";
import { SpeakButton } from "../speak";
import TopicPick from "../components/TopicPick";
import { CEFR_LEVELS, type AiStatus, type WordContextInput, type WordInput } from "../types";

const empty: WordInput = {
  word: "",
  translation: "",
  definition: "",
  example: "",
  level: "B2",
  topic: "",
  source: "",
  notes: "",
  ipa: "",
};

export default function WordForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { current } = useProfile();
  const { t } = useT();

  let isEdit = false;
  if (id !== undefined && id !== "") {
    isEdit = true;
  }

  let currentId: number | undefined = undefined;
  let currentLevelDep: WordInput["level"] | undefined = undefined;
  let currentLevel: WordInput["level"] = "B2";
  let currentNativeLang: string | undefined = undefined;
  let currentCourseCode: string | undefined = undefined;
  if (current !== null) {
    currentId = current.id;
    currentLevelDep = current.level;
    currentLevel = current.level;
    currentNativeLang = current.nativeLang;
    currentCourseCode = current.courseCode;
  }

  const [form, setForm] = useState<WordInput>({
    ...empty,
    level: currentLevel,
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(isEdit);
  const [enriching, setEnriching] = useState(false);
  const [ai, setAi] = useState<AiStatus | null>(null);
  const [aiNote, setAiNote] = useState("");
  const enrichingRef = useRef(false);
  const [contextDrafts, setContextDrafts] = useState<WordContextInput[]>([]);
  const [selectedContexts, setSelectedContexts] = useState<Record<number, boolean>>({});

  useEffect(() => {
    api.getAiStatus().then(setAi).catch(() => setAi(null));
  }, [currentId]);

  useEffect(() => {
    if (id === undefined || id === "") {
      setForm({ ...empty, level: currentLevel });
      setContextDrafts([]);
      setSelectedContexts({});
      setLoading(false);
      setAiNote("");
      return;
    }

    api
      .getWord(id)
      .then((word) => {
        const rawIpa: string | undefined = word.ipa;
        let ipaValue = "";
        if (rawIpa !== undefined && rawIpa !== "") {
          ipaValue = rawIpa;
        }
        setForm({
          word: word.word,
          translation: word.translation,
          definition: word.definition,
          example: word.example,
          level: word.level,
          topic: word.topic,
          source: word.source,
          notes: word.notes,
          ipa: ipaValue,
        });
        let drafts: WordContextInput[] = [];
        if (word.contexts !== undefined) {
          drafts = word.contexts.map((ctx) => ({
            id: ctx.id,
            sentence: ctx.sentence,
            targetForm: ctx.targetForm,
            translation: ctx.translation,
            source: ctx.source,
          }));
        }
        setContextDrafts(drafts);
        setSelectedContexts(Object.fromEntries(drafts.map((_, index) => [index, true])));
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [id, currentId, currentLevelDep]);

  const native = nativeLangMeta(currentNativeLang);
  let courseLangKey = "courseLang.en";
  if (currentCourseCode === "pl") {
    courseLangKey = "courseLang.pl";
  }
  const courseLang = t(courseLangKey);

  function update<K extends keyof WordInput>(key: K, value: WordInput[K]) {
    setForm((currentForm) => ({ ...currentForm, [key]: value }));
  }

  function scrollFieldIntoView(event: FocusEvent<HTMLElement>) {
    const el = event.currentTarget;
    window.setTimeout(() => {
      el.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 120);
  }

  async function addContext(force = true) {
    const word = form.word.trim();
    if (word === "" || enrichingRef.current === true) {
      return;
    }
    if (
      force === false &&
      (form.translation.trim() !== "" || form.definition.trim() !== "" || form.example.trim() !== "")
    ) {
      return;
    }

    setError("");
    setAiNote("");
    enrichingRef.current = true;
    setEnriching(true);
    try {
      const context = await api.enrichWord({ word, level: form.level });
      setForm((currentForm) => {
        let nextWord = currentForm.word.trim();
        if (nextWord === "") {
          nextWord = context.word;
        }
        let nextTranslation = currentForm.translation;
        if (force === true || currentForm.translation === "") {
          nextTranslation = context.translation;
        }
        let nextDefinition = currentForm.definition;
        if (force === true || currentForm.definition === "") {
          nextDefinition = context.definition;
        }
        let nextExample = currentForm.example;
        if (force === true || currentForm.example === "") {
          nextExample = context.example;
        }
        let nextLevel: WordInput["level"] = currentForm.level;
        if (CEFR_LEVELS.includes(context.level) === true) {
          nextLevel = context.level;
        }
        let nextTopic = currentForm.topic;
        if (force === true || currentForm.topic === "") {
          if (context.topic !== "") {
            nextTopic = context.topic;
          }
        }
        let nextSource = currentForm.source;
        if (nextSource === "") {
          nextSource = context.source;
        }
        let nextNotes = currentForm.notes;
        if (nextNotes === "") {
          nextNotes = context.notes;
        }
        let nextIpa = currentForm.ipa;
        if (force === true || currentForm.ipa === "") {
          if (context.ipa !== "") {
            nextIpa = context.ipa;
          }
        }
        return {
          ...currentForm,
          word: nextWord,
          translation: nextTranslation,
          definition: nextDefinition,
          example: nextExample,
          level: nextLevel,
          topic: nextTopic,
          source: nextSource,
          notes: nextNotes,
          ipa: nextIpa,
        };
      });
      if (context.example.trim() !== "") {
        setContextDrafts((rows) => {
          const next = [
            ...rows,
            {
              sentence: context.example,
              targetForm: context.word,
              translation: context.translation,
              source: "ai" as const,
            },
          ];
          setSelectedContexts((picked) => ({ ...picked, [next.length - 1]: true }));
          return next;
        });
      }
      if (context.provider === "dictionary") {
        setAiNote(t("word.contextDict"));
      } else {
        setAiNote(t("word.contextAi"));
      }
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Could not add context");
      }
    } finally {
      enrichingRef.current = false;
      setEnriching(false);
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      const contexts = contextDrafts.filter((_, index) => selectedContexts[index] === true);
      const payload = { ...form, contexts };
      if (isEdit === true && id !== undefined && id !== "") {
        await api.updateWord(Number(id), payload);
      } else {
        await api.createWord(payload);
      }
      navigate("/vocabulary");
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Could not save word");
      }
    }
  }

  if (loading === true) {
    return <p className="muted">{t("word.loading")}</p>;
  }

  let eyebrowText = t("word.addEyebrow");
  let headingText = t("word.addTitle");
  if (isEdit === true) {
    eyebrowText = t("word.editEyebrow");
    headingText = t("word.editTitle");
  }

  let createLinksNode: ReactNode = null;
  if (isEdit === false) {
    createLinksNode = (
      <p className="muted word-form__links">
        <Link to="/from-text">{t("word.fromTextLink")}</Link>
        {" · "}
        <Link to="/suggest">{t("word.suggestLink")}</Link>
      </p>
    );
  }

  let wordPlaceholder = "e.g. sustainable";
  let ipaPlaceholder = "e.g. /səˈsteɪnəbl/";
  if (currentCourseCode === "pl") {
    wordPlaceholder = "e.g. zrównoważony";
    ipaPlaceholder = "e.g. /zɾu.nɔˈva.ʐɔ.nɨ/";
  }

  let isAddContextDisabled = false;
  if (enriching === true || form.word.trim() === "") {
    isAddContextDisabled = true;
  }

  let addContextBtnLabel = t("word.addContext");
  if (enriching === true) {
    addContextBtnLabel = t("word.adding");
  }

  let aiHintText = `Type a word, then add a ${native.nativeName} translation and a ${courseLang} definition and example.`;
  if (aiNote !== "") {
    aiHintText = aiNote;
  } else if (ai !== null && ai.label !== "") {
    aiHintText = ai.label;
  }

  let contextsFieldsetNode: ReactNode = null;
  if (contextDrafts.length > 0) {
    contextsFieldsetNode = (
      <fieldset className="word-form__fieldset">
        <legend>{t("word.contextsPick")}</legend>
        <p className="muted small">{t("word.contextsPickHint")}</p>
        <ul className="word-context-list">
          {contextDrafts.map((ctx, index) => (
            <li key={`${ctx.sentence}-${index}`}>
              <label className="word-context-list__item">
                <input
                  type="checkbox"
                  checked={selectedContexts[index] === true}
                  onChange={(event) =>
                    setSelectedContexts((picked) => ({
                      ...picked,
                      [index]: event.target.checked,
                    }))
                  }
                />
                <span>{ctx.sentence}</span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
    );
  }

  let errorNode: ReactNode = null;
  if (error !== "") {
    errorNode = <p className="error">{error}</p>;
  }

  return (
    <div className="word-form">
      <div className="eyebrow">{eyebrowText}</div>
      <h1>{headingText}</h1>
      {createLinksNode}
      <div className="card word-form__card">
        <form onSubmit={onSubmit}>
          <label>{t("word.word")}</label>
          <div className="word-ai-row">
            <input
              value={form.word}
              onChange={(e) => update("word", e.target.value)}
              onFocus={scrollFieldIntoView}
              onBlur={(event) => {
                const next = event.relatedTarget;
                if (next instanceof HTMLElement && next.closest("button") !== null) {
                  return;
                }
                if (isEdit === false) {
                  void addContext(false);
                }
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void addContext(true);
                }
              }}
              required
              placeholder={wordPlaceholder}
            />
            <div className="word-ai-row__actions">
              <button
                type="button"
                className="primary"
                onClick={() => void addContext(true)}
                disabled={isAddContextDisabled}
              >
                {addContextBtnLabel}
              </button>
              <SpeakButton text={form.word} courseCode={currentCourseCode} />
            </div>
          </div>
          <p className="muted small ai-hint">{aiHintText}</p>

          <label>{t("word.ipa")}</label>
          <input
            value={form.ipa}
            onChange={(e) => update("ipa", e.target.value)}
            onFocus={scrollFieldIntoView}
            placeholder={ipaPlaceholder}
          />

          <label>{t("word.translation", { lang: native.nativeName })}</label>
          <input
            value={form.translation}
            onChange={(e) => update("translation", e.target.value)}
            onFocus={scrollFieldIntoView}
            placeholder={`e.g. ${native.example}`}
          />

          <label>{t("word.definition", { lang: courseLang })}</label>
          <textarea
            value={form.definition}
            onChange={(e) => update("definition", e.target.value)}
            onFocus={scrollFieldIntoView}
            rows={2}
            placeholder={t("word.definitionHint", { lang: courseLang })}
          />

          <label>{t("word.example")}</label>
          <textarea
            value={form.example}
            onChange={(e) => update("example", e.target.value)}
            onFocus={scrollFieldIntoView}
            rows={2}
            placeholder={t("word.exampleHint", { lang: courseLang })}
          />

          {contextsFieldsetNode}

          <fieldset className="word-form__fieldset word-form__fieldset--extra">
            <legend>{t("word.extra")}</legend>
            <p className="muted small">{t("word.level")}</p>
            <div className="level-pick">
              {CEFR_LEVELS.map((item) => {
                let levelBtnClassName = "course-pick-btn";
                if (form.level === item) {
                  levelBtnClassName = "course-pick-btn selected";
                }
                return (
                  <button
                    key={item}
                    type="button"
                    className={levelBtnClassName}
                    onClick={() => update("level", item)}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
            <p className="muted small" style={{ marginTop: 12 }}>{t("word.topic")}</p>
            <TopicPick
              value={form.topic}
              onChange={(next) => update("topic", next)}
              allowCustom
            />
            <label>{t("word.source")}</label>
            <input
              value={form.source}
              onChange={(e) => update("source", e.target.value)}
              onFocus={scrollFieldIntoView}
              placeholder="Article, course, conversation..."
            />
            <label>{t("word.notes")}</label>
            <textarea
              value={form.notes}
              onChange={(e) => update("notes", e.target.value)}
              onFocus={scrollFieldIntoView}
              rows={2}
              placeholder={t("word.notesPlaceholder")}
            />
          </fieldset>

          {errorNode}

          <div className="form-actions word-form__actions">
            <button type="submit" className="primary">
              {t("word.save")}
            </button>
            <Link className="button" to="/vocabulary">
              {t("word.cancel")}
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
