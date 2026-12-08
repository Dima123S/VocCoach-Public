import type { Request } from "express";
import { query } from "./db.js";
import { readCookie } from "./guard.js";

export type SignupAttribution = {
  source: string;
  medium: string;
  campaign: string;
};

const ATTRIBUTION_COOKIE = "vc_attribution";
const MAX_LEN = 120;

function trim(value: unknown) {
  return String(value ?? "").trim().slice(0, MAX_LEN);
}

export function parseAttribution(value: unknown): SignupAttribution | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const source = trim(row.utm_source ?? row.source);
  const medium = trim(row.utm_medium ?? row.medium);
  const campaign = trim(row.utm_campaign ?? row.campaign);
  if (!source && !medium && !campaign) return null;
  return { source, medium, campaign };
}

export function readAttributionFromRequest(req: Request): SignupAttribution | null {
  const fromBody = parseAttribution(req.body?.attribution);
  if (fromBody) return fromBody;
  const raw = readCookie(req, ATTRIBUTION_COOKIE);
  if (!raw) return null;
  try {
    return parseAttribution(JSON.parse(raw));
  } catch {
    return null;
  }
}

export async function trackProductEvent(input: {
  userId?: number | null;
  profileId?: number | null;
  name: string;
  props?: Record<string, unknown>;
}) {
  const name = trim(input.name);
  if (!name) return;
  const props = input.props ?? {};
  await query(
    `INSERT INTO product_events (user_id, profile_id, name, props)
     VALUES ($1, $2, $3, $4)`,
    [input.userId ?? null, input.profileId ?? null, name, JSON.stringify(props)],
  );
}

export async function trackProductEventSafe(input: {
  userId?: number | null;
  profileId?: number | null;
  name: string;
  props?: Record<string, unknown>;
}) {
  try {
    await trackProductEvent(input);
  } catch (error) {
    console.error("product event failed", input.name, error);
  }
}
