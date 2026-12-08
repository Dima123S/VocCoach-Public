import { parseRole, type UserRole } from "./roles.js";

export type UserRoleFlags = {
  isAdmin: boolean;
  isTeacher: boolean;
};

export function userRoleFlags(row: {
  is_admin?: unknown;
  is_teacher?: unknown;
  role?: unknown;
}): UserRoleFlags {
  if (row.is_admin !== undefined && row.is_admin !== null) {
    return {
      isAdmin: Boolean(row.is_admin),
      isTeacher: Boolean(row.is_teacher),
    };
  }
  const legacy = parseRole(row.role);
  return {
    isAdmin: legacy === "admin",
    isTeacher: legacy === "teacher",
  };
}

export function legacyRoleColumn(flags: UserRoleFlags): UserRole {
  if (flags.isAdmin) return "admin";
  if (flags.isTeacher) return "teacher";
  return "user";
}

export function adminRoleChangeError(
  actingUserId: number,
  targetUserId: number,
  nextIsAdmin: boolean,
  currentIsAdmin: boolean,
  adminCount: number,
): string | null {
  if (currentIsAdmin && !nextIsAdmin && targetUserId === actingUserId) {
    return "You cannot remove your own admin access";
  }
  if (currentIsAdmin && !nextIsAdmin && adminCount <= 1) {
    return "At least one admin is required";
  }
  return null;
}
