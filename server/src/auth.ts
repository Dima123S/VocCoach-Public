import { Router, type NextFunction, type Request, type Response } from "express";
import { query } from "./db.js";
import {
  SESSION_COOKIE,
  clearSessionCookie,
  createSessionToken,
  hashPassword,
  readCookie,
  requireAuth,
  setSessionCookie,
  verifyPassword,
} from "./guard.js";
import { parseNativeLang } from "./languages.js";
import { readAttributionFromRequest, trackProductEventSafe } from "./analytics.js";
import { shouldBeAdmin, syncAdminRole } from "./adminGrants.js";
import { isBootstrapTeacher } from "./roles.js";
import { legacyRoleColumn, userRoleFlags } from "./userRoles.js";
import { ensureUserProfile } from "./ensureUserProfile.js";
import { syncTeacherLinksForStudent } from "./teacherLinks.js";
import { finishGoogle, googleEnabled, startGoogle } from "./google.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type UserRow = {
  id: number;
  email: string;
  name: string;
  created_at: string | Date;
  password_hash?: string | null;
  role?: string | null;
  is_admin?: boolean;
  is_teacher?: boolean;
};

function wrap(handler: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res).catch(next);
  };
}

function text(value: unknown) {
  return String(value ?? "").trim();
}

function normalizeEmail(value: unknown) {
  return text(value).toLowerCase();
}

function mapUser(row: UserRow) {
  const flags = userRoleFlags(row);
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at).toISOString(),
    hasPassword: Boolean(row.password_hash),
    isAdmin: flags.isAdmin,
    isTeacher: flags.isTeacher,
  };
}

export const authRouter = Router();

authRouter.get("/google/status", (_req, res) => {
  res.json({ enabled: googleEnabled() });
});

authRouter.get("/google", (req, res) => {
  startGoogle(req, res);
});

authRouter.get("/google/callback", wrap(async (req, res) => {
  await finishGoogle(req, res);
}));

authRouter.get(
  "/me",
  wrap(async (req, res) => {
    const token = readCookie(req, SESSION_COOKIE);
    if (!token) {
      res.json({ user: null });
      return;
    }

    const found = await query<UserRow>(
      `SELECT u.id, u.email, u.name, u.created_at, u.password_hash, u.role, u.is_admin, u.is_teacher
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = $1 AND s.expires_at > NOW()`,
      [token],
    );
    res.json({ user: found.rows[0] ? mapUser(found.rows[0]) : null });
  }),
);

authRouter.post(
  "/register",
  wrap(async (req, res) => {
    const name = text(req.body?.name);
    const email = normalizeEmail(req.body?.email);
    const password = String(req.body?.password ?? "");

    if (!name) {
      res.status(400).json({ error: "Name is required" });
      return;
    }
    if (!EMAIL_RE.test(email)) {
      res.status(400).json({ error: "Enter a valid email" });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: "Password must be at least 8 characters" });
      return;
    }

    const existing = await query<{ id: number }>("SELECT id FROM users WHERE email = $1", [email]);
    if (existing.rows[0]) {
      res.status(409).json({ error: "An account with this email already exists" });
      return;
    }

    const isAdmin = await shouldBeAdmin(email);
    const isTeacher = isBootstrapTeacher(email);
    const flags = { isAdmin, isTeacher };
    const attribution = readAttributionFromRequest(req);
    const created = await query<UserRow>(
      `INSERT INTO users (email, password_hash, name, role, is_admin, is_teacher, signup_source, signup_medium, signup_campaign)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id, email, name, created_at, password_hash, role, is_admin, is_teacher`,
      [
        email,
        await hashPassword(password),
        name,
        legacyRoleColumn(flags),
        isAdmin,
        isTeacher,
        attribution?.source ?? "",
        attribution?.medium ?? "",
        attribution?.campaign ?? "",
      ],
    );
    const user = created.rows[0];
    await ensureUserProfile(user.id, name, parseNativeLang(req.body?.nativeLang));
    await syncTeacherLinksForStudent(user.id, email);
    await trackProductEventSafe({
      userId: user.id,
      name: "signup_completed",
      props: attribution
        ? {
            utm_source: attribution.source,
            utm_medium: attribution.medium,
            utm_campaign: attribution.campaign,
          }
        : {},
    });
    setSessionCookie(res, await createSessionToken(user.id));
    res.status(201).json({ user: mapUser(user) });
  }),
);

authRouter.post(
  "/login",
  wrap(async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const password = String(req.body?.password ?? "");
    const found = await query<UserRow & { password_hash: string }>(
      "SELECT id, email, name, password_hash, created_at, role, is_admin, is_teacher FROM users WHERE email = $1",
      [email],
    );
    const user = found.rows[0];
    if (!user) {
      res.status(401).json({ error: "Wrong email or password" });
      return;
    }
    if (!user.password_hash) {
      res.status(401).json({ error: "use_google" });
      return;
    }
    if (!(await verifyPassword(password, user.password_hash))) {
      res.status(401).json({ error: "Wrong email or password" });
      return;
    }

    await ensureUserProfile(user.id, user.name || email.split("@")[0], parseNativeLang(req.body?.nativeLang));
    await syncAdminRole(user.id, email);
    await syncTeacherLinksForStudent(user.id, email);
    const fresh = await query<UserRow>(
      "SELECT id, email, name, password_hash, created_at, role, is_admin, is_teacher FROM users WHERE id = $1",
      [user.id],
    );
    setSessionCookie(res, await createSessionToken(user.id));
    res.json({ user: mapUser(fresh.rows[0]!) });
  }),
);

authRouter.post(
  "/logout",
  wrap(async (req, res) => {
    const token = readCookie(req, SESSION_COOKIE);
    if (token) {
      await query("DELETE FROM sessions WHERE token = $1", [token]);
    }
    clearSessionCookie(res);
    res.status(204).end();
  }),
);

authRouter.patch(
  "/me",
  requireAuth,
  wrap(async (req, res) => {
    const found = await query<UserRow>(
      "SELECT id, email, name, password_hash, created_at, role, is_admin, is_teacher FROM users WHERE id = $1",
      [req.userId],
    );
    const user = found.rows[0];
    if (!user) {
      res.status(401).json({ error: "Sign in required" });
      return;
    }

    const name = text(req.body?.name) || user.name;
    const email = req.body?.email !== undefined ? normalizeEmail(req.body.email) : user.email;
    const currentPassword = String(req.body?.currentPassword ?? "");
    const newPassword = String(req.body?.newPassword ?? "");
    const emailChanged = email !== user.email;
    const passwordChanged = Boolean(newPassword);

    if (!name) {
      res.status(400).json({ error: "Name is required" });
      return;
    }
    if (!EMAIL_RE.test(email)) {
      res.status(400).json({ error: "Enter a valid email" });
      return;
    }
    if ((emailChanged || passwordChanged) && !user.password_hash) {
      res.status(400).json({ error: "This account uses Google. Change email or password there." });
      return;
    }
    if (emailChanged || passwordChanged) {
      if (!(await verifyPassword(currentPassword, user.password_hash))) {
        res.status(401).json({ error: "Wrong current password" });
        return;
      }
    }
    if (passwordChanged && newPassword.length < 8) {
      res.status(400).json({ error: "Password must be at least 8 characters" });
      return;
    }
    if (emailChanged) {
      const taken = await query<{ id: number }>("SELECT id FROM users WHERE email = $1 AND id <> $2", [
        email,
        user.id,
      ]);
      if (taken.rows[0]) {
        res.status(409).json({ error: "An account with this email already exists" });
        return;
      }
    }

    const passwordHash = passwordChanged ? await hashPassword(newPassword) : user.password_hash;
    const updated = await query<UserRow>(
      `UPDATE users
       SET name = $1, email = $2, password_hash = $3
       WHERE id = $4
       RETURNING id, email, name, created_at, password_hash, role, is_admin, is_teacher`,
      [name, email, passwordHash, user.id],
    );
    res.json({ user: mapUser(updated.rows[0]) });
  }),
);

authRouter.delete(
  "/me",
  requireAuth,
  wrap(async (req, res) => {
    const found = await query<UserRow>(
      "SELECT id, email, name, password_hash, created_at, role, is_admin, is_teacher FROM users WHERE id = $1",
      [req.userId],
    );
    const user = found.rows[0];
    if (!user) {
      res.status(401).json({ error: "Sign in required" });
      return;
    }

    if (user.password_hash) {
      if (!(await verifyPassword(String(req.body?.currentPassword ?? ""), user.password_hash))) {
        res.status(401).json({ error: "Wrong current password" });
        return;
      }
    } else if (normalizeEmail(req.body?.confirmEmail) !== user.email) {
      res.status(400).json({ error: "Type your email to confirm" });
      return;
    }

    await deleteUserAccount(user.id);
    clearSessionCookie(res);
    res.status(204).end();
  }),
);

async function deleteUserAccount(userId: number) {
  const profiles = await query<{ id: number }>("SELECT id FROM profiles WHERE user_id = $1", [userId]);
  const ids = profiles.rows.map((row) => row.id);
  if (ids.length) {
    await query("DELETE FROM shares WHERE profile_id = ANY($1::int[])", [ids]);
    await query("DELETE FROM mistakes WHERE profile_id = ANY($1::int[])", [ids]);
    await query("DELETE FROM words WHERE profile_id = ANY($1::int[])", [ids]);
    await query("DELETE FROM profile_courses WHERE profile_id = ANY($1::int[])", [ids]);
    await query("DELETE FROM profiles WHERE user_id = $1", [userId]);
  }
  await query("DELETE FROM sessions WHERE user_id = $1", [userId]);
  await query("DELETE FROM users WHERE id = $1", [userId]);
}
