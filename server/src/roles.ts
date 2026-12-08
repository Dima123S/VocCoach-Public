export type UserRole = "user" | "teacher" | "admin";

export const BOOTSTRAP_ADMIN_EMAILS = ["anton.sytnyk@gmail.com"];

export const BOOTSTRAP_TEACHER_EMAILS: string[] = [];

export function isBootstrapTeacher(email: string) {
  return BOOTSTRAP_TEACHER_EMAILS.includes(normalizeRoleEmail(email));
}

export function normalizeRoleEmail(email: string) {
  return email.trim().toLowerCase();
}

export function roleForEmail(email: string): UserRole {
  return BOOTSTRAP_ADMIN_EMAILS.includes(normalizeRoleEmail(email)) ? "admin" : "user";
}

export function parseRole(value: unknown): UserRole {
  if (value === "admin") return "admin";
  if (value === "teacher") return "teacher";
  return "user";
}

export function parseRoleAssignment(value: unknown): UserRole {
  return parseRole(value);
}

export function roleChangeError(
  actingUserId: number,
  targetUserId: number,
  nextRole: UserRole,
  adminCount: number,
): string | null {
  if (nextRole === "user" && targetUserId === actingUserId) {
    return "You cannot remove your own admin access";
  }
  if (nextRole === "user" && adminCount <= 1) {
    return "At least one admin is required";
  }
  return null;
}
