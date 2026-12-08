import { FormEvent, type ReactNode, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { courseLanguage } from "../courses";
import { useT } from "../i18n";
import { nativeLangMeta } from "../languages";
import { LexBubble, useLexOpen } from "../lex";
import { type MascotMood } from "../mascot";
import { markPicks, rankFreshPicks } from "../picks";
import { useProfile } from "../profile";
import { SpeakButton } from "../speak";
import type { CefrLevel, ExtractedWord, ExtractResult, WordContextInput } from "../types";

const SAMPLES: Record<string, string> = {
  en: "Despite the setback, the team remained resilient and pragmatic. The workload felt overwhelming at first, but careful delegation made the deadline feasible. Still, a few people were reluctant to speak up when the plan looked ambiguous.",
  pl: "Mimo niepowodzenia zespół pozostał odpowiedzialny i niezależny. Obciążenie wydawało się przytłaczające, ale skuteczne delegowanie sprawiło, że termin stał się możliwy. Część osób była niechętna, by mówić wprost, gdy plan wyglądał na zbyt wymagający.",
};

type RowStatus = "idle" | "adding" | "saved" | "error";

type Row = ExtractedWord & {
  selected: boolean;
  recommended?: boolean;
  status: RowStatus;
  message: string;
  definition?: string;
  example?: string;
  ipa?: string;
  wordId?: number;
};

export default function FromText() {
  const { t } = useT();
  const { current, refresh } = useProfile();
  let currentNativeLang: string | undefined = undefined;
  let currentCourseCode: string | undefined = undefined;
  if (current !== null) {
    currentNativeLang = current.nativeLang;
    currentCourseCode = current.courseCode;
  }
  const native = nativeLangMeta(currentNativeLang);
  const language = courseLanguage(currentCourseCode);
  const [text, setText] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [source, setSource] = useState<ExtractResult["source"] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [addingAll, setAddingAll] = useState(false);
  const [mascotOpen, setCoachOpen] = useLexOpen();

  const selected = useMemo(() => {
    if (rows === null) {
      return [];
    }
    return rows.filter(
      (row) => row.selected === true && row.alreadyKnown === false && row.status !== "saved",
    );
  }, [rows]);

  async function onExtract(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const result = await api.extractWords(text);
      const picked = rankFreshPicks(result.words);
      setSource(result.source);
      setRows(
        markPicks(result.words, picked).map((item) => ({
          ...item,
          selected: item.recommended === true && item.alreadyKnown === false,
          status: "idle" as RowStatus,
          message: "",
        })),
      );
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Could not extract words");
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
      let example = "";
      let level: CefrLevel = "B2";
      let enrichLevel: CefrLevel | undefined = undefined;
      if (current !== null) {
        level = current.level;
        enrichLevel = current.level;
      }
      let topic = "";
      let notes = "";
      let ipa = "";
      try {
        const context = await api.enrichWord({ word: target.word, level: enrichLevel });
        if (context.translation !== "") {
          translation = context.translation;
        }
        definition = context.definition;
        example = context.example;
        if (context.level !== undefined && String(context.level) !== "") {
          level = context.level;
        }
        topic = context.topic;
        notes = context.notes;
        if (context.ipa !== undefined && context.ipa !== "") {
          ipa = context.ipa;
        }
      } catch {}
      let contexts: WordContextInput[] | undefined = undefined;
      if (example !== "") {
        contexts = [{ sentence: example, targetForm: target.word, translation, source: "text" }];
      }
      let finalNotes = notes;
      if (finalNotes === "" && target.excerpt !== "") {
        finalNotes = `From text: ${target.excerpt}`;
      }
      const created = await api.createWord({
        word: target.word,
        translation,
        definition,
        example,
        contexts,
        level,
        topic,
        source: "From text",
        notes: finalNotes,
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
      let failureMessage = "Could not add word";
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

  let sampleKey = "en";
  if (currentCourseCode === "pl") {
    sampleKey = "pl";
  }
  const sampleText = SAMPLES[sampleKey];

  let errorNotice: ReactNode = null;
  if (error !== "") {
    errorNotice = <p className="error">{error}</p>;
  }

  let submitLabel = t("from.find");
  if (busy === true) {
    submitLabel = t("common.loading");
  }

  let resultsSection: ReactNode = null;
  if (rows !== null) {
    if (rows.length === 0) {
      resultsSection = (
        <div style={{ marginTop: 18 }}>
          <div className="card empty">
            <h2>No useful words found.</h2>
            <p className="muted">Try a longer paragraph, or one with more advanced vocabulary.</p>
          </div>
        </div>
      );
    } else {
      let sourceText = "Picked the more unusual words from the text.";
      if (source === "ai") {
        sourceText = "Suggested from the text.";
      }
      let addSelectedLabel = t("from.addSelected", { n: selected.length });
      if (addingAll === true) {
        addSelectedLabel = t("word.adding");
      }

      resultsSection = (
        <div style={{ marginTop: 18 }}>
          <div className="toolbar">
            <p className="muted" style={{ margin: 0 }}>
              {sourceText} {selected.length} selected.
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
                lexBadge = <p className="lex-pick">{t("from.lexBadge")}</p>;
              }

              let excerptNode: ReactNode = null;
              if (row.excerpt !== "") {
                excerptNode = <p className="extract-excerpt">{row.excerpt}</p>;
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
                let addButtonLabel = "Add with context";
                if (row.status === "adding") {
                  addButtonLabel = "Adding…";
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
                  {excerptNode}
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
            Want to tweak a card first? <Link to="/words/new">Add a word manually</Link>
          </p>
        </div>
      );
    }
  }

  return (
    <>
      <LexExtract
        busy={busy}
        rows={rows}
        open={mascotOpen}
        onOpen={setCoachOpen}
        onApply={applyLexPicks}
      />
      <div className="eyebrow">{t("from.eyebrow")}</div>
      <h1>{t("from.title")}</h1>
      <p className="muted">
        Paste an article, chat or subtitle in {language}. We’ll suggest words that are not yet in this
        deck, with {native.nativeName} translations.
      </p>

      <div className="card">
        <form onSubmit={onExtract}>
          <label>Text *</label>
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={8}
            placeholder={sampleText}
            required
          />
          <p className="muted small">A few sentences is enough. Names and basic words are skipped.</p>
          {errorNotice}
          <div className="form-actions">
            <button className="primary" type="submit" disabled={busy === true || text.trim().length < 40}>
              {submitLabel}
            </button>
            <button type="button" onClick={() => setText(sampleText)}>
              {t("from.sample")}
            </button>
          </div>
        </form>
      </div>

      {resultsSection}
    </>
  );
}

function LexExtract({
  busy,
  rows,
  open,
  onOpen,
  onApply,
}: {
  busy: boolean;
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
  let line = t("from.lexIdle");

  if (busy === true) {
    mood = "think";
    line = t("from.lexBusy");
  } else if (rows !== null && rows.length === 0) {
    mood = "think";
    line = t("from.lexEmpty");
  } else if (
    rows !== null &&
    saved > 0 &&
    picks.every((row) => row.status === "saved") === true
  ) {
    mood = "cheer";
    line = t("from.lexDone", { n: saved });
  } else if (rows !== null) {
    let wordsText = picks.map((row) => row.word).join(", ");
    if (wordsText === "") {
      wordsText = "—";
    }
    mood = "think";
    line = t("from.lexPicks", {
      n: picks.length,
      words: wordsText,
    });
  }

  let applyActions: ReactNode = null;
  if (rows !== null && picks.some((row) => row.status !== "saved") === true) {
    applyActions = (
      <div className="mascot-actions">
        <button type="button" onClick={onApply}>
          {t("from.lexApply")}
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
