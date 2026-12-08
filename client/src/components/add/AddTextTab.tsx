import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../../api";
import { useT } from "../../i18n";
import { markPicks, rankFreshPicks } from "../../picks";
import { useProfile } from "../../profile";
import type { CefrLevel, ExtractedWord, WordContextInput } from "../../types";

const SAMPLES: Record<string, string> = {
  en: "Despite the setback, the team remained resilient and pragmatic. The workload felt overwhelming at first, but careful delegation made the deadline feasible.",
  pl: "Mimo niepowodzenia zespół pozostał odpowiedzialny i niezależny. Obciążenie wydawało się przytłaczające, ale skuteczne delegowanie sprawiło, że termin stał się możliwy.",
};

type Row = ExtractedWord & { selected: boolean };

export default function AddTextTab() {
  const { t } = useT();
  const { current, refresh } = useProfile();
  const navigate = useNavigate();

  let initialCourseCode = "en";
  if (current !== null) {
    initialCourseCode = current.courseCode;
  }
  let initialText = SAMPLES.en;
  if (SAMPLES[initialCourseCode] !== undefined) {
    initialText = SAMPLES[initialCourseCode];
  }

  const [text, setText] = useState(initialText);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");

  async function extract() {
    setError("");
    setBusy(true);
    try {
      const result = await api.extractWords(text);
      const picked = rankFreshPicks(result.words);
      setRows(
        markPicks(result.words, picked).map((item) => ({
          ...item,
          selected: item.recommended === true && item.alreadyKnown === false,
        })),
      );
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(t("add.extractError"));
      }
    } finally {
      setBusy(false);
    }
  }

  async function addSelected() {
    let chosen: Row[] = [];
    if (rows !== null) {
      chosen = rows.filter((r) => r.selected === true && r.alreadyKnown === false);
    }
    if (chosen.length === 0) {
      return;
    }
    setAdding(true);
    setError("");
    try {
      for (const row of chosen) {
        let translation = row.translation;
        let definition = "";
        let example = "";
        let level: CefrLevel = "B2";
        let requestLevel: CefrLevel | undefined = undefined;
        if (current !== null) {
          level = current.level;
          requestLevel = current.level;
        }
        let topic = "";
        let ipa = "";
        try {
          const context = await api.enrichWord({ word: row.word, level: requestLevel });
          if (context.translation !== "") {
            translation = context.translation;
          }
          definition = context.definition;
          example = context.example;
          if (context.level !== undefined && context.level.length > 0) {
            level = context.level;
          }
          topic = context.topic;
          if (context.ipa !== "") {
            ipa = context.ipa;
          }
        } catch {}
        let notes = "";
        if (row.excerpt !== "") {
          notes = `From text: ${row.excerpt}`;
        }
        let contexts: WordContextInput[] | undefined = undefined;
        if (example !== "") {
          contexts = [{ sentence: example, targetForm: row.word, translation, source: "text" }];
        }
        await api.createWord({
          word: row.word,
          translation,
          definition,
          example,
          level,
          topic,
          source: "From text",
          notes,
          ipa,
          contexts,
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
      setAdding(false);
    }
  }

  let selectedCount = 0;
  if (rows !== null) {
    selectedCount = rows.filter((r) => r.selected === true && r.alreadyKnown === false).length;
  }

  let extractButtonLabel = t("add.extract");
  if (busy === true) {
    extractButtonLabel = t("add.extracting");
  }

  let errorNode: ReactNode = null;
  if (error !== "") {
    errorNode = <p className="error">{error}</p>;
  }

  let skeletonNode: ReactNode = null;
  if (busy === true) {
    skeletonNode = (
      <section className="card add-skeleton">
        <div className="skeleton" />
        <div className="skeleton" style={{ width: "80%" }} />
      </section>
    );
  }

  let resultsNode: ReactNode = null;
  if (rows !== null && busy === false) {
    let addButtonLabel = t("add.addSelected", { n: selectedCount });
    if (adding === true) {
      addButtonLabel = t("add.saving");
    }
    resultsNode = (
      <section className="card">
        <h3>{t("add.extractTitle", { n: selectedCount })}</h3>
        <div className="stack">
          {rows.map((row) => {
            let translationNode: ReactNode = null;
            if (row.translation !== "") {
              translationNode = <span className="muted"> — {row.translation}</span>;
            }
            let excerptNode: ReactNode = null;
            if (row.excerpt !== "") {
              excerptNode = <p className="small">{row.excerpt}</p>;
            }
            let statusTag: ReactNode;
            if (row.alreadyKnown === true) {
              statusTag = <span className="tag">{t("add.alreadyKnown")}</span>;
            } else {
              statusTag = <span className="tag brand">{t("add.fromYourText")}</span>;
            }
            return (
              <label key={row.word} className="ctx-pick">
                <input
                  type="checkbox"
                  disabled={row.alreadyKnown}
                  checked={row.selected}
                  onChange={() =>
                    setRows((list) => {
                      if (list === null) {
                        return null;
                      }
                      return list.map((r) => {
                        if (r.word === row.word) {
                          return { ...r, selected: r.selected === false };
                        }
                        return r;
                      });
                    })
                  }
                />
                <div>
                  <p>
                    <b>{row.word}</b>
                    {translationNode}
                  </p>
                  {excerptNode}
                  {statusTag}
                </div>
              </label>
            );
          })}
        </div>
        <button
          type="button"
          className="button primary wide"
          style={{ marginTop: 14 }}
          disabled={adding === true || selectedCount === 0}
          onClick={() => void addSelected()}
        >
          {addButtonLabel}
        </button>
      </section>
    );
  }

  return (
    <div className="add-tab-stack">
      <section className="card">
        <label className="f" htmlFor="add-src-text">{t("add.textLabel")}</label>
        <textarea
          id="add-src-text"
          className="field"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <p className="hint">{t("add.textHint")}</p>
        <button
          type="button"
          className="button primary"
          disabled={busy === true || text.trim() === ""}
          onClick={() => void extract()}
        >
          ✨ {extractButtonLabel}
        </button>
      </section>

      {errorNode}

      {skeletonNode}

      {resultsNode}

      <p className="muted small">
        <button type="button" className="linkish" onClick={() => navigate("/from-text")}>
          {t("add.fullTextTool")}
        </button>
      </p>
    </div>
  );
}
