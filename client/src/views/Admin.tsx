import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import { useT } from "../i18n";
import type { AdminAnalytics, AdminOverview, AdminUser } from "../types";
import AdminTeachers from "./AdminTeachers";

type AdminTab = "analytics" | "team" | "teachers";

const LOCALE: Record<string, string> = {
  en: "en-GB",
  ru: "ru-RU",
  uk: "uk-UA",
  pl: "pl-PL",
};

function formatAccountCreated(iso: string, lang: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime()) === true) {
    return "";
  }
  const mappedLocale: string | undefined = LOCALE[lang];
  let locale = "en-GB";
  if (mappedLocale !== undefined && mappedLocale !== "") {
    locale = mappedLocale;
  }
  return date.toLocaleString(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function mapAdminError(message: string, t: (key: string) => string) {
  if (message.includes("own admin") === true) {
    return t("admin.err.selfDemote");
  }
  if (message.includes("At least one admin") === true) {
    return t("admin.err.lastAdmin");
  }
  if (message.includes("User not found") === true) {
    return t("admin.err.notFound");
  }
  if (message.includes("bootstrap admin") === true) {
    return t("admin.err.bootstrap");
  }
  if (message.includes("valid email") === true) {
    return t("admin.err.badEmail");
  }
  return message;
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) {
    return err.message;
  }
  return String(err);
}

export default function Admin() {
  const { t, lang } = useT();
  const { user } = useAuth();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [accounts, setAccounts] = useState<AdminUser[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [roleError, setRoleError] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [addEmail, setAddEmail] = useState("");
  const [addBusy, setAddBusy] = useState(false);
  const [addOk, setAddOk] = useState("");
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [analyticsDays, setAnalyticsDays] = useState(7);
  const [analyticsCampaign, setAnalyticsCampaign] = useState("");
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  let tab: AdminTab = "team";
  if (tabParam === "analytics") {
    tab = "analytics";
  } else if (tabParam === "teachers") {
    tab = "teachers";
  }

  function selectTab(next: AdminTab) {
    const params = new URLSearchParams(searchParams);
    if (next === "team") {
      params.delete("tab");
    } else {
      params.set("tab", next);
    }
    setSearchParams(params, { replace: true });
  }

  const loadOverview = useCallback(() => {
    return api.getAdminOverview().then(setData);
  }, []);

  const loadUsers = useCallback((q: string) => {
    return api.searchAdminUsers(q).then((res) => setAccounts(res.users));
  }, []);

  const loadAnalytics = useCallback(() => {
    return api.getAdminAnalytics(analyticsDays, analyticsCampaign).then(setAnalytics);
  }, [analyticsDays, analyticsCampaign]);

  useEffect(() => {
    loadOverview().catch((err: Error) => setError(err.message));
    loadUsers("").catch((err: Error) => setError(err.message));
  }, [loadOverview, loadUsers]);

  useEffect(() => {
    loadAnalytics().catch(() => setAnalytics(null));
  }, [loadAnalytics]);

  async function onSearch(event: React.FormEvent) {
    event.preventDefault();
    setRoleError("");
    try {
      await loadUsers(search);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function onAddAdmin(event: React.FormEvent) {
    event.preventDefault();
    setRoleError("");
    setAddOk("");
    setAddBusy(true);
    try {
      const email = addEmail.trim();
      await api.grantAdminByEmail(email);
      setAddOk(t("admin.addAdminDone", { email }));
      setAddEmail("");
      await loadOverview();
      await loadUsers(email);
    } catch (err) {
      const message = errorMessage(err);
      setRoleError(mapAdminError(message, t));
    } finally {
      setAddBusy(false);
    }
  }

  async function revokePending(email: string) {
    setRoleError("");
    setAddOk("");
    try {
      await api.revokeAdminGrant(email);
      await loadOverview();
      await loadUsers(search);
    } catch (err) {
      const message = errorMessage(err);
      setRoleError(mapAdminError(message, t));
    }
  }

  async function patchRoles(account: AdminUser, patch: { admin?: boolean; teacher?: boolean }) {
    setRoleError("");
    setBusyId(account.id);
    try {
      const { user: updated } = await api.setAdminUserRoles(account.id, patch);
      setAccounts((list) =>
        list.map((row) => {
          if (row.id === updated.id) {
            return updated;
          }
          return row;
        }),
      );
      await loadOverview();
    } catch (err) {
      const message = errorMessage(err);
      setRoleError(mapAdminError(message, t));
    } finally {
      setBusyId(null);
    }
  }

  if (user === null || user.isAdmin === false) {
    return <Navigate to="/" replace />;
  }

  if (error !== "" && data === null) {
    return <div className="card empty">{error}</div>;
  }

  if (data === null) {
    return <p className="muted">{t("common.loading")}</p>;
  }

  let teamTabClass = "";
  if (tab === "team") {
    teamTabClass = "selected";
  }
  let analyticsTabClass = "";
  if (tab === "analytics") {
    analyticsTabClass = "selected";
  }
  let teachersTabClass = "";
  if (tab === "teachers") {
    teachersTabClass = "selected";
  }

  let tabPanel: ReactNode = null;
  if (tab === "teachers") {
    tabPanel = <AdminTeachers />;
  } else if (tab === "analytics") {
    let analyticsContent: ReactNode = null;
    if (analytics !== null) {
      let campaignsTable: ReactNode = null;
      if (analytics.campaigns.length > 0) {
        campaignsTable = (
          <table className="admin-table">
            <thead>
              <tr>
                <th>{t("admin.analyticsCampaignCol")}</th>
                <th>{t("admin.analyticsSignups")}</th>
                <th>{t("admin.analyticsActivated")}</th>
              </tr>
            </thead>
            <tbody>
              {analytics.campaigns.map((row) => (
                <tr key={row.campaign}>
                  <td>{row.campaign}</td>
                  <td>{row.signups}</td>
                  <td>{row.practiced}</td>
                </tr>
              ))}
            </tbody>
          </table>
        );
      }

      let recentSignupsSection: ReactNode = null;
      if (analytics.recentSignups.length > 0) {
        recentSignupsSection = (
          <>
            <h3 className="admin-subtitle">{t("admin.analyticsRecent")}</h3>
            <ul className="admin-signup-list">
              {analytics.recentSignups.map((row) => {
                let campaignTag: ReactNode = null;
                if (row.campaign !== null && row.campaign !== "") {
                  campaignTag = <span className="admin-signup-tag">{row.campaign}</span>;
                }
                let statusClassName = "admin-signup-status muted small";
                let statusText = t("admin.analyticsNoPractice");
                if (row.practiced === true) {
                  statusClassName = "admin-signup-status ok";
                  statusText = t("admin.analyticsDidPractice");
                }
                return (
                  <li key={row.email}>
                    <div className="admin-user-main">
                      <strong>{row.name}</strong>
                      <span className="muted small">{row.email}</span>
                      {campaignTag}
                    </div>
                    <div className="admin-signup-meta">
                      <time className="muted small" dateTime={row.createdAt}>
                        {formatAccountCreated(row.createdAt, lang)}
                      </time>
                      <span className={statusClassName}>{statusText}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        );
      }

      analyticsContent = (
        <>
          <div className="admin-metrics">
            <article className="admin-metric">
              <strong>{analytics.landings}</strong>
              <span className="muted">{t("admin.analyticsLandings")}</span>
            </article>
            <article className="admin-metric">
              <strong>{analytics.signups}</strong>
              <span className="muted">{t("admin.analyticsSignups")}</span>
            </article>
            <article className="admin-metric">
              <strong>{analytics.activatedPractice}</strong>
              <span className="muted">{t("admin.analyticsActivated")}</span>
            </article>
            <article className="admin-metric">
              <strong>{analytics.activationRate}%</strong>
              <span className="muted">{t("admin.analyticsActivationRate")}</span>
            </article>
          </div>
          {campaignsTable}
          {recentSignupsSection}
        </>
      );
    } else {
      analyticsContent = <p className="muted small">{t("admin.analyticsEmpty")}</p>;
    }

    tabPanel = (
      <div className="card admin-tab-panel">
        <h2>{t("admin.analyticsTitle")}</h2>
        <p className="muted small">{t("admin.analyticsHint")}</p>
        <form
          className="admin-analytics-toolbar"
          onSubmit={(event) => {
            event.preventDefault();
            void loadAnalytics();
          }}
        >
          <label className="admin-field">
            <span className="admin-field-label">{t("admin.analyticsDays")}</span>
            <input
              type="number"
              min={1}
              max={90}
              value={analyticsDays}
              onChange={(event) => {
                const parsedDays = Number(event.target.value);
                if (Number.isNaN(parsedDays) === true || parsedDays === 0) {
                  setAnalyticsDays(7);
                } else {
                  setAnalyticsDays(parsedDays);
                }
              }}
            />
          </label>
          <label className="admin-field admin-field-grow">
            <span className="admin-field-label">{t("admin.analyticsCampaign")}</span>
            <input
              type="search"
              value={analyticsCampaign}
              onChange={(event) => setAnalyticsCampaign(event.target.value)}
              placeholder={t("admin.analyticsCampaignPlaceholder")}
            />
          </label>
          <button type="submit" className="button primary admin-toolbar-btn">
            {t("admin.analyticsRefresh")}
          </button>
        </form>
        {analyticsContent}
      </div>
    );
  } else {
    let addAdminButtonLabel = t("admin.addAdminBtn");
    if (addBusy === true) {
      addAdminButtonLabel = t("common.loading");
    }

    let addOkNotice: ReactNode = null;
    if (addOk !== "") {
      addOkNotice = <p className="muted small">{addOk}</p>;
    }

    let roleErrorNotice: ReactNode = null;
    if (roleError !== "") {
      roleErrorNotice = <p className="error">{roleError}</p>;
    }

    let noUsersNotice: ReactNode = null;
    if (accounts.length === 0) {
      noUsersNotice = <p className="muted small">{t("admin.noUsers")}</p>;
    }

    let pendingAdminsSection: ReactNode = null;
    if (data.pendingAdmins.length > 0) {
      pendingAdminsSection = (
        <>
          <h3 className="admin-subtitle">{t("admin.pendingTitle")}</h3>
          <p className="muted small">{t("admin.pendingHint")}</p>
          <ul className="admin-list admin-pending-list">
            {data.pendingAdmins.map((row) => (
              <li key={row.email}>
                <div>
                  <strong>{row.email}</strong>
                  <span className="muted small">{t("admin.pendingBadge")}</span>
                </div>
                <button type="button" className="button" onClick={() => revokePending(row.email)}>
                  {t("admin.revokePending")}
                </button>
              </li>
            ))}
          </ul>
        </>
      );
    }

    tabPanel = (
      <>
        <div className="admin-grid admin-tab-panel">
          <article className="card admin-stat">
            <strong>{data.users}</strong>
            <span className="muted">{t("admin.users")}</span>
          </article>
          <article className="card admin-stat">
            <strong>{data.profiles}</strong>
            <span className="muted">{t("admin.profiles")}</span>
          </article>
          <article className="card admin-stat">
            <strong>{data.words}</strong>
            <span className="muted">{t("admin.words")}</span>
          </article>
        </div>

        <div className="card" style={{ marginTop: 18 }}>
          <h2>{t("admin.addAdminTitle")}</h2>
          <p className="muted small">{t("admin.addAdminHint")}</p>
          <form className="admin-search" onSubmit={onAddAdmin}>
            <input
              type="email"
              value={addEmail}
              onChange={(event) => setAddEmail(event.target.value)}
              placeholder={t("admin.addAdminEmail")}
              aria-label={t("admin.addAdminEmail")}
              required
            />
            <button type="submit" className="button primary" disabled={addBusy}>
              {addAdminButtonLabel}
            </button>
          </form>
          {addOkNotice}
        </div>

        <div className="card" style={{ marginTop: 18 }}>
          <h2>{t("admin.manageTitle")}</h2>
          <p className="muted small">{t("admin.manageHint")}</p>
          <form className="admin-search" onSubmit={onSearch}>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("admin.searchPlaceholder")}
              aria-label={t("admin.searchPlaceholder")}
            />
            <button type="submit" className="button primary">
              {t("admin.search")}
            </button>
          </form>
          {roleErrorNotice}
          <ul className="admin-user-list">
            {accounts.map((account) => {
              let adminBadge: ReactNode = null;
              if (account.isAdmin === true) {
                adminBadge = <span className="badge admin-badge">{t("account.roleAdmin")}</span>;
              }
              let teacherBadge: ReactNode = null;
              if (account.isTeacher === true) {
                teacherBadge = <span className="badge teacher-badge">{t("account.roleTeacher")}</span>;
              }
              let userBadge: ReactNode = null;
              if (account.isAdmin === false && account.isTeacher === false) {
                userBadge = <span className="badge">{t("account.roleUser")}</span>;
              }

              let adminActionControl: ReactNode = null;
              if (account.isAdmin === true && account.email === data.you.email) {
                adminActionControl = <span className="muted small">{t("admin.youAreAdmin")}</span>;
              } else {
                let adminButtonLabel = t("admin.makeAdmin");
                if (account.isAdmin === true) {
                  adminButtonLabel = t("admin.removeAdmin");
                }
                adminActionControl = (
                  <button
                    type="button"
                    className="button"
                    disabled={busyId === account.id}
                    onClick={() => void patchRoles(account, { admin: account.isAdmin === false })}
                  >
                    {adminButtonLabel}
                  </button>
                );
              }

              let teacherButtonLabel = t("admin.makeTeacher");
              if (account.isTeacher === true) {
                teacherButtonLabel = t("admin.removeTeacher");
              }

              return (
                <li key={account.id}>
                  <div className="admin-user-main">
                    <strong>{account.name}</strong>
                    <span className="muted small">{account.email}</span>
                  </div>
                  <div className="admin-user-actions admin-role-buttons">
                    {adminBadge}
                    {teacherBadge}
                    {userBadge}
                    {adminActionControl}
                    <button
                      type="button"
                      className="button"
                      disabled={busyId === account.id}
                      onClick={() => void patchRoles(account, { teacher: account.isTeacher === false })}
                    >
                      {teacherButtonLabel}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          {noUsersNotice}
        </div>

        <div className="card" style={{ marginTop: 18 }}>
          <h2>{t("admin.adminsTitle")}</h2>
          <ul className="admin-list">
            {data.admins.map((admin) => (
              <li key={admin.email}>
                <strong>{admin.name}</strong>
                <span className="muted small">{admin.email}</span>
              </li>
            ))}
          </ul>
          {pendingAdminsSection}
        </div>
      </>
    );
  }

  return (
    <>
      <div className="eyebrow">{t("admin.eyebrow")}</div>
      <h1>{t("admin.title")}</h1>
      <p className="muted">{t("admin.hint")}</p>

      <div className="view-toggle admin-tabs" role="tablist" aria-label={t("admin.tabsLabel")}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "team"}
          className={teamTabClass}
          onClick={() => selectTab("team")}
        >
          {t("admin.tabTeam")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "analytics"}
          className={analyticsTabClass}
          onClick={() => selectTab("analytics")}
        >
          {t("admin.tabAnalytics")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "teachers"}
          className={teachersTabClass}
          onClick={() => selectTab("teachers")}
        >
          {t("admin.tabTeachers")}
        </button>
      </div>

      {tabPanel}

      <p className="muted small" style={{ marginTop: 16 }}>
        {t("admin.signedInAs", { email: data.you.email })}
      </p>
      <p className="muted small">
        <Link to="/settings">{t("nav.settings")}</Link>
      </p>
    </>
  );
}
