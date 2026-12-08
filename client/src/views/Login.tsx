import { type FormEvent, type ReactNode, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth";
import { useT } from "../i18n";
import { PasswordField } from "../PasswordField";
import { safeNext } from "../safeNext";

export default function Login() {
  const { user, ready, login } = useAuth();
  const { t } = useT();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await login(email.trim(), password);
      navigate(redirectTarget);
    } catch (err) {
      let message = "";
      if (err instanceof Error) {
        message = err.message;
      }
      if (message === "use_google") {
        setError(t("auth.useGoogle"));
      } else if (
        message === "NETWORK" ||
        message === "Request failed" ||
        message.startsWith("Request failed (") === true
      ) {
        setError(t("auth.serverDown"));
      } else if (message !== "") {
        setError(message);
      } else {
        setError(t("auth.signIn"));
      }
    } finally {
      setBusy(false);
    }
  }

  let errorNode: ReactNode = null;
  if (error !== "") {
    errorNode = <p className="error">{error}</p>;
  }

  let submitLabel = t("auth.signInBtn");
  if (busy === true) {
    submitLabel = t("auth.signingIn");
  }

  let registerLink = "/register";
  if (next !== "") {
    registerLink = `/register?next=${encodeURIComponent(next)}`;
  }

  return (
    <div className="auth-page">
      <Link to="/" className="brand">
        Vocabulary <span>Coach</span>
      </Link>
      <div className="card auth-card">
        <div className="eyebrow">{t("auth.welcome")}</div>
        <h1>{t("auth.signIn")}</h1>
        <p className="muted">{t("auth.signInHint")}</p>
        <form onSubmit={onSubmit}>
          <label>{t("auth.email")}</label>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@email.com"
            autoComplete="email"
            required
          />
          <label>{t("auth.password")}</label>
          <PasswordField
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Your password"
            autoComplete="current-password"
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
          {t("auth.newHere")}{" "}
          <Link to={registerLink}>
            {t("auth.createAccount")}
          </Link>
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
