import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { NextFunction, Request, Response } from "express";
import { query } from "./db.js";
import type { UserRole } from "./roles.js";
import { userRoleFlags } from "./userRoles.js";

const scrypt = promisify(scryptCb);
export const SESSION_COOKIE = "vc_session";
export const SESSION_DAYS = 30;

declare module "express-serve-static-core" {
  interface Request {
    userId?: number;
    userName?: string;
    userEmail?: string;
    userRole?: UserRole;
    userIsAdmin?: boolean;
    userIsTeacher?: boolean;
  }
}

function applyUserRoles(
  req: Request,
  row: { role: string; is_admin?: boolean; is_teacher?: boolean },
) {
  const flags = userRoleFlags(row);
  req.userIsAdmin = flags.isAdmin;
  req.userIsTeacher = flags.isTeacher;
  req.userRole = flags.isAdmin ? "admin" : flags.isTeacher ? "teacher" : "user";
}

export function readCookie(req: Request, name: string) {
  const header = req.headers.cookie || "";
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return "";
}

function cookieFlags() {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `Path=/; HttpOnly; SameSite=Lax${secure}`;
}

function cookieExpires(maxAgeSec: number) {
  return new Date(Date.now() + maxAgeSec * 1000).toUTCString();
}

function addCookie(res: Response, value: string) {
  const prev = res.getHeader("Set-Cookie");
  const list = !prev ? [] : Array.isArray(prev) ? prev.map(String) : [String(prev)];
  list.push(value);
  res.setHeader("Set-Cookie", list);
}

export function setSessionCookie(res: Response, token: string) {
  const maxAge = SESSION_DAYS * 24 * 60 * 60;
  addCookie(
    res,
    `${SESSION_COOKIE}=${token}; ${cookieFlags()}; Max-Age=${maxAge}; Expires=${cookieExpires(maxAge)}`,
  );
}

export function clearSessionCookie(res: Response) {
  addCookie(res, `${SESSION_COOKIE}=; ${cookieFlags()}; Max-Age=0; Expires=${cookieExpires(0)}`);
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const derived = (await scrypt(password, salt, 32)) as Buffer;
  return `${salt}:${derived.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string | null | undefined) {
  if (!stored) return false;
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const derived = (await scrypt(password, salt, 32)) as Buffer;
  const left = Buffer.from(hash, "hex");
  if (left.length !== derived.length) return false;
  return timingSafeEqual(left, derived);
}

export async function createSessionToken(userId: number) {
  const token = randomBytes(32).toString("hex");
  await query("INSERT INTO sessions (token, user_id, expires_at) VALUES ($1, $2, $3)", [
    token,
    userId,
    new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString(),
  ]);
  return token;
}

export async function optionalAuth(req: Request, res: Response, next: NextFunction) {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) {
    next();
    return;
  }

  const found = await query<{
    user_id: number;
    name: string;
    email: string;
    role: string;
    is_admin: boolean;
    is_teacher: boolean;
  }>(
    `SELECT s.user_id, u.name, u.email, u.role, u.is_admin, u.is_teacher
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token = $1 AND s.expires_at > NOW()`,
    [token],
  );
  const row = found.rows[0];
  if (row) {
    req.userId = row.user_id;
    req.userName = row.name;
    req.userEmail = row.email;
    applyUserRoles(req, row);
  }
  next();
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) {
    res.status(401).json({ error: "Sign in required" });
    return;
  }

  const found = await query<{
    user_id: number;
    name: string;
    email: string;
    role: string;
    is_admin: boolean;
    is_teacher: boolean;
  }>(
    `SELECT s.user_id, u.name, u.email, u.role, u.is_admin, u.is_teacher
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token = $1 AND s.expires_at > NOW()`,
    [token],
  );
  const row = found.rows[0];
  if (!row) {
    clearSessionCookie(res);
    res.status(401).json({ error: "Sign in required" });
    return;
  }

  req.userId = row.user_id;
  req.userName = row.name;
  req.userEmail = row.email;
  applyUserRoles(req, row);
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.userIsAdmin) {
    res.status(403).json({ error: "Admin access required" });
    return;
  }
  next();
}

export function requireTeacher(req: Request, res: Response, next: NextFunction) {
  if (!req.userIsTeacher) {
    res.status(403).json({ error: "Teacher access required" });
    return;
  }
  next();
}

