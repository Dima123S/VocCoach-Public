import { query } from "./db.js";
import { normalizeRoleEmail } from "./roles.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseStudentEmail(value: unknown) {
  const email = normalizeRoleEmail(String(value ?? ""));
  if (!EMAIL_RE.test(email)) return "";
  return email;
}

async function linkTeacherToStudent(teacherUserId: number, studentUserId: number) {
  await query(
    `INSERT INTO teacher_student_links (teacher_user_id, student_user_id)
     VALUES ($1, $2)
     ON CONFLICT (teacher_user_id, student_user_id) DO NOTHING`,
    [teacherUserId, studentUserId],
  );
}

export async function syncTeacherLinksForStudent(userId: number, email: string) {
  const normalized = normalizeRoleEmail(email);
  const invites = await query<{ teacher_user_id: number }>(
    "SELECT DISTINCT teacher_user_id FROM teacher_student_invites WHERE email = $1",
    [normalized],
  );
  for (const row of invites.rows) {
    if (row.teacher_user_id === userId) continue;
    await linkTeacherToStudent(row.teacher_user_id, userId);
  }
  if (invites.rows.length) {
    await query("DELETE FROM teacher_student_invites WHERE email = $1", [normalized]);
  }
}

export async function linkStudentByUserId(teacherUserId: number, studentUserId: number) {
  if (!Number.isFinite(studentUserId) || studentUserId < 1) {
    throw Object.assign(new Error("Invalid student"), { status: 400 });
  }
  if (studentUserId === teacherUserId) {
    throw Object.assign(new Error("You cannot add yourself as a student"), { status: 400 });
  }
  const student = await query<{ id: number; email: string }>(
    "SELECT id, email FROM users WHERE id = $1",
    [studentUserId],
  );
  const row = student.rows[0];
  if (!row) {
    throw Object.assign(new Error("User not found"), { status: 404 });
  }
  await linkTeacherToStudent(teacherUserId, row.id);
  await query("DELETE FROM teacher_student_invites WHERE teacher_user_id = $1 AND email = $2", [
    teacherUserId,
    normalizeRoleEmail(row.email),
  ]);
  return { email: normalizeRoleEmail(row.email), linked: true as const };
}

export async function addStudentByEmail(teacherUserId: number, rawEmail: unknown) {
  const email = parseStudentEmail(rawEmail);
  if (!email) {
    throw Object.assign(new Error("Enter a valid email"), { status: 400 });
  }

  const teacher = await query<{ email: string }>("SELECT email FROM users WHERE id = $1", [teacherUserId]);
  if (normalizeRoleEmail(teacher.rows[0]?.email ?? "") === email) {
    throw Object.assign(new Error("You cannot add yourself as a student"), { status: 400 });
  }

  const student = await query<{ id: number }>(
    "SELECT id FROM users WHERE lower(trim(email)) = $1",
    [email],
  );
  const row = student.rows[0];
  if (row) {
    if (row.id === teacherUserId) {
      throw Object.assign(new Error("You cannot add yourself as a student"), { status: 400 });
    }
    await linkTeacherToStudent(teacherUserId, row.id);
    await query("DELETE FROM teacher_student_invites WHERE teacher_user_id = $1 AND email = $2", [
      teacherUserId,
      email,
    ]);
    return { email, linked: true as const };
  }

  await query(
    `INSERT INTO teacher_student_invites (teacher_user_id, email)
     VALUES ($1, $2)
     ON CONFLICT (teacher_user_id, email) DO NOTHING`,
    [teacherUserId, email],
  );
  return { email, linked: false as const };
}

export async function removeStudentLink(teacherUserId: number, studentUserId: number) {
  await query(
    "DELETE FROM teacher_student_links WHERE teacher_user_id = $1 AND student_user_id = $2",
    [teacherUserId, studentUserId],
  );
  await query(
    `DELETE FROM teacher_student_invites
     WHERE teacher_user_id = $1
       AND email IN (SELECT lower(trim(email)) FROM users WHERE id = $2)`,
    [teacherUserId, studentUserId],
  );
}

export async function revokeStudentInvite(teacherUserId: number, rawEmail: unknown) {
  const email = parseStudentEmail(rawEmail);
  if (!email) {
    throw Object.assign(new Error("Enter a valid email"), { status: 400 });
  }
  await query("DELETE FROM teacher_student_invites WHERE teacher_user_id = $1 AND email = $2", [
    teacherUserId,
    email,
  ]);
}

export async function studentOnRoster(teacherUserId: number, studentUserId: number) {
  const found = await query<{ ok: number }>(
    `SELECT 1 AS ok FROM teacher_student_links
     WHERE teacher_user_id = $1 AND student_user_id = $2`,
    [teacherUserId, studentUserId],
  );
  return Boolean(found.rows[0]);
}
