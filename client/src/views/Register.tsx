import { type FormEvent, type ReactNode, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth";
import { useT } from "../i18n";
import { type NativeLang } from "../languages";
import { NativeLangPick } from "../NativeLangPick";
import { PasswordField } from "../PasswordField";
import { safeNext } from "../safeNext";

export default function Register() {
  const { user, ready, register } = useAuth();
  const { t, lang, setUiLang } = useT();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [nativeLang, setNativeLang] = useState(lang);
  const [error, setError] = useState(googleError(params.get("error"), t));
  const [busy, setBusy] = useState(false);

  let redirectTarget = "/";
  if (next !== "") {
    redirectTarget = next;
  }

  if (ready === false) {
    return <p className="muted auth-loading">{t("auth.loading")}</p>;
  }
  if (user !== null) {
    return <Navigate to={redirectTarget} replace />;
  }

  function pickNative(code: NativeLang) {
    setNativeLang(code);
    setUiLang(code);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (password !== confirm) {
      setError(t("auth.passwordsMismatch"));
      return;
    }
    setBusy(true);
    try {
      await register(name.trim(), email.trim(), password, nativeLang);
      navigate(redirectTarget);
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(t("auth.registerTitle"));
      }
    } finally {
      setBusy(false);
    }
  }

  let errorNode: ReactNode = null;
  if (error !== "") {
    errorNode = <p className="error">{error}</p>;
  }

  let submitLabel = t("auth.createBtn");
  if (busy === true) {
    submitLabel = t("auth.creating");
  }

  let loginLink = "/login";
  if (next !== "") {
    loginLink = `/login?next=${encodeURIComponent(next)}`;
  }

  return (
    <div className="auth-page">
      <Link to="/" className="brand">
        Vocabulary <span>Coach</span>
      </Link>
      <div className="card auth-card">
        <div className="eyebrow">{t("auth.getStarted")}</div>
        <h1>{t("auth.registerTitle")}</h1>
        <p className="muted">{t("auth.registerHint")}</p>
        <form onSubmit={onSubmit}>
          <label>{t("auth.name")}</label>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Anton"
            autoComplete="name"
            required
          />
          <label>{t("auth.email")}</label>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@email.com"
            autoComplete="email"
            required
          />
          <label>{t("auth.native")}</label>
          <NativeLangPick value={nativeLang} onChange={pickNative} />
          <p className="muted small">{t("auth.nativeHint")}</p>
          <label>{t("auth.password")}</label>
          <PasswordField
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder={t("auth.passwordMin")}
            autoComplete="new-password"
            minLength={8}
            required
          />
          <label>{t("auth.confirm")}</label>
          <PasswordField
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            placeholder={t("auth.confirmPlaceholder")}
            autoComplete="new-password"
            minLength={8}
            required
          />
          {errorNode}
          <div className="form-actions">
            <button className="primary" type="submit" disabled={busy}>
              {submitLabel}
            </button>
          </div>
        </form>
        <p className="muted small auth-switch">
          {t("auth.haveAccount")}{" "}
          <Link to={loginLink}>{t("auth.signIn")}</Link>
        </p>
      </div>
    </div>
  );
}

function googleError(code: string | null, t: (key: string) => string) {
  if (code === "google") {
    return t("auth.googleError");
  }
  if (code === "google_off") {
    return t("auth.googleOff");
  }
  return "";
}
