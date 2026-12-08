import { type ReactNode, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import { CourseFlag } from "../flag";
import { useT } from "../i18n";
import { useProfile } from "../profile";
import { SpeakButton } from "../speak";
import type { ShareDeck } from "../types";

export default function Share() {
  const params = useParams();
  let token = "";
  if (params.token !== undefined) {
    token = params.token;
  }

  const { t } = useT();
  const { user, ready } = useAuth();
  const { current, startCourse, refresh } = useProfile();
  const [deck, setDeck] = useState<ShareDeck | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  let currentId: number | null = null;
  let currentCourseCode: string | null = null;
  if (current !== null) {
    currentId = current.id;
    currentCourseCode = current.courseCode;
  }

  useEffect(() => {
    if (token === "") {
      return;
    }
    api
      .getShare(token)
      .then((next) => {
        setDeck(next);
        setSelected(next.words.filter((word) => word.alreadyKnown === false).map((word) => word.word));
        setError("");
      })
      .catch((err: Error) => setError(err.message));
  }, [token, currentId, currentCourseCode]);

  const fresh = useMemo(() => {
    if (deck === null) {
      return [];
    }
    return deck.words.filter(
      (word) => selected.includes(word.word) === true && word.alreadyKnown === false,
    );
  }, [deck, selected]);

  function toggle(word: string) {
    setSelected((currentSelected) => {
      if (currentSelected.includes(word) === true) {
        return currentSelected.filter((item) => item !== word);
      }
      return [...currentSelected, word];
    });
  }

  async function copySelected() {
    if (deck === null || fresh.length === 0 || busy === true) {
      return;
    }
    setBusy(true);
    setNotice("");
    setError("");
    try {
      if (current !== null && current.courseCode !== deck.courseCode) {
        await startCourse(deck.courseCode);
      }
      const result = await api.copyShare(deck.token, fresh.map((word) => word.word));
      await refresh();
      const nextDeck = await api.getShare(deck.token);
      setDeck(nextDeck);
      setSelected(nextDeck.words.filter((word) => word.alreadyKnown === false).map((word) => word.word));
      setNotice(t("share.imported", { added: result.added, skipped: result.skipped }));
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(t("share.error"));
      }
    } finally {
      setBusy(false);
    }
  }

  let next = "/";
  if (token !== "") {
    next = `/share/${token}`;
  }

  let pageContent: ReactNode = null;
  if (error !== "" && deck === null) {
    pageContent = <div className="card empty">{error}</div>;
  } else if (deck === null || ready === false) {
    pageContent = <p className="muted">{t("common.loading")}</p>;
  } else {
    let mineNode: ReactNode = null;
    if (deck.mine === true) {
      mineNode = <p className="muted">{t("share.mine")}</p>;
    }

    let errorNode: ReactNode = null;
    if (error !== "") {
      errorNode = <p className="error">{error}</p>;
    }

    let noticeNode: ReactNode = null;
    if (notice !== "") {
      noticeNode = <p className="muted">{notice}</p>;
    }

    let actionsNode: ReactNode = null;
    if (user === null) {
      actionsNode = (
        <div className="form-actions">
          <Link className="button primary" to={`/login?next=${encodeURIComponent(next)}`}>
            {t("share.login")}
          </Link>
          <Link className="button" to={`/register?next=${encodeURIComponent(next)}`}>
            {t("auth.createAccount")}
          </Link>
        </div>
      );
    } else {
      let addDisabled = false;
      if (fresh.length === 0 || busy === true) {
        addDisabled = true;
      }

      let addLabel = t("share.add", { n: fresh.length });
      if (busy === true) {
        addLabel = t("share.adding");
      }

      actionsNode = (
        <div className="form-actions">
          <button className="primary" type="button" disabled={addDisabled} onClick={() => void copySelected()}>
            {addLabel}
          </button>
          <Link className="button" to="/vocabulary">
            {t("nav.vocab")}
          </Link>
        </div>
      );
    }

    let wordsContent: ReactNode = null;
    if (deck.words.length === 0) {
      wordsContent = <p className="muted">{t("share.empty")}</p>;
    } else {
      wordsContent = (
        <div className="extract-list" style={{ marginTop: 18 }}>
          {deck.words.map((word) => {
            let cardClassName = "card extract-card";
            if (word.alreadyKnown === true) {
              cardClassName = "card extract-card is-known";
            }

            let checkboxDisabled = false;
            if (user === null || word.alreadyKnown === true) {
              checkboxDisabled = true;
            }

            let translationNode: ReactNode = null;
            if (word.translation !== "") {
              translationNode = <span className="muted"> · {word.translation}</span>;
            }

            let definitionNode: ReactNode = null;
            if (word.definition !== "") {
              definitionNode = <p className="muted small">{word.definition}</p>;
            }

            let metaText: string = word.level;
            if (word.alreadyKnown === true) {
              metaText = t("share.already");
            } else if (word.topic !== "") {
              metaText = `${word.level} · ${word.topic}`;
            }

            return (
              <article
                key={word.word}
                className={cardClassName}
              >
                <label className="extract-pick">
                  <input
                    type="checkbox"
                    checked={selected.includes(word.word)}
                    disabled={checkboxDisabled}
                    onChange={() => toggle(word.word)}
                  />
                  <span>
                    <strong>{word.word}</strong>
                    {translationNode}
                  </span>
                </label>
                <SpeakButton text={word.word} courseCode={deck.courseCode} />
                {definitionNode}
                <p className="muted small">{metaText}</p>
              </article>
            );
          })}
        </div>
      );
    }

    pageContent = (
      <div className="card">
        <div className="eyebrow">{t("share.eyebrow")}</div>
        <h1>{t("share.title", { name: deck.ownerName })}</h1>
        <p className="muted">
          <CourseFlag code={deck.courseCode} size={22} /> {deck.courseName} · {deck.ownerLevel} ·{" "}
          {t("share.count", { n: deck.wordCount })}
        </p>
        {mineNode}
        {errorNode}
        {noticeNode}
        {actionsNode}
        {wordsContent}
      </div>
    );
  }

  return (
    <div className="share-page">
      <Link to="/" className="brand">
        Vocabulary <span>Coach</span>
      </Link>
      {pageContent}
    </div>
  );
}
