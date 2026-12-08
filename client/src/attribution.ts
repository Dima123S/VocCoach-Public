const STORAGE_KEY = "vc_attribution_v1";
const COOKIE_NAME = "vc_attribution";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

export type Attribution = {
  source: string;
  medium: string;
  campaign: string;
};

function trim(value: string | null) {
  return (value ?? "").trim().slice(0, 120);
}

export function captureAttributionFromUrl(search = window.location.search) {
  const params = new URLSearchParams(search);
  const next: Attribution = {
    source: trim(params.get("utm_source")),
    medium: trim(params.get("utm_medium")),
    campaign: trim(params.get("utm_campaign")),
  };
  if (!next.source && !next.medium && !next.campaign) return null;

  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${COOKIE_NAME}=${encodeURIComponent(JSON.stringify(next))}; Path=/; Max-Age=${COOKIE_MAX_AGE}; SameSite=Lax${secure}`;
  return next;
}

export function getStoredAttribution(): Attribution | null {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Attribution;
    if (!parsed || typeof parsed !== "object") return null;
    const source = trim(parsed.source);
    const medium = trim(parsed.medium);
    const campaign = trim(parsed.campaign);
    if (!source && !medium && !campaign) return null;
    return { source, medium, campaign };
  } catch {
    return null;
  }
}

export function initAttribution() {
  const fromUrl = captureAttributionFromUrl();
  return fromUrl ?? getStoredAttribution();
}
