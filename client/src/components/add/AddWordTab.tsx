import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../../api";
import { useT } from "../../i18n";
import { nativeLangMeta } from "../../languages";
import { parseWordList } from "../../parseWordList";
import { useProfile } from "../../profile";
import { SpeakButton } from "../../speak";
import TopicPick from "../TopicPick";
import { CEFR_LEVELS, type CefrLevel, type WordContextInput, type WordInput } from "../../types";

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

type BatchDraft = {
  key: string;
  word: string;
  translation: string;
  definition: string;
  example: string;
  level: CefrLevel;
  topic: string;
  ipa: string;
  selected: boolean;
  error?: string;
};

export default function AddWordTab() {
  const { t } = useT();
  const { current, refresh } = useProfile();
  const navigate = useNavigate();

  let currentProfileLevel: CefrLevel | undefined = undefined;
  let currentLevel: CefrLevel = "B2";
  let nativeLang: string | undefined = undefined;
  let courseCode: string | undefined = undefined;
  if (current !== null) {
    currentProfileLevel = current.level;
    currentLevel = current.level;
    nativeLang = current.nativeLang;
    courseCode = current.courseCode;
  }

  const [rawInput, setRawInput] = useState("");
  const [form, setForm] = useState<WordInput>({ ...empty, level: currentLevel });
  const [error, setError] = useState("");
  const [enriching, setEnriching] = useState(false);
  const [enrichProgress, setEnrichProgress] = useState<{ done: number; total: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const enrichingRef = useRef(false);
  const [contextDrafts, setContextDrafts] = useState<WordContextInput[]>([]);
  const [selectedContexts, setSelectedContexts] = useState<Record<number, boolean>>({});
  const [ownSentence, setOwnSentence] = useState("");
  const [found, setFound] = useState(false);
  const [batchDrafts, setBatchDrafts] = useState<BatchDraft[] | null>(null);

  useEffect(() => {
    setForm((f) => ({ ...f, level: currentLevel }));
  }, [currentProfileLevel]);

  function update<K extends keyof WordInput>(key: K, value: WordInput[K]) {
    setForm((currentForm) => ({ ...currentForm, [key]: value }));
  }

  function updateContext(index: number, patch: Partial<WordContextInput>) {
    setContextDrafts((rows) =>
      rows.map((row, i) => {
        if (i === index) {
          return { ...row, ...patch };
        }
        return row;
      }),
    );
    if (patch.sentence !== undefined && index === 0) {
      update("example", patch.sentence);
    }
  }

  function updateBatch(index: number, patch: Partial<BatchDraft>) {
    setBatchDrafts((rows) => {
      if (rows === null) {
        return rows;
      }
      return rows.map((row, i) => {
        if (i === index) {
          return { ...row, ...patch };
        }
        return row;
      });
    });
  }

  async function findContexts() {
    const items = parseWordList(rawInput);
    if (items.length === 0 || enrichingRef.current === true) {
      return;
    }
    setError("");
    setBatchDrafts(null);
    setFound(false);
    setContextDrafts([]);
    setSelectedContexts({});
    setOwnSentence("");
    enrichingRef.current = true;
    setEnriching(true);

    try {
      if (items.length === 1) {
        const word = items[0];
        const context = await api.enrichWord({ word, level: form.level });
        let enrichedWord = word;
        if (context.word !== "") {
          enrichedWord = context.word;
        }
        setForm((currentForm) => {
          let nextTranslation = currentForm.translation;
          if (context.translation !== "") {
            nextTranslation = context.translation;
          }
          let nextDefinition = currentForm.definition;
          if (context.definition !== "") {
            nextDefinition = context.definition;
          }
          let nextExample = currentForm.example;
          if (context.example !== "") {
            nextExample = context.example;
          }
          let nextLevel = currentForm.level;
          if (context.level !== undefined && context.level.length > 0) {
            nextLevel = context.level;
          }
          let nextTopic = currentForm.topic;
          if (context.topic !== "") {
            nextTopic = context.topic;
          }
          let nextIpa = currentForm.ipa;
          if (context.ipa !== "") {
            nextIpa = context.ipa;
          }
          let nextSource = context.source;
          if (currentForm.source !== "") {
            nextSource = currentForm.source;
          }
          return {
            ...currentForm,
            word: enrichedWord,
            translation: nextTranslation,
            definition: nextDefinition,
            example: nextExample,
            level: nextLevel,
            topic: nextTopic,
            ipa: nextIpa,
            source: nextSource,
          };
        });
        if (context.example.trim() !== "") {
          setContextDrafts([
            {
              sentence: context.example,
              targetForm: enrichedWord,
              translation: context.translation,
              source: "ai",
            },
          ]);
          setSelectedContexts({ 0: true });
        }
        setFound(true);
        return;
      }

      setEnrichProgress({ done: 0, total: items.length });
      const drafts: BatchDraft[] = [];
      for (let i = 0; i < items.length; i += 1) {
        const word = items[i];
        try {
          const context = await api.enrichWord({ word, level: form.level });
          let draftWord = word;
          if (context.word !== "") {
            draftWord = context.word;
          }
          let draftTranslation = "";
          if (context.translation !== "") {
            draftTranslation = context.translation;
          }
          let draftDefinition = "";
          if (context.definition !== "") {
            draftDefinition = context.definition;
          }
          let draftExample = "";
          if (context.example !== "") {
            draftExample = context.example;
          }
          let draftLevel = form.level;
          if (context.level !== undefined && context.level.length > 0) {
            draftLevel = context.level;
          }
          let draftTopic = "";
          if (context.topic !== "") {
            draftTopic = context.topic;
          }
          let draftIpa = "";
          if (context.ipa !== "") {
            draftIpa = context.ipa;
          }
          drafts.push({
            key: `${word}-${i}`,
            word: draftWord,
            translation: draftTranslation,
            definition: draftDefinition,
            example: draftExample,
            level: draftLevel,
            topic: draftTopic,
            ipa: draftIpa,
            selected: true,
          });
        } catch (err) {
          let draftError = t("add.findError");
          if (err instanceof Error) {
            draftError = err.message;
          }
          drafts.push({
            key: `${word}-${i}`,
            word,
            translation: "",
            definition: "",
            example: "",
            level: form.level,
            topic: "",
            ipa: "",
            selected: true,
            error: draftError,
          });
        }
        setEnrichProgress({ done: i + 1, total: items.length });
      }
      setBatchDrafts(drafts);
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(t("add.findError"));
      }
    } finally {
      enrichingRef.current = false;
      setEnriching(false);
      setEnrichProgress(null);
    }
  }

  async function saveWord() {
    setError("");
    setSaving(true);
    try {
      const contexts = contextDrafts.filter((_, index) => selectedContexts[index] === true);
      if (ownSentence.trim() !== "") {
        contexts.push({
          sentence: ownSentence.trim(),
          targetForm: form.word.trim(),
          translation: form.translation,
          source: "user",
        });
      }
      await api.createWord({ ...form, contexts });
      await refresh();
      navigate("/vocabulary");
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(t("add.saveError"));
      }
    } finally {
      setSaving(false);
    }
  }

  async function saveBatch() {
    let chosen: BatchDraft[] = [];
    if (batchDrafts !== null) {
      chosen = batchDrafts.filter((row) => row.selected === true && row.word.trim() !== "");
    }
    if (chosen.length === 0) {
      return;
    }
    setError("");
    setSaving(true);
    try {
      for (const row of chosen) {
        let rowContexts: WordContextInput[] | undefined = undefined;
        if (row.example.trim() !== "") {
          rowContexts = [
            {
              sentence: row.example.trim(),
              targetForm: row.word.trim(),
              translation: row.translation,
              source: "ai",
            },
          ];
        }
        await api.createWord({
          word: row.word.trim(),
          translation: row.translation,
          definition: row.definition,
          example: row.example,
          level: row.level,
          topic: row.topic,
          source: "Manual",
          notes: "",
          ipa: row.ipa,
          contexts: rowContexts,
        });
      }
      await refresh();
      navigate("/vocabulary");
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(t("add.saveError"));
      }
    } finally {
      setSaving(false);
    }
  }

  const native = nativeLangMeta(nativeLang);
  const parsedCount = parseWordList(rawInput).length;
  let placeholder = t("add.wordPlaceholder");
  if (courseCode === "pl") {
    placeholder = t("add.wordPlaceholderPl");
  }
  let batchSelected = 0;
  if (batchDrafts !== null) {
    batchSelected = batchDrafts.filter((row) => row.selected === true).length;
  }

  let findButtonLabel = t("add.findContexts");
  if (enriching === true) {
    if (enrichProgress !== null) {
      findButtonLabel = t("add.enrichProgress", enrichProgress);
    } else {
      findButtonLabel = t("word.adding");
    }
  } else if (parsedCount > 1) {
    findButtonLabel = t("add.findContextsMany", { n: parsedCount });
  }

  let errorNode: ReactNode = null;
  if (error !== "") {
    errorNode = <p className="error">{error}</p>;
  }

  let skeletonNode: ReactNode = null;
  if (enriching === true) {
    let progressNode: ReactNode = null;
    if (enrichProgress !== null) {
      progressNode = (
        <p className="muted small">
          {t("add.enrichProgress", enrichProgress)}
        </p>
      );
    }
    skeletonNode = (
      <section className="card add-skeleton">
        <div className="skeleton" style={{ width: "40%", height: 26 }} />
        <div className="skeleton" style={{ width: "70%" }} />
        <div className="skeleton" />
        {progressNode}
      </section>
    );
  }

  let batchNode: ReactNode = null;
  if (batchDrafts !== null && enriching === false) {
    let saveBatchLabel = t("add.saveMany", { n: batchSelected });
    if (saving === true) {
      saveBatchLabel = t("add.saving");
    }
    batchNode = (
      <section className="card">
        <div className="ctx-label">
          {t("add.batchTitle", { n: batchDrafts.length })}{" "}
          <span className="muted">{t("add.batchPickHint")}</span>
        </div>
        <div className="stack">
          {batchDrafts.map((row, index) => {
            let pickClass = "ctx-pick";
            if (row.error !== undefined && row.error !== "") {
              pickClass = "ctx-pick ctx-pick--error";
            }
            let exampleNode: ReactNode = null;
            if (row.example !== "") {
              exampleNode = (
                <textarea
                  className="ctx-pick__sentence ctx-pick__example"
                  rows={2}
                  value={row.example}
                  onChange={(e) => updateBatch(index, { example: e.target.value })}
                />
              );
            }
            let rowErrorNode: ReactNode = null;
            if (row.error !== undefined && row.error !== "") {
              rowErrorNode = <p className="error small">{row.error}</p>;
            }
            return (
              <div key={row.key} className={pickClass}>
                <input
                  type="checkbox"
                  checked={row.selected}
                  onChange={(e) => updateBatch(index, { selected: e.target.checked })}
                  aria-label={row.word}
                />
                <div className="ctx-pick__body">
                  <input
                    className="ctx-pick__sentence"
                    value={row.word}
                    onChange={(e) => updateBatch(index, { word: e.target.value })}
                  />
                  <input
                    className="ctx-pick__translation"
                    value={row.translation}
                    onChange={(e) => updateBatch(index, { translation: e.target.value })}
                    placeholder={t("word.translation", { lang: native.nativeName })}
                  />
                  {exampleNode}
                  {rowErrorNode}
                </div>
              </div>
            );
          })}
        </div>
        <button
          type="button"
          className="button primary wide"
          disabled={saving === true || batchSelected === 0}
          onClick={() => void saveBatch()}
        >
          {saveBatchLabel}
        </button>
      </section>
    );
  }

  let foundNode: ReactNode = null;
  if (found === true && enriching === false && batchDrafts === null) {
    let ipaNode: ReactNode = null;
    if (form.ipa !== "") {
      ipaNode = <div className="ipa">{form.ipa}</div>;
    }
    let saveWordLabel = t("add.saveWord");
    if (saving === true) {
      saveWordLabel = t("add.saving");
    }
    foundNode = (
      <section className="card">
        <div className="sheet-h">
          <SpeakButton text={form.word} courseCode={courseCode} />
          <div>
            <h2>{form.word}</h2>
            {ipaNode}
          </div>
          <span className="tag">{form.level}</span>
        </div>

        <label className="f" htmlFor="add-tr">{t("word.translation", { lang: native.nativeName })}</label>
        <input
          id="add-tr"
          className="field"
          value={form.translation}
          onChange={(e) => update("translation", e.target.value)}
        />

        <div className="ctx-label">
          {t("add.contextsLabel")}{" "}
          <span className="muted">{t("add.contextsPickCount")}</span>
        </div>
        <div className="stack">
          {contextDrafts.map((ctx, index) => {
            const isChecked = selectedContexts[index] === true;
            let ctxTranslation = "";
            if (ctx.translation !== undefined) {
              ctxTranslation = ctx.translation;
            }
            return (
              <div key={index} className="ctx-pick">
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={(e) =>
                    setSelectedContexts((picked) => ({ ...picked, [index]: e.target.checked }))
                  }
                  aria-label={t("add.contextsLabel")}
                />
                <div className="ctx-pick__body">
                  <textarea
                    className="ctx-pick__sentence"
                    rows={2}
                    value={ctx.sentence}
                    onChange={(e) => updateContext(index, { sentence: e.target.value })}
                  />
                  <input
                    className="ctx-pick__translation"
                    value={ctxTranslation}
                    onChange={(e) => updateContext(index, { translation: e.target.value })}
                    placeholder={t("word.translation", { lang: native.nativeName })}
                  />
                </div>
              </div>
            );
          })}
          <label className="ctx-pick ctx-pick--own">
            <span className="ctx-pick__own-title">{t("add.ownContext")}</span>
            <textarea
              className="field"
              rows={2}
              value={ownSentence}
              onChange={(e) => setOwnSentence(e.target.value)}
              placeholder={t("add.ownContextPlaceholder")}
            />
          </label>
        </div>

        <details className="add-details">
          <summary>{t("add.extraSummary")}</summary>
          <div className="lv-row">
            {CEFR_LEVELS.map((level) => {
              let levelClass: string | undefined = undefined;
              if (form.level === level) {
                levelClass = "on";
              }
              return (
                <button
                  key={level}
                  type="button"
                  className={levelClass}
                  onClick={() => update("level", level)}
                >
                  {level}
                </button>
              );
            })}
          </div>
          <TopicPick allowCustom value={form.topic} onChange={(topic) => update("topic", topic)} />
          <input
            className="field"
            value={form.notes}
            onChange={(e) => update("notes", e.target.value)}
            placeholder={t("add.notesPlaceholder")}
          />
        </details>

        <button
          type="button"
          className="button primary wide"
          disabled={saving}
          onClick={() => void saveWord()}
        >
          {saveWordLabel}
        </button>
      </section>
    );
  }

  return (
    <div className="add-tab-stack">
      <section className="card">
        <label className="f" htmlFor="add-new-word">{t("add.fieldWord")}</label>
        <div className="add-row add-row--stack">
          <textarea
            id="add-new-word"
            className="field add-words-input"
            rows={3}
            value={rawInput}
            onChange={(e) => {
              setFound(false);
              setBatchDrafts(null);
              setRawInput(e.target.value);
              const items = parseWordList(e.target.value);
              if (items.length === 1) {
                update("word", items[0]);
              } else if (items.length === 0) {
                update("word", "");
              }
            }}
            placeholder={placeholder}
            autoComplete="off"
            autoCapitalize="none"
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey === true || e.ctrlKey === true)) {
                e.preventDefault();
                void findContexts();
              }
            }}
          />
          <button
            type="button"
            className="button primary add-row__btn"
            disabled={enriching === true || parsedCount === 0}
            onClick={() => void findContexts()}
          >
            ✨ {findButtonLabel}
          </button>
        </div>
        <p className="hint">{t("add.fieldHintMulti")}</p>
      </section>

      {errorNode}

      {skeletonNode}

      {batchNode}

      {foundNode}
    </div>
  );
}
