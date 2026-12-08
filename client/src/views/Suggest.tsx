import { FormEvent, type ReactNode, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { courseLanguage } from "../courses";
import { useT } from "../i18n";
import { nativeLangMeta } from "../languages";
import { LexBubble, readMascotOpen, writeMascotOpen } from "../lex";
import { type MascotMood } from "../mascot";
import { useProfile } from "../profile";
import { SpeakButton } from "../speak";
import TopicPick from "../components/TopicPick";
import { VOCAB_TOPICS } from "../topics";
import { CEFR_LEVELS, type CefrLevel, type SuggestedWord, type SuggestResult } from "../types";

type RowStatus = "idle" | "adding" | "saved" | "error";

type Row = SuggestedWord & {
  selected: boolean;
  status: RowStatus;
  message: string;
  definition?: string;
  example?: string;
  ipa?: string;
  wordId?: number;
};

export default function Suggest() {
  const { t } = useT();
  const { current, refresh } = useProfile();
  let currentNativeLang: string | undefined = undefined;
  let currentCourseCode: string | undefined = undefined;
  let initialLevel: CefrLevel = "B2";
  if (current !== null) {
    currentNativeLang = current.nativeLang;
    currentCourseCode = current.courseCode;
    initialLevel = current.level;
  }
  const native = nativeLangMeta(currentNativeLang);
  const language = courseLanguage(currentCourseCode);
  const [level, setLevel] = useState<CefrLevel>(initialLevel);
  const [topic, setTopic] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [result, setResult] = useState<SuggestResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [addingAll, setAddingAll] = useState(false);
  const [mascotOpen, setMascotOpen] = useState(readMascotOpen);

  const selected = useMemo(() => {
    if (rows === null) {
      return [];
    }
    return rows.filter(
      (row) => row.selected === true && row.alreadyKnown === false && row.status !== "saved",
    );
  }, [rows]);

  async function onSuggest(event?: FormEvent) {
    if (event !== undefined) {
      event.preventDefault();
    }
    setError("");
    setBusy(true);
    try {
      let requestTopic: string | undefined = undefined;
      if (topic !== "") {
        requestTopic = topic;
      }
      const next = await api.suggestWords({ level, topic: requestTopic });
      setResult(next);
      setRows(
        next.words.map((item) => ({
          ...item,
          selected: item.recommended === true && item.alreadyKnown === false,
          status: "idle",
          message: "",
        })),
      );
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Could not suggest words");
      }
    } finally {
      setBusy(false);
    }
  }

  function toggle(word: string) {
    setRows((currentRows) => {
      if (currentRows === null) {
        return null;
      }
      return currentRows.map((row) => {
        if (row.word === word && row.alreadyKnown === false && row.status !== "saved") {
          return { ...row, selected: row.selected === false };
        }
        return row;
      });
    });
  }

  async function addOne(target: Row) {
    if (target.alreadyKnown === true || target.status === "saved" || target.status === "adding") {
      return;
    }
    setRows((currentRows) => {
      if (currentRows === null) {
        return null;
      }
      return currentRows.map((row) => {
        if (row.word === target.word) {
          return { ...row, status: "adding", message: "" };
        }
        return row;
      });
    });
    try {
      let translation = target.translation;
      let definition = "";
      if (target.definition !== undefined && target.definition !== "") {
        definition = target.definition;
      }
      let example = "";
      if (target.example !== undefined && target.example !== "") {
        example = target.example;
      }
      let wordLevel = level;
      let wordTopic = target.topic;
      let notes = "";
      if (target.why !== undefined && target.why !== "") {
        notes = target.why;
      }
      let ipa = "";
      try {
        const context = await api.enrichWord({ word: target.word, level });
        if (context.translation !== "") {
          translation = context.translation;
        }
        if (context.definition !== "") {
          definition = context.definition;
        }
        if (context.example !== "") {
          example = context.example;
        }
        if (context.level !== undefined && String(context.level) !== "") {
          wordLevel = context.level;
        }
        if (context.topic !== "") {
          wordTopic = context.topic;
        }
        if (context.notes !== "") {
          notes = context.notes;
        }
        if (context.ipa !== undefined && context.ipa !== "") {
          ipa = context.ipa;
        }
      } catch {}
      const created = await api.createWord({
        word: target.word,
        translation,
        definition,
        example,
        level: wordLevel,
        topic: wordTopic,
        source: `Suggested ${level}`,
        notes,
        ipa,
      });
      setRows((currentRows) => {
        if (currentRows === null) {
          return null;
        }
        return currentRows.map((row) => {
          if (row.word !== target.word) {
            return row;
          }
          let savedTranslation = translation;
          if (created.translation !== "") {
            savedTranslation = created.translation;
          }
          let savedTopic = wordTopic;
          if (created.topic !== "") {
            savedTopic = created.topic;
          }
          let savedDefinition = definition;
          if (created.definition !== "") {
            savedDefinition = created.definition;
          }
          let savedExample = example;
          if (created.example !== "") {
            savedExample = created.example;
          }
          let savedIpa = ipa;
          if (created.ipa !== "") {
            savedIpa = created.ipa;
          }
          return {
            ...row,
            translation: savedTranslation,
            topic: savedTopic,
            definition: savedDefinition,
            example: savedExample,
            ipa: savedIpa,
            wordId: created.id,
            selected: false,
            status: "saved",
            message: t("suggest.added"),
          };
        });
      });
      await refresh();
    } catch (err) {
      let failureMessage = t("suggest.addError");
      if (err instanceof Error) {
        failureMessage = err.message;
      }
      setRows((currentRows) => {
        if (currentRows === null) {
          return null;
        }
        return currentRows.map((row) => {
          if (row.word === target.word) {
            return {
              ...row,
              status: "error",
              message: failureMessage,
            };
          }
          return row;
        });
      });
    }
  }

  async function addSelected() {
    if (selected.length === 0 || addingAll === true) {
      return;
    }
    setAddingAll(true);
    setError("");
    for (const row of selected) {
      await addOne(row);
    }
    setAddingAll(false);
  }

  function applyLexPicks() {
    setRows((currentRows) => {
      if (currentRows === null) {
        return null;
      }
      return currentRows.map((row) => ({
        ...row,
        selected: row.recommended === true && row.alreadyKnown === false && row.status !== "saved",
      }));
    });
  }

  function setCoachOpen(open: boolean) {
    setMascotOpen(open);
    writeMascotOpen(open);
  }

  let errorNotice: ReactNode = null;
  if (error !== "") {
    errorNotice = <p className="error">{error}</p>;
  }

  let submitLabel = t("suggest.go");
  if (busy === true) {
    submitLabel = t("common.loading");
  } else if (rows !== null) {
    submitLabel = t("suggest.again");
  }

  let resultsSection: ReactNode = null;
  if (rows !== null) {
    if (rows.length === 0) {
      resultsSection = (
        <div style={{ marginTop: 18 }}>
          <div className="card empty">
            <h2>{t("suggest.empty")}</h2>
          </div>
        </div>
      );
    } else {
      let sourceSummary = "";
      if (result !== null && result.source === "ai") {
        sourceSummary = t("suggest.sourceAi", { level: result.level });
      } else {
        let bankLevel = level;
        if (result !== null) {
          bankLevel = result.level;
        }
        sourceSummary = t("suggest.sourceBank", { level: bankLevel });
      }

      let addSelectedLabel = t("from.addSelected", { n: selected.length });
      if (addingAll === true) {
        addSelectedLabel = t("word.adding");
      }

      resultsSection = (
        <div style={{ marginTop: 18 }}>
          <div className="toolbar">
            <p className="muted" style={{ margin: 0 }}>
              {sourceSummary} {t("suggest.selected", { n: selected.length })}
            </p>
            <button
              className="primary"
              type="button"
              disabled={selected.length === 0 || addingAll === true}
              onClick={() => void addSelected()}
            >
              {addSelectedLabel}
            </button>
          </div>
          <div className="extract-list">
            {rows.map((row) => {
              let cardClassName = "card extract-card";
              if (row.alreadyKnown === true) {
                cardClassName += " is-known";
              }
              if (row.status === "saved") {
                cardClassName += " is-saved";
              }
              if (row.recommended === true && row.alreadyKnown === false) {
                cardClassName += " is-pick";
              }

              let translationNode: ReactNode = null;
              if (row.translation !== "") {
                translationNode = <span className="muted"> · {row.translation}</span>;
              }

              let lexBadge: ReactNode = null;
              if (row.recommended === true && row.alreadyKnown === false && row.status !== "saved") {
                lexBadge = <p className="lex-pick">{t("suggest.lexBadge")}</p>;
              }

              let topicNode: ReactNode = null;
              if (row.topic !== "") {
                let topicLabel = row.topic;
                if ((VOCAB_TOPICS as readonly string[]).includes(row.topic) === true) {
                  topicLabel = t(`suggest.topics.${row.topic}`);
                }
                topicNode = <p className="muted small">{topicLabel}</p>;
              }

              let whyNode: ReactNode = null;
              if (row.why !== undefined && row.why !== "" && row.status !== "saved") {
                whyNode = <p className="extract-definition">{row.why}</p>;
              }

              const hasIpa = row.ipa !== undefined && row.ipa !== "";
              const hasDefinition = row.definition !== undefined && row.definition !== "";
              const hasExample = row.example !== undefined && row.example !== "";
              let contextNode: ReactNode = null;
              if (hasIpa === true || hasDefinition === true || hasExample === true) {
                let ipaNode: ReactNode = null;
                if (hasIpa === true) {
                  ipaNode = <p className="ipa">{row.ipa}</p>;
                }
                let definitionNode: ReactNode = null;
                if (hasDefinition === true) {
                  definitionNode = <p className="extract-definition">{row.definition}</p>;
                }
                let exampleNode: ReactNode = null;
                if (hasExample === true) {
                  exampleNode = <p className="extract-excerpt">{row.example}</p>;
                }
                contextNode = (
                  <div className="extract-context">
                    {ipaNode}
                    {definitionNode}
                    {exampleNode}
                  </div>
                );
              }

              let statusClassName = "muted small";
              if (row.status === "error") {
                statusClassName = "error small";
              }

              let statusText = t("suggest.fresh");
              if (row.alreadyKnown === true) {
                statusText = t("suggest.already");
              } else if (row.status === "saved") {
                statusText = row.message;
              } else if (row.status === "error") {
                statusText = row.message;
              } else if (row.status === "adding") {
                statusText = t("suggest.adding");
              }

              let editLink: ReactNode = null;
              if (row.status === "saved" && row.wordId !== undefined && row.wordId !== 0) {
                editLink = (
                  <>
                    {" "}
                    <Link to={`/words/${row.wordId}`}>{t("vocab.edit")}</Link>
                  </>
                );
              }

              let addButtonSection: ReactNode = null;
              if (row.alreadyKnown === false && row.status !== "saved") {
                let addButtonLabel = t("suggest.add");
                if (row.status === "adding") {
                  addButtonLabel = t("suggest.adding");
                }
                addButtonSection = (
                  <div className="form-actions">
                    <button
                      type="button"
                      disabled={row.status === "adding" || addingAll === true}
                      onClick={() => void addOne(row)}
                    >
                      {addButtonLabel}
                    </button>
                  </div>
                );
              }

              return (
                <article key={row.word} className={cardClassName}>
                  <label className="extract-pick">
                    <input
                      type="checkbox"
                      checked={row.selected}
                      disabled={row.alreadyKnown === true || row.status === "saved"}
                      onChange={() => toggle(row.word)}
                    />
                    <span>
                      <strong>{row.word}</strong>
                      {translationNode}
                    </span>
                  </label>
                  <SpeakButton text={row.word} courseCode={currentCourseCode} />
                  {lexBadge}
                  {topicNode}
                  {whyNode}
                  {contextNode}
                  <p className={statusClassName}>
                    {statusText}
                    {editLink}
                  </p>
                  {addButtonSection}
                </article>
              );
            })}
          </div>
          <p className="muted small" style={{ marginTop: 16 }}>
            {t("suggest.manual")} <Link to="/words/new">{t("word.addTitle")}</Link>
          </p>
        </div>
      );
    }
  }

  return (
    <>
      <LexPicker
        busy={busy}
        level={level}
        rows={rows}
        open={mascotOpen}
        onOpen={setCoachOpen}
        onApply={applyLexPicks}
      />
      <div className="eyebrow">{t("suggest.eyebrow")}</div>
      <h1>{t("suggest.title")}</h1>
      <p className="muted">
        {t("suggest.hint", { language, level, lang: native.nativeName })}
      </p>

      <div className="card">
        <form onSubmit={(event) => void onSuggest(event)}>
          <label>{t("suggest.level")}</label>
          <div className="level-pick">
            {CEFR_LEVELS.map((item) => {
              let levelButtonClass = "course-pick-btn";
              if (level === item) {
                levelButtonClass += " selected";
              }
              return (
                <button
                  key={item}
                  type="button"
                  className={levelButtonClass}
                  onClick={() => setLevel(item)}
                >
                  {item}
                </button>
              );
            })}
          </div>
          <label>{t("suggest.topic")}</label>
          <TopicPick value={topic} onChange={setTopic} allowAny />
          {errorNotice}
          <div className="form-actions">
            <button className="primary" type="submit" disabled={busy}>
              {submitLabel}
            </button>
          </div>
        </form>
      </div>

      {resultsSection}
    </>
  );
}

function LexPicker({
  busy,
  level,
  rows,
  open,
  onOpen,
  onApply,
}: {
  busy: boolean;
  level: CefrLevel;
  rows: Row[] | null;
  open: boolean;
  onOpen: (open: boolean) => void;
  onApply: () => void;
}) {
  const { t } = useT();
  let allRows: Row[] = [];
  if (rows !== null) {
    allRows = rows;
  }
  const picks = allRows.filter((row) => row.recommended === true && row.alreadyKnown === false);
  const saved = allRows.filter((row) => row.status === "saved").length;
  let mood: MascotMood = "idle";
  let line = t("suggest.lexIdle");

  if (busy === true) {
    mood = "think";
    line = t("suggest.lexBusy", { level });
  } else if (rows !== null && rows.length === 0) {
    mood = "think";
    line = t("suggest.lexEmpty");
  } else if (
    rows !== null &&
    saved > 0 &&
    picks.every((row) => row.status === "saved") === true
  ) {
    mood = "cheer";
    line = t("suggest.lexDone", { n: saved });
  } else if (rows !== null) {
    let wordsText = picks.map((row) => row.word).join(", ");
    if (wordsText === "") {
      wordsText = "—";
    }
    mood = "think";
    line = t("suggest.lexPicks", {
      n: picks.length,
      words: wordsText,
    });
  }

  let applyActions: ReactNode = null;
  if (rows !== null && picks.some((row) => row.status !== "saved") === true) {
    applyActions = (
      <div className="mascot-actions">
        <button type="button" onClick={onApply}>
          {t("suggest.lexApply")}
        </button>
      </div>
    );
  }

  return (
    <LexBubble mood={mood} line={line} open={open} onOpen={onOpen} className="mascot-practice">
      {applyActions}
    </LexBubble>
  );
}
