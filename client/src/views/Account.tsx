import { type FormEvent, type ReactNode, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { useT } from "../i18n";
import { PasswordField } from "../PasswordField";
import { openWalkthrough } from "../walkthrough";

export default function Account() {
  const { t } = useT();
  const { user, updateAccount, deleteAccount, logout } = useAuth();
  const navigate = useNavigate();

  let initialName = "";
  let initialEmail = "";
  if (user !== null) {
    initialName = user.name;
    initialEmail = user.email;
  }

  const [name, setName] = useState(initialName);
  const [email, setEmail] = useState(initialEmail);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [confirmEmail, setConfirmEmail] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (user === null) {
    return null;
  }
  const passwordLogin = user.hasPassword !== false;

  async function onSave(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSaved("");
    if (newPassword !== "" && newPassword !== confirm) {
      setError(t("auth.passwordsMismatch"));
      return;
    }
    setBusy(true);
    try {
      let payloadEmail: string | undefined = undefined;
      if (passwordLogin === true) {
        payloadEmail = email.trim();
      }
      let payloadCurrentPassword: string | undefined = undefined;
      if (currentPassword !== "") {
        payloadCurrentPassword = currentPassword;
      }
      let payloadNewPassword: string | undefined = undefined;
      if (newPassword !== "") {
        payloadNewPassword = newPassword;
      }
      await updateAccount({
        name: name.trim(),
        email: payloadEmail,
        currentPassword: payloadCurrentPassword,
        newPassword: payloadNewPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirm("");
      setSaved(t("account.saved"));
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(t("account.saveError"));
      }
    } finally {
      setBusy(false);
    }
  }

  async function onDelete() {
    if (window.confirm(t("account.confirmDelete")) === false) {
      return;
    }
    setError("");
    setDeleting(true);
    try {
      let deleteCurrentPassword: string | undefined = undefined;
      let deleteConfirmEmail: string | undefined = undefined;
      if (passwordLogin === true) {
        deleteCurrentPassword = currentPassword;
      } else {
        deleteConfirmEmail = confirmEmail.trim();
      }
      await deleteAccount({
        currentPassword: deleteCurrentPassword,
        confirmEmail: deleteConfirmEmail,
      });
      navigate("/login", { replace: true });
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(t("account.deleteError"));
      }
    } finally {
      setDeleting(false);
    }
  }

  let adminRoleBadge: ReactNode = null;
  if (user.isAdmin === true) {
    adminRoleBadge = <span className="badge admin-badge">{t("account.roleAdmin")}</span>;
  }

  let teacherRoleBadge: ReactNode = null;
  if (user.isTeacher === true) {
    teacherRoleBadge = <span className="badge teacher-badge">{t("account.roleTeacher")}</span>;
  }

  let userRoleBadge: ReactNode = null;
  if (user.isAdmin === false && user.isTeacher === false) {
    userRoleBadge = <span className="badge">{t("account.roleUser")}</span>;
  }

  let adminMobileLink: ReactNode = null;
  if (user.isAdmin === true) {
    adminMobileLink = (
      <Link className="button" to="/admin">{t("nav.admin")}</Link>
    );
  }

  let teacherMobileLink: ReactNode = null;
  if (user.isTeacher === true) {
    teacherMobileLink = (
      <Link className="button" to="/teacher">{t("nav.teacher")}</Link>
    );
  }

  let emailLockedNote: ReactNode = null;
  if (passwordLogin === false) {
    emailLockedNote = <p className="muted small">{t("account.emailLocked")}</p>;
  }

  let passwordSection: ReactNode = null;
  if (passwordLogin === true) {
    passwordSection = (
      <>
        <label>{t("account.current")}</label>
        <PasswordField
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          autoComplete="current-password"
          placeholder={t("account.currentHint")}
        />
        <label>{t("account.new")}</label>
        <PasswordField
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          autoComplete="new-password"
          placeholder={t("account.passwordHint")}
        />
        <label>{t("account.confirm")}</label>
        <PasswordField
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          autoComplete="new-password"
        />
      </>
    );
  } else {
    passwordSection = <p className="muted">{t("account.googleHint")}</p>;
  }

  let errorNode: ReactNode = null;
  if (error !== "") {
    errorNode = <p className="error">{error}</p>;
  }

  let savedNode: ReactNode = null;
  if (saved !== "") {
    savedNode = <p className="feedback ok">{saved}</p>;
  }

  let actionsDisabled = false;
  if (busy === true || deleting === true) {
    actionsDisabled = true;
  }

  let saveButtonLabel = t("account.save");
  if (busy === true) {
    saveButtonLabel = t("account.saving");
  }

  let deleteSection: ReactNode = null;
  if (passwordLogin === true) {
    deleteSection = <p className="muted small">{t("account.deleteNeedPassword")}</p>;
  } else {
    deleteSection = (
      <>
        <label>{t("account.confirmEmail")}</label>
        <input
          type="email"
          value={confirmEmail}
          onChange={(event) => setConfirmEmail(event.target.value)}
          autoComplete="off"
        />
      </>
    );
  }

  let deleteButtonLabel = t("account.delete");
  if (deleting === true) {
    deleteButtonLabel = t("account.deleting");
  }

  return (
    <>
      <div className="eyebrow">{t("account.eyebrow")}</div>
      <h1>{t("account.title")}</h1>
      <p className="muted">
        {t("account.role")}:{" "}
        {adminRoleBadge}
        {teacherRoleBadge}
        {userRoleBadge}
      </p>
      <p className="muted">{t("account.hint")}</p>
      <p className="muted small">
        {t("account.profilesLink")} <Link to="/profiles">{t("nav.profiles")}</Link>
      </p>

      <div className="account-mobile-links">
        <Link className="button" to="/profiles">{t("nav.profiles")}</Link>
        {adminMobileLink}
        {teacherMobileLink}
        <button type="button" onClick={() => void logout()}>
          {t("nav.logout")}
        </button>
      </div>

      <div className="card">
        <form onSubmit={(event) => void onSave(event)}>
          <label>{t("account.name")}</label>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="name"
            required
          />
          <label>{t("account.email")}</label>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            disabled={passwordLogin === false}
            required
          />
          {emailLockedNote}
          {passwordSection}
          {errorNode}
          {savedNode}
          <div className="form-actions">
            <button className="primary" type="submit" disabled={actionsDisabled}>
              {saveButtonLabel}
            </button>
          </div>
        </form>
      </div>

      <div className="card" style={{ marginTop: 18 }}>
        <h2>{t("walkthrough.replayTitle")}</h2>
        <p className="muted">{t("walkthrough.replayHint")}</p>
        <div className="form-actions">
          <button
            type="button"
            className="button"
            onClick={() => openWalkthrough()}
          >
            {t("walkthrough.replay")}
          </button>
        </div>
      </div>

      <div className="card" style={{ marginTop: 18 }}>
        <h2>{t("account.danger")}</h2>
        <p className="muted">{t("account.dangerHint")}</p>
        {deleteSection}
        <div className="form-actions">
          <button type="button" disabled={actionsDisabled} onClick={() => void onDelete()}>
            {deleteButtonLabel}
          </button>
        </div>
      </div>
    </>
  );
}
