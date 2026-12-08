import { Router, type NextFunction, type Request, type Response } from "express";
import { query } from "./db.js";
import { requireAdmin, requireAuth } from "./guard.js";
import { grantAdminByEmail, parseAdminEmail, revokeAdminGrant } from "./adminGrants.js";
import {
  addStudentByEmail,
  linkStudentByUserId,
  removeStudentLink,
  revokeStudentInvite,
} from "./teacherLinks.js";
import { normalizeRoleEmail, roleForEmail } from "./roles.js";
import { adminRoleChangeError, legacyRoleColumn, userRoleFlags } from "./userRoles.js";

function wrap(handler: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res).catch(next);
  };
}

type UserRowDb = {
  id: number;
  email: string;
  name: string;
  role: string;
  is_admin: boolean;
  is_teacher: boolean;
  created_at: string | Date;
};

function mapUserRow(row: UserRowDb) {
  const flags = userRoleFlags(row);
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    isAdmin: flags.isAdmin,
    isTeacher: flags.isTeacher,
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : new Date(row.created_at).toISOString(),
  };
}

export const adminRouter = Router();

adminRouter.use(requireAuth, requireAdmin);

adminRouter.get(
  "/overview",
  wrap(async (_req, res) => {
    const [users, profiles, words, admins, pendingGrants] = await Promise.all([
      query<{ n: number }>("SELECT COUNT(*)::int AS n FROM users"),
      query<{ n: number }>("SELECT COUNT(*)::int AS n FROM profiles"),
      query<{ n: number }>("SELECT COUNT(*)::int AS n FROM words"),
      query<{ email: string; name: string; created_at: string | Date }>(
        `SELECT email, name, created_at
         FROM users
         WHERE is_admin = true
         ORDER BY email ASC`,
      ),
      query<{ email: string; granted_at: string | Date }>(
        `SELECT g.email, g.granted_at
         FROM admin_grants g
         LEFT JOIN users u ON lower(trim(u.email)) = g.email
         WHERE u.id IS NULL OR u.is_admin = false
         ORDER BY g.email ASC`,
      ),
    ]);

    res.json({
      users: Number(users.rows[0]?.n ?? 0),
      profiles: Number(profiles.rows[0]?.n ?? 0),
      words: Number(words.rows[0]?.n ?? 0),
      admins: admins.rows.map((row) => ({
        email: row.email,
        name: row.name,
        createdAt:
          row.created_at instanceof Date
            ? row.created_at.toISOString()
            : new Date(row.created_at).toISOString(),
      })),
      pendingAdmins: pendingGrants.rows.map((row) => ({
        email: row.email,
        grantedAt:
          row.granted_at instanceof Date
            ? row.granted_at.toISOString()
            : new Date(row.granted_at).toISOString(),
      })),
      you: {
        email: _req.userEmail,
        name: _req.userName,
        isAdmin: Boolean(_req.userIsAdmin),
        isTeacher: Boolean(_req.userIsTeacher),
      },
    });
  }),
);

adminRouter.get(
  "/users",
  wrap(async (req, res) => {
    const q = String(req.query.q ?? "").trim();
    const limit = 40;
    const rows = q
      ? await query<UserRowDb>(
          `SELECT id, email, name, role, is_admin, is_teacher, created_at
           FROM users
           WHERE email ILIKE $1 OR name ILIKE $1
           ORDER BY email ASC
           LIMIT $2`,
          [`%${q}%`, limit],
        )
      : await query<UserRowDb>(
          `SELECT id, email, name, role, is_admin, is_teacher, created_at
           FROM users
           ORDER BY created_at DESC
           LIMIT $1`,
          [limit],
        );

    res.json({ users: rows.rows.map(mapUserRow) });
  }),
);

function parseRoleToggle(body: unknown, key: "admin" | "teacher") {
  if (body && typeof body === "object" && key in body) {
    return Boolean((body as Record<string, unknown>)[key]);
  }
  return undefined;
}

adminRouter.patch(
  "/users/:id/roles",
  wrap(async (req, res) => {
    const targetId = Number(req.params.id);
    if (!Number.isFinite(targetId) || targetId < 1) {
      res.status(400).json({ error: "Invalid user id" });
      return;
    }

    const actingUserId = req.userId;
    if (!actingUserId) {
      res.status(401).json({ error: "Not signed in" });
      return;
    }

    const target = await query<UserRowDb>(
      "SELECT id, email, name, role, is_admin, is_teacher, created_at FROM users WHERE id = $1",
      [targetId],
    );
    const row = target.rows[0];
    if (!row) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    const current = userRoleFlags(row);
    const nextAdmin = parseRoleToggle(req.body, "admin") ?? current.isAdmin;
    const nextTeacher = parseRoleToggle(req.body, "teacher") ?? current.isTeacher;

    if (nextAdmin === current.isAdmin && nextTeacher === current.isTeacher) {
      res.json({ user: mapUserRow(row) });
      return;
    }

    const admins = await query<{ n: number }>(
      "SELECT COUNT(*)::int AS n FROM users WHERE is_admin = true",
    );
    const adminCount = Number(admins.rows[0]?.n ?? 0);
    const block = adminRoleChangeError(
      actingUserId,
      targetId,
      nextAdmin,
      current.isAdmin,
      adminCount,
    );
    if (block) {
      res.status(400).json({ error: block });
      return;
    }

    const flags = { isAdmin: nextAdmin, isTeacher: nextTeacher };
    const updated = await query<UserRowDb>(
      `UPDATE users SET is_admin = $1, is_teacher = $2, role = $3 WHERE id = $4
       RETURNING id, email, name, role, is_admin, is_teacher, created_at`,
      [nextAdmin, nextTeacher, legacyRoleColumn(flags), targetId],
    );
    const updatedRow = updated.rows[0]!;
    const normalizedEmail = normalizeRoleEmail(updatedRow.email);
    if (nextAdmin) {
      await query(
        `INSERT INTO admin_grants (email, granted_by)
         VALUES ($1, $2)
         ON CONFLICT (email) DO NOTHING`,
        [normalizedEmail, actingUserId],
      );
    } else if (roleForEmail(normalizedEmail) !== "admin") {
      await query("DELETE FROM admin_grants WHERE email = $1", [normalizedEmail]);
    }

    res.json({ user: mapUserRow(updatedRow) });
  }),
);

adminRouter.get(
  "/teachers",
  wrap(async (_req, res) => {
    const rows = await query<{ id: number; email: string; name: string }>(
      `SELECT id, email, name FROM users WHERE is_teacher = true ORDER BY name ASC, email ASC`,
    );
    res.json({ teachers: rows.rows });
  }),
);

adminRouter.get(
  "/teachers/:teacherId/students",
  wrap(async (req, res) => {
    const teacherId = Number(req.params.teacherId);
    if (!Number.isFinite(teacherId) || teacherId < 1) {
      res.status(400).json({ error: "Invalid teacher" });
      return;
    }
    const teacher = await query<{ id: number }>(
      "SELECT id FROM users WHERE id = $1 AND is_teacher = true",
      [teacherId],
    );
    if (!teacher.rows[0]) {
      res.status(404).json({ error: "Teacher not found" });
      return;
    }
    const students = await query<{ id: number; email: string; name: string }>(
      `SELECT u.id, u.email, u.name
       FROM teacher_student_links l
       INNER JOIN users u ON u.id = l.student_user_id
       WHERE l.teacher_user_id = $1
       ORDER BY u.name ASC, u.email ASC`,
      [teacherId],
    );
    const pending = await query<{ email: string; created_at: string | Date }>(
      `SELECT i.email, MIN(i.created_at) AS created_at
       FROM teacher_student_invites i
       LEFT JOIN users u ON lower(trim(u.email)) = i.email
       WHERE i.teacher_user_id = $1 AND u.id IS NULL
       GROUP BY i.email
       ORDER BY i.email ASC`,
      [teacherId],
    );
    res.json({
      students: students.rows,
      pendingStudents: pending.rows.map((row) => ({
        email: row.email,
        invitedAt:
          row.created_at instanceof Date
            ? row.created_at.toISOString()
            : new Date(row.created_at).toISOString(),
      })),
    });
  }),
);

adminRouter.get(
  "/teachers/:teacherId/linkable-students",
  wrap(async (req, res) => {
    const teacherId = Number(req.params.teacherId);
    if (!Number.isFinite(teacherId) || teacherId < 1) {
      res.status(400).json({ error: "Invalid teacher" });
      return;
    }
    const teacher = await query<{ id: number }>(
      "SELECT id FROM users WHERE id = $1 AND is_teacher = true",
      [teacherId],
    );
    if (!teacher.rows[0]) {
      res.status(404).json({ error: "Teacher not found" });
      return;
    }
    const q = String(req.query.q ?? "").trim();
    const pattern = q ? `%${q}%` : "%";
    const rows = await query<{ id: number; email: string; name: string }>(
      `SELECT u.id, u.email, u.name
       FROM users u
       WHERE u.id <> $1
         AND NOT EXISTS (
           SELECT 1 FROM teacher_student_links l
           WHERE l.teacher_user_id = $1 AND l.student_user_id = u.id
         )
         AND ($2 = '' OR u.email ILIKE $3 OR u.name ILIKE $3)
       ORDER BY u.name ASC, u.email ASC
       LIMIT 500`,
      [teacherId, q, pattern],
    );
    res.json({ students: rows.rows });
  }),
);

adminRouter.post(
  "/teachers/:teacherId/students",
  wrap(async (req, res) => {
    const teacherId = Number(req.params.teacherId);
    if (!Number.isFinite(teacherId) || teacherId < 1) {
      res.status(400).json({ error: "Invalid teacher" });
      return;
    }
    const teacher = await query<{ id: number }>(
      "SELECT id FROM users WHERE id = $1 AND is_teacher = true",
      [teacherId],
    );
    if (!teacher.rows[0]) {
      res.status(404).json({ error: "Teacher not found" });
      return;
    }
    try {
      const studentId = Number(req.body?.studentId);
      const result =
        Number.isFinite(studentId) && studentId > 0
          ? await linkStudentByUserId(teacherId, studentId)
          : await addStudentByEmail(teacherId, req.body?.email);
      res.status(result.linked ? 201 : 202).json(result);
    } catch (error) {
      const status = (error as { status?: number }).status ?? 500;
      const message = error instanceof Error ? error.message : "Request failed";
      res.status(status).json({ error: message });
    }
  }),
);

adminRouter.delete(
  "/teachers/:teacherId/students/:studentId",
  wrap(async (req, res) => {
    const teacherId = Number(req.params.teacherId);
    const studentId = Number(req.params.studentId);
    if (!Number.isFinite(teacherId) || teacherId < 1 || !Number.isFinite(studentId) || studentId < 1) {
      res.status(400).json({ error: "Invalid request" });
      return;
    }
    await removeStudentLink(teacherId, studentId);
    res.status(204).end();
  }),
);

adminRouter.delete(
  "/teachers/:teacherId/invites",
  wrap(async (req, res) => {
    const teacherId = Number(req.params.teacherId);
    if (!Number.isFinite(teacherId) || teacherId < 1) {
      res.status(400).json({ error: "Invalid teacher" });
      return;
    }
    try {
      await revokeStudentInvite(teacherId, req.body?.email ?? req.query.email);
      res.status(204).end();
    } catch (error) {
      const status = (error as { status?: number }).status ?? 500;
      const message = error instanceof Error ? error.message : "Request failed";
      res.status(status).json({ error: message });
    }
  }),
);

adminRouter.post(
  "/grants",
  wrap(async (req, res) => {
    try {
      const email = await grantAdminByEmail(req.body?.email, req.userId);
      res.status(201).json({ email });
    } catch (error) {
      const status = (error as { status?: number }).status ?? 500;
      const message = error instanceof Error ? error.message : "Request failed";
      res.status(status).json({ error: message });
    }
  }),
);

adminRouter.get(
  "/analytics",
  wrap(async (req, res) => {
    const days = Math.min(90, Math.max(1, Number(req.query.days) || 7));
    const campaign = String(req.query.campaign ?? "").trim();
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    const campaignFilter = campaign.length > 0;

    const signupSql = campaignFilter
      ? `SELECT COUNT(*)::int AS n FROM users WHERE created_at >= $1 AND signup_campaign = $2`
      : `SELECT COUNT(*)::int AS n FROM users WHERE created_at >= $1`;
    const signupParams = campaignFilter ? [since, campaign] : [since];

    const [signups, landings, activated, events, campaigns, recent] = await Promise.all([
      query<{ n: number }>(signupSql, signupParams),
      campaignFilter
        ? query<{ n: number }>(
            `SELECT COUNT(*)::int AS n FROM product_events
             WHERE name = 'landing' AND created_at >= $1
               AND props->>'utm_campaign' = $2`,
            [since, campaign],
          )
        : query<{ n: number }>(
            `SELECT COUNT(*)::int AS n FROM product_events WHERE name = 'landing' AND created_at >= $1`,
            [since],
          ),
      campaignFilter
        ? query<{ n: number }>(
            `SELECT COUNT(DISTINCT u.id)::int AS n
             FROM users u
             INNER JOIN product_events e ON e.user_id = u.id AND e.name = 'practice_review' AND e.created_at >= $1
             WHERE u.created_at >= $1 AND u.signup_campaign = $2`,
            [since, campaign],
          )
        : query<{ n: number }>(
            `SELECT COUNT(DISTINCT u.id)::int AS n
             FROM users u
             INNER JOIN product_events e ON e.user_id = u.id AND e.name = 'practice_review' AND e.created_at >= $1
             WHERE u.created_at >= $1`,
            [since],
          ),
      query<{ name: string; n: number }>(
        `SELECT name, COUNT(*)::int AS n
         FROM product_events
         WHERE created_at >= $1
         GROUP BY name
         ORDER BY n DESC, name ASC`,
        [since],
      ),
      query<{ campaign: string; signups: number; practiced: number }>(
        `SELECT u.signup_campaign AS campaign,
                COUNT(*)::int AS signups,
                COUNT(DISTINCT e.user_id)::int AS practiced
         FROM users u
         LEFT JOIN product_events e
           ON e.user_id = u.id AND e.name = 'practice_review' AND e.created_at >= $1
         WHERE u.created_at >= $1 AND u.signup_campaign <> ''
         GROUP BY u.signup_campaign
         ORDER BY signups DESC, campaign ASC`,
        [since],
      ),
      query<{
        email: string;
        name: string;
        created_at: string | Date;
        signup_campaign: string;
        signup_source: string;
        practiced: boolean;
      }>(
        campaignFilter
          ? `SELECT u.email, u.name, u.created_at, u.signup_campaign, u.signup_source,
                    EXISTS (
                      SELECT 1 FROM product_events e
                      WHERE e.user_id = u.id AND e.name = 'practice_review' AND e.created_at >= $1
                    ) AS practiced
             FROM users u
             WHERE u.created_at >= $1 AND u.signup_campaign = $2
             ORDER BY u.created_at DESC
             LIMIT 25`
          : `SELECT u.email, u.name, u.created_at, u.signup_campaign, u.signup_source,
                    EXISTS (
                      SELECT 1 FROM product_events e
                      WHERE e.user_id = u.id AND e.name = 'practice_review' AND e.created_at >= $1
                    ) AS practiced
             FROM users u
             WHERE u.created_at >= $1
             ORDER BY u.created_at DESC
             LIMIT 25`,
        campaignFilter ? [since, campaign] : [since],
      ),
    ]);

    const signupCount = Number(signups.rows[0]?.n ?? 0);
    const landingCount = Number(landings.rows[0]?.n ?? 0);
    const activatedCount = Number(activated.rows[0]?.n ?? 0);

    res.json({
      days,
      campaign: campaign || null,
      since,
      signups: signupCount,
      landings: landingCount,
      activatedPractice: activatedCount,
      activationRate: signupCount ? Math.round((activatedCount / signupCount) * 100) : 0,
      events: events.rows.map((row) => ({ name: row.name, count: Number(row.n) })),
      campaigns: campaigns.rows.map((row) => ({
        campaign: row.campaign,
        signups: Number(row.signups),
        practiced: Number(row.practiced),
      })),
      recentSignups: recent.rows.map((row) => ({
        email: row.email,
        name: row.name,
        createdAt:
          row.created_at instanceof Date
            ? row.created_at.toISOString()
            : new Date(row.created_at).toISOString(),
        campaign: row.signup_campaign || null,
        source: row.signup_source || null,
        practiced: Boolean(row.practiced),
      })),
    });
  }),
);

adminRouter.delete(
  "/grants",
  wrap(async (req, res) => {
    const email = parseAdminEmail(req.body?.email ?? req.query.email);
    if (!email) {
      res.status(400).json({ error: "Enter a valid email" });
      return;
    }
    try {
      await revokeAdminGrant(email);
      res.status(204).end();
    } catch (error) {
      const status = (error as { status?: number }).status ?? 500;
      const message = error instanceof Error ? error.message : "Request failed";
      res.status(status).json({ error: message });
    }
  }),
);
