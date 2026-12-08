import { useT } from "./i18n";

export function GoogleButton({
  nativeLang,
  from,
}: {
  nativeLang?: string;
  from?: "login" | "register";
}) {
  const { t } = useT();
  const params = new URLSearchParams();
  if (nativeLang !== undefined && nativeLang !== "") {
    params.set("nativeLang", nativeLang);
  }
  if (from !== undefined) {
    params.set("from", from);
  }
  const query = params.toString();
  let href = "/api/auth/google";
  if (query !== "") {
    href = `/api/auth/google?${query}`;
  }

  return (
    <>
      <div className="auth-divider">
        <span>{t("auth.or")}</span>
      </div>
      <a className="button google-btn" href={href}>
        <GoogleMark />
        {t("auth.google")}
      </a>
    </>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.4 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3.1l5.7-5.7C34.2 6.1 29.4 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.5-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 16 19 12 24 12c3.1 0 5.8 1.2 8 3.1l5.7-5.7C34.2 6.1 29.4 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.5-.4-3.5z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.3 35.3 26.8 36 24 36c-5.3 0-9.7-3.6-11.3-8.5l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-1 2.8-3.1 5-5.9 6.5l6.2 5.2C37.9 37.3 44 32 44 24c0-1.3-.1-2.5-.4-3.5z" />
    </svg>
  );
}
