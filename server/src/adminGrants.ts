import { query } from "./db.js";
import { normalizeRoleEmail, roleForEmail } from "./roles.js";
import { legacyRoleColumn } from "./userRoles.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseAdminEmail(value: unknown) {
  const email = normalizeRoleEmail(String(value ?? ""));
  if (!EMAIL_RE.test(email)) return null;
  return email;
}

export async function hasAdminGrant(email: string) {
  const normalized = normalizeRoleEmail(email);
  const row = await query<{ n: number }>(
    "SELECT COUNT(*)::int AS n FROM admin_grants WHERE email = $1",
    [normalized],
  );
  return Number(row.rows[0]?.n ?? 0) > 0;
}

export async function shouldBeAdmin(email: string) {
  const normalized = normalizeRoleEmail(email);
  if (roleForEmail(normalized) === "admin") return true;
  return hasAdminGrant(normalized);
}

export async function syncAdminRole(userId: number, email: string) {
  if (!(await shouldBeAdmin(email))) return;
  await query(
    `UPDATE users SET is_admin = true, role = 'admin'
     WHERE id = $1`,
    [userId],
  );
}

export async function grantAdminByEmail(email: string, grantedBy?: number) {
  const normalized = parseAdminEmail(email);
  if (!normalized) {
    throw Object.assign(new Error("Enter a valid email"), { status: 400 });
  }
  if (roleForEmail(normalized) === "admin") {
    throw Object.assign(new Error("This email is already a bootstrap admin"), { status: 400 });
  }

  await query(
    `INSERT INTO admin_grants (email, granted_by)
     VALUES ($1, $2)
     ON CONFLICT (email) DO NOTHING`,
    [normalized, grantedBy ?? null],
  );

  const user = await query<{ id: number }>(
    "SELECT id FROM users WHERE lower(trim(email)) = $1",
    [normalized],
  );
  if (user.rows[0]) {
    await syncAdminRole(user.rows[0].id, normalized);
  }

  return normalized;
}

export async function revokeAdminGrant(email: string) {
  const normalized = parseAdminEmail(email);
  if (!normalized) {
    throw Object.assign(new Error("Enter a valid email"), { status: 400 });
  }
  if (roleForEmail(normalized) === "admin") {
    throw Object.assign(new Error("Bootstrap admins cannot be removed here"), { status: 400 });
  }

  await query("DELETE FROM admin_grants WHERE email = $1", [normalized]);
  await query(
    `UPDATE users
     SET is_admin = false,
         role = CASE WHEN is_teacher THEN 'teacher' ELSE 'user' END
     WHERE lower(trim(email)) = $1 AND is_admin = true`,
    [normalized],
  );
}
