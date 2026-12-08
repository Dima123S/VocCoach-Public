import { useState, type ReactNode } from "react";
import { api } from "./api";
import { useT } from "./i18n";

export function ShareBox() {
  const { t } = useT();
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function ensure(rotate = false) {
    setBusy(true);
    setError("");
    setCopied(false);
    try {
      const { token } = await api.createShare(rotate);
      const next = `${window.location.origin}/share/${token}`;
      setUrl(next);
      return next;
    } catch (err) {
      let message: string;
      if (err instanceof Error) {
        message = err.message;
      } else {
        message = t("share.error");
      }
      setError(message);
      return "";
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    let next = url;
    if (next === "") {
      next = await ensure();
    }
    if (next === "") {
      return;
    }
    try {
      await navigator.clipboard.writeText(next);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  let urlInput: ReactNode = null;
  let rotateButton: ReactNode = null;
  if (url !== "") {
    urlInput = <input readOnly value={url} onFocus={(event) => event.target.select()} />;
    rotateButton = (
      <button type="button" disabled={busy} onClick={() => void ensure(true)}>
        {t("share.rotate")}
      </button>
    );
  }

  let errorNotice: ReactNode = null;
  if (error !== "") {
    errorNotice = <p className="error">{error}</p>;
  }

  let copyLabel: string;
  if (busy === true) {
    copyLabel = t("share.creating");
  } else if (copied === true) {
    copyLabel = t("share.copied");
  } else {
    copyLabel = t("share.copy");
  }

  return (
    <div className="share-box">
      <p className="muted">{t("share.hint")}</p>
      {urlInput}
      {errorNotice}
      <div className="form-actions">
        <button className="primary" type="button" disabled={busy} onClick={() => void copy()}>
          {copyLabel}
        </button>
        {rotateButton}
      </div>
    </div>
  );
}
