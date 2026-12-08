import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import StrengthMeter, { statusStrength } from "../components/StrengthMeter";
import Toast from "../components/Toast";
import { downloadVocabExcel, parseVocabFile } from "../excel";
import { useT } from "../i18n";
import { useProfile } from "../profile";
import { ShareBox } from "../ShareBox";
import { SpeakButton } from "../speak";
import { CEFR_LEVELS, type Word } from "../types";
import { filterVocab, highlightParts } from "../vocabSearch";

type VocabView = "cards" | "table";
type WordFilter = "all" | "weak" | "learning" | "familiar" | "new" | "mastered";
const VIEW_KEY = "vc_vocab_view";

function readView(): VocabView {
  try {
    if (localStorage.getItem(VIEW_KEY) === "table") {
      return "table";
    }
    return "cards";
  } catch {
    return "cards";
  }
}

function getWordContextsTotal(word: Word): number {
  if (word.contextsTotal !== undefined) {
    return word.contextsTotal;
  }
  if (word.contexts !== undefined) {
    return word.contexts.length;
  }
  return 0;
}

function getWordContextsMastered(word: Word): number {
  if (word.contextsMastered !== undefined) {
    return word.contextsMastered;
  }
  return 0;
}

export default function Vocabulary() {
  const { t } = useT();
  const { current, refresh } = useProfile();
  const fileRef = useRef<HTMLInputElement>(null);
  const [words, setWords] = useState<Word[]>([]);
  const [search, setSearch] = useState("");
  const [level, setLevel] = useState("");
  const [wordFilter, setWordFilter] = useState<WordFilter>("all");
  const [weakIds, setWeakIds] = useState<Set<number>>(new Set());
  const [view, setView] = useState<VocabView>(readView);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [importing, setImporting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [toast, setToast] = useState<{ message: string; undo?: () => void } | null>(null);
  const pendingDelete = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dismissToast = useCallback(() => setToast(null), []);

  let currentId: number | undefined = undefined;
  let currentCourseCode: string | undefined = undefined;
  if (current !== null) {
    currentId = current.id;
    currentCourseCode = current.courseCode;
  }

  useEffect(() => {
    api
      .getWords()
      .then((list) => {
        setWords(list);
        setLoadError("");
      })
      .catch((err: Error) => setLoadError(err.message));
    api
      .getMistakes()
      .then((data) => setWeakIds(new Set(data.words.map((w) => w.id))))
      .catch(() => setWeakIds(new Set()));
  }, [currentId, currentCourseCode]);

  function chooseView(next: VocabView) {
    setView(next);
    localStorage.setItem(VIEW_KEY, next);
  }

  const filtered = useMemo(() => {
    let list = filterVocab(words, search, level);
    if (wordFilter === "all") {
      return list;
    }
    return list.filter((word) => {
      const s = statusStrength(word.status);
      switch (wordFilter) {
        case "weak":
          return weakIds.has(word.id);
        case "learning":
          return s >= 1 && s <= 2;
        case "familiar":
          return s === 3;
        case "new":
          return s === 0;
        case "mastered":
          return s >= 4;
        default:
          return true;
      }
    });
  }, [words, search, level, wordFilter, weakIds]);

  const contextStats = useMemo(() => {
    const total = words.reduce((a, w) => a + getWordContextsTotal(w), 0);
    const ok = words.reduce((a, w) => a + getWordContextsMastered(w), 0);
    const groups = [0, 0, 0, 0];
    for (const w of words) {
      const s = statusStrength(w.status);
      if (s === 0) {
        groups[0]++;
      } else if (s <= 2) {
        groups[1]++;
      } else if (s === 3) {
        groups[2]++;
      } else {
        groups[3]++;
      }
    }
    return { total, ok, groups };
  }, [words]);

  const filterDefs: { id: WordFilter; labelKey: string; count: (w: Word) => boolean }[] = [
    { id: "all", labelKey: "vocab.filterAll", count: () => true },
    { id: "weak", labelKey: "vocab.filterWeak", count: (w) => weakIds.has(w.id) },
    {
      id: "learning",
      labelKey: "vocab.filterLearning",
      count: (w) => {
        const s = statusStrength(w.status);
        return s >= 1 && s <= 2;
      },
    },
    { id: "familiar", labelKey: "vocab.filterFamiliar", count: (w) => statusStrength(w.status) === 3 },
    { id: "new", labelKey: "vocab.filterNew", count: (w) => statusStrength(w.status) === 0 },
    { id: "mastered", labelKey: "vocab.filterMastered", count: (w) => statusStrength(w.status) >= 4 },
  ];

  function remove(id: number) {
    const word = words.find((item) => item.id === id);
    if (word === undefined) {
      return;
    }
    if (pendingDelete.current !== null) {
      clearTimeout(pendingDelete.current);
    }
    const snapshot = words;
    setWords((currentWords) => currentWords.filter((item) => item.id !== id));
    setToast({
      message: t("vocab.deletedToast"),
      undo: () => {
        if (pendingDelete.current !== null) {
          clearTimeout(pendingDelete.current);
        }
        pendingDelete.current = null;
        setWords(snapshot);
        setToast(null);
      },
    });
    pendingDelete.current = setTimeout(() => {
      pendingDelete.current = null;
      void api.deleteWord(word.id).catch(() => setWords(snapshot));
    }, 5000);
  }

  async function onExport() {
    setError("");
    setNotice("");
    try {
      let course = "en";
      if (current !== null && current.courseCode !== "") {
        course = current.courseCode;
      }
      await downloadVocabExcel(words, `vocabulary-${course}.xlsx`);
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(t("vocab.exportError"));
      }
    }
  }

  async function onImport(file: File | undefined) {
    if (file === undefined) {
      return;
    }
    setError("");
    setNotice("");
    setImporting(true);
    try {
      let defaultLevel: Word["level"] = "B2";
      if (current !== null) {
        defaultLevel = current.level;
      }
      const items = await parseVocabFile(await file.arrayBuffer(), defaultLevel);
      if (items.length === 0) {
        setError(t("vocab.importNone"));
        return;
      }
      const result = await api.importWords(items);
      setWords(await api.getWords());
      await refresh();
      setNotice(t("vocab.imported", { added: result.added, skipped: result.skipped }));
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(t("vocab.importError"));
      }
    } finally {
      setImporting(false);
      if (fileRef.current !== null) {
        fileRef.current.value = "";
      }
    }
  }

  if (loadError !== "") {
    return <div className="card empty">{loadError}</div>;
  }

  let toastNode: ReactNode = null;
  if (toast !== null) {
    let toastActionLabel: string | undefined = undefined;
    if (toast.undo !== undefined) {
      toastActionLabel = t("common.toastUndo");
    }
    toastNode = (
      <Toast
        message={toast.message}
        actionLabel={toastActionLabel}
        onAction={toast.undo}
        onDismiss={dismissToast}
      />
    );
  }

  let levelNoticeNode: ReactNode = null;
  if (level !== "") {
    levelNoticeNode = (
      <p className="muted small">
        {t("vocab.allLevels")}: {level}{" "}
        <button type="button" className="linkish" onClick={() => setLevel("")}>×</button>
      </p>
    );
  }

  let noticeNode: ReactNode = null;
  if (notice !== "") {
    noticeNode = <p className="muted">{notice}</p>;
  }

  let errorNode: ReactNode = null;
  if (error !== "") {
    errorNode = <p className="error">{error}</p>;
  }

  let listContentNode: ReactNode = null;
  if (filtered.length === 0) {
    listContentNode = <div className="empty">{t("vocab.empty")}</div>;
  } else if (view === "table") {
    listContentNode = <VocabTable words={filtered} query={search} onRemove={remove} />;
  } else {
    listContentNode = (
      <ul className="word-list">
        {filtered.map((word) => {
          let weakTagNode: ReactNode = null;
          if (weakIds.has(word.id) === true) {
            weakTagNode = <span className="tag bad">{t("vocab.filterWeak")}</span>;
          }
          let newTagNode: ReactNode = null;
          if (word.status === "New") {
            newTagNode = <span className="tag brand">{t("vocab.filterNew")}</span>;
          }
          let meaningText = word.definition;
          if (word.translation !== "") {
            meaningText = word.translation;
          }
          const wordContextsTotal = getWordContextsTotal(word);
          const wordContextsMastered = getWordContextsMastered(word);
          return (
            <li key={word.id}>
              <Link to={`/words/${word.id}`} className="word-row">
                <div className="wr-main">
                  <div className="wr-word">
                    <Hit text={word.word} query={search} />
                    {weakTagNode}
                    {newTagNode}
                  </div>
                  <div className="wr-tr">
                    <Hit text={meaningText} query={search} />
                  </div>
                </div>
                <div
                  className="wr-ctx"
                  title={t("vocab.contextsMastered", {
                    n: wordContextsMastered,
                    total: wordContextsTotal,
                  })}
                >
                  {Array.from({ length: wordContextsTotal }).map((_, i) => {
                    let dotClassName = "";
                    if (wordContextsMastered > i) {
                      dotClassName = "on";
                    }
                    return <i key={i} className={dotClassName} />;
                  })}
                </div>
                <StrengthMeter strength={statusStrength(word.status)} />
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }

  let cardsBtnClassName = "";
  if (view === "cards") {
    cardsBtnClassName = "selected";
  }

  let tableBtnClassName = "";
  if (view === "table") {
    tableBtnClassName = "selected";
  }

  let importBtnLabel = t("vocab.import");
  if (importing === true) {
    importBtnLabel = t("vocab.importing");
  }

  let shareCardNode: ReactNode = null;
  if (sharing === true) {
    shareCardNode = (
      <div className="card">
        <h2>{t("share.boxTitle")}</h2>
        <ShareBox />
      </div>
    );
  }

  return (
    <>
      {toastNode}
      <div className="proto-page hub-page">
        <div className="page-h">
          <h1>{t("vocab.title")}</h1>
          <Link className="button primary btn sm page-h__cta" to="/add">
            + {t("vocab.add")}
          </Link>
        </div>

        <section className="card">
          <div>
            <b className="vocab-ctx-head">
              {contextStats.ok} / {contextStats.total}
            </b>{" "}
            <span className="muted vocab-ctx-head__label">{t("vocab.contextsSummary")}</span>
          </div>
          <div className="seg-bar">
            {contextStats.groups.map((g, i) => {
              let flexValue = 0;
              if (g > 0) {
                flexValue = g;
              }
              return <i key={i} className={`c${i}`} style={{ flex: flexValue }} />;
            })}
          </div>
          <div className="legend">
            <span><i className="dot c0" />{t("vocab.filterNew")} <b>{contextStats.groups[0]}</b></span>
            <span><i className="dot c1" />{t("vocab.filterLearning")} <b>{contextStats.groups[1]}</b></span>
            <span><i className="dot c2" />{t("vocab.filterFamiliar")} <b>{contextStats.groups[2]}</b></span>
            <span><i className="dot c3" />{t("vocab.filterMastered")} <b>{contextStats.groups[3]}</b></span>
          </div>
          <p className="muted small" style={{ marginTop: 10 }}>{t("vocab.contextsLegend")}</p>
        </section>

        <label className="search">
          <span aria-hidden="true">🔍</span>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("vocab.search")}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label={t("vocab.search")}
          />
        </label>

        <div className="chips-row" role="tablist">
          {filterDefs.map((f) => {
            let chipClassName = "fchip";
            if (wordFilter === f.id) {
              chipClassName = "fchip on";
            }
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={wordFilter === f.id}
                className={chipClassName}
                onClick={() => setWordFilter(f.id)}
              >
                {t(f.labelKey)}
                <b>{words.filter(f.count).length}</b>
              </button>
            );
          })}
        </div>

        {levelNoticeNode}
        {noticeNode}
        {errorNode}
        {listContentNode}

        <details className="vocab-tools-fold">
          <summary>{t("vocab.tools")}</summary>
          <div className="toolbar vocab-tools-inner">
            <select value={level} onChange={(e) => setLevel(e.target.value)}>
              <option value="">{t("vocab.allLevels")}</option>
              {CEFR_LEVELS.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
            <div className="view-toggle" role="group" aria-label={t("vocab.view")}>
              <button type="button" className={cardsBtnClassName} onClick={() => chooseView("cards")}>
                {t("vocab.cards")}
              </button>
              <button type="button" className={tableBtnClassName} onClick={() => chooseView("table")}>
                {t("vocab.table")}
              </button>
            </div>
            <button type="button" onClick={() => void onExport()}>{t("vocab.export")}</button>
            <button
              type="button"
              disabled={importing}
              onClick={() => {
                if (fileRef.current !== null) {
                  fileRef.current.click();
                }
              }}
            >
              {importBtnLabel}
            </button>
            <button
              type="button"
              onClick={() =>
                setSharing((open) => {
                  if (open === true) {
                    return false;
                  }
                  return true;
                })
              }
            >
              {t("share.copy")}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              hidden
              onChange={(event) => {
                const files = event.target.files;
                let selectedFile: File | undefined = undefined;
                if (files !== null && files.length > 0) {
                  selectedFile = files[0];
                }
                void onImport(selectedFile);
              }}
            />
          </div>
          {shareCardNode}
        </details>
      </div>
    </>
  );
}

function VocabTable({
  words,
  query,
  onRemove,
}: {
  words: Word[];
  query: string;
  onRemove: (id: number) => void;
}) {
  const { t } = useT();
  return (
    <div className="card table-card">
      <table>
        <thead>
          <tr>
            <th>{t("vocab.word")}</th>
            <th>{t("vocab.meaning")}</th>
            <th>{t("word.level")}</th>
            <th>{t("vocab.status")}</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {words.map((word) => {
            let topicNode: ReactNode = null;
            if (word.topic !== "") {
              topicNode = (
                <>
                  <br />
                  <span className="muted small">
                    <Hit text={word.topic} query={query} />
                  </span>
                </>
              );
            }
            return (
              <tr key={word.id}>
                <td>
                  <WordHead word={word} query={query} />
                  {topicNode}
                </td>
                <td>
                  <WordContext word={word} query={query} compact />
                </td>
                <td>
                  <span className="badge">{word.level}</span>
                </td>
                <td>
                  <span className={`status status-${word.status.toLowerCase()}`}>
                    {t(`status.${word.status}`)}
                  </span>
                </td>
                <td>
                  <div className="form-actions">
                    <Link className="button" to={`/words/${word.id}`}>
                      {t("vocab.edit")}
                    </Link>
                    <button className="danger" type="button" onClick={() => void onRemove(word.id)}>
                      {t("vocab.delete")}
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function WordHead({ word, query }: { word: Word; query: string }) {
  let ipaNode: ReactNode = null;
  if (word.ipa !== "") {
    ipaNode = <span className="ipa">{word.ipa}</span>;
  }
  return (
    <div className="vocab-word">
      <Link to={`/words/${word.id}`}>
        <strong>
          <Hit text={word.word} query={query} />
        </strong>
      </Link>
      <SpeakButton text={word.word} courseCode={word.courseCode} />
      {ipaNode}
    </div>
  );
}

function WordContext({ word, query, compact }: { word: Word; query: string; compact?: boolean }) {
  const { t } = useT();

  let translationClassName = "vocab-translation";
  if (compact === true) {
    translationClassName = "vocab-translation compact";
  }

  let translationNode: ReactNode = null;
  if (word.translation !== "") {
    translationNode = (
      <p className={translationClassName}>
        <Hit text={word.translation} query={query} />
      </p>
    );
  }

  let definitionNode: ReactNode = null;
  if (word.definition !== "") {
    definitionNode = (
      <p className="vocab-definition">
        <Hit text={word.definition} query={query} />
      </p>
    );
  }

  let exampleNode: ReactNode = null;
  if (word.example !== "") {
    exampleNode = (
      <p className="vocab-example">
        <Hit text={word.example} query={query} />{" "}
        <SpeakButton text={word.example} courseCode={word.courseCode} />
      </p>
    );
  }

  let contextsTotal = 0;
  if (word.contextsTotal !== undefined) {
    contextsTotal = word.contextsTotal;
  }

  let contextsMastered = 0;
  if (word.contextsMastered !== undefined) {
    contextsMastered = word.contextsMastered;
  }

  let contextsNode: ReactNode = null;
  if (contextsTotal > 0) {
    contextsNode = (
      <p className="muted small">
        {t("vocab.contextsMastered", {
          n: contextsMastered,
          total: contextsTotal,
        })}
      </p>
    );
  }

  return (
    <>
      {translationNode}
      {definitionNode}
      {exampleNode}
      {contextsNode}
    </>
  );
}

function Hit({ text, query }: { text: string; query: string }) {
  return (
    <>
      {highlightParts(text, query).map((part, index) => {
        if (part.hit === true) {
          return (
            <mark key={`${part.text}-${index}`} className="search-hit">
              {part.text}
            </mark>
          );
        }
        return <span key={`${part.text}-${index}`}>{part.text}</span>;
      })}
    </>
  );
}
