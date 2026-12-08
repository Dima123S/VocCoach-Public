import type {
  AiStatus,
  AdminAnalytics,
  AdminOverview,
  AdminTeacher,
  AdminTeacherRoster,
  AdminUser,
  AuthUser,
  TeacherOverview,
  TeacherStudentVocabulary,
  TeacherStudentActivity,
  TeacherTopicPick,
  CefrLevel,
  Course,
  ExtractResult,
  ImportResult,
  ShareDeck,
  MistakeList,
  SuggestResult,
  Profile,
  Rating,
  Stats,
  Word,
  WordContext,
  WordInput,
} from "./types";

let profileId: number | null = null;

export function setProfileId(id: number | null) {
  profileId = id;
}

const REQUEST_MS = 20_000;

export function isApiNetworkError(error: unknown) {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  return (
    error.name === "TypeError" ||
    error.name === "AbortError" ||
    message === "load failed" ||
    message === "failed to fetch" ||
    message === "network" ||
    message.includes("networkerror") ||
    message.includes("network request failed") ||
    message.includes("aborted")
  );
}

async function request<T>(path: string, options?: RequestInit, attempt = 0): Promise<T> {
  const headers: Record<string, string> = {
    ...(options?.headers as Record<string, string> | undefined),
  };
  if (profileId) {
    headers["X-Profile-Id"] = String(profileId);
  }
  if (options?.body != null && options.body !== "" && !headers["Content-Type"] && !headers["content-type"]) {
    headers["Content-Type"] = "application/json";
  }

  const method = String(options?.method || "GET").toUpperCase();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_MS);

  try {
    const res = await fetch(`/api${path}`, {
      ...options,
      headers,
      credentials: "include",
      cache: "no-store",
      signal: controller.signal,
    });

    if (res.status === 204) {
      return undefined as T;
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || "Request failed");
    }
    return data as T;
  } catch (error) {
    if (attempt < 1 && method === "GET" && isApiNetworkError(error)) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      return request<T>(path, options, attempt + 1);
    }
    if (isApiNetworkError(error)) {
      throw new Error("NETWORK");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  me: () => request<{ user: AuthUser | null }>("/auth/me"),
  recordLanding: (attribution: { source: string; medium: string; campaign: string } | null) =>
    request<void>("/analytics/landing", {
      method: "POST",
      body: JSON.stringify({
        attribution: attribution
          ? {
              utm_source: attribution.source,
              utm_medium: attribution.medium,
              utm_campaign: attribution.campaign,
            }
          : {},
      }),
    }),
  trackEvent: (name: string, props?: Record<string, unknown>) =>
    request<void>("/analytics/event", {
      method: "POST",
      body: JSON.stringify({ name, props: props ?? {} }),
    }),
  register: (payload: {
    name: string;
    email: string;
    password: string;
    nativeLang?: string;
    attribution?: { source: string; medium: string; campaign: string } | null;
  }) =>
    request<{ user: AuthUser }>("/auth/register", {
      method: "POST",
      body: JSON.stringify({
        ...payload,
        attribution: payload.attribution
          ? {
              utm_source: payload.attribution.source,
              utm_medium: payload.attribution.medium,
              utm_campaign: payload.attribution.campaign,
            }
          : undefined,
      }),
    }),
  login: (payload: { email: string; password: string }) =>
    request<{ user: AuthUser }>("/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  logout: () => request<void>("/auth/logout", { method: "POST" }),
  updateAccount: (payload: {
    name: string;
    email?: string;
    currentPassword?: string;
    newPassword?: string;
  }) =>
    request<{ user: AuthUser }>("/auth/me", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteAccount: (payload: { currentPassword?: string; confirmEmail?: string }) =>
    request<void>("/auth/me", {
      method: "DELETE",
      body: JSON.stringify(payload),
    }),
  googleStatus: () => request<{ enabled: boolean }>("/auth/google/status"),
  getAdminOverview: () => request<AdminOverview>("/admin/overview"),
  searchAdminUsers: (q: string) =>
    request<{ users: AdminUser[] }>(`/admin/users${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`),
  setAdminUserRoles: (id: number, roles: { admin?: boolean; teacher?: boolean }) =>
    request<{ user: AdminUser }>(`/admin/users/${id}/roles`, {
      method: "PATCH",
      body: JSON.stringify(roles),
    }),
  getAdminTeachers: () => request<{ teachers: AdminTeacher[] }>("/admin/teachers"),
  getAdminTeacherStudents: (teacherId: number) =>
    request<AdminTeacherRoster>(`/admin/teachers/${teacherId}/students`),
  getAdminTeacherLinkableStudents: (teacherId: number, q = "") =>
    request<{ students: { id: number; email: string; name: string }[] }>(
      `/admin/teachers/${teacherId}/linkable-students${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`,
    ),
  addAdminTeacherStudent: (teacherId: number, payload: { studentId: number } | { email: string }) =>
    request<{ email: string; linked: boolean }>(`/admin/teachers/${teacherId}/students`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  removeAdminTeacherStudent: (teacherId: number, studentId: number) =>
    request<void>(`/admin/teachers/${teacherId}/students/${studentId}`, { method: "DELETE" }),
  revokeAdminTeacherInvite: (teacherId: number, email: string) =>
    request<void>(`/admin/teachers/${teacherId}/invites`, {
      method: "DELETE",
      body: JSON.stringify({ email }),
    }),
  grantAdminByEmail: (email: string) =>
    request<{ email: string }>("/admin/grants", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  revokeAdminGrant: (email: string) =>
    request<void>("/admin/grants", {
      method: "DELETE",
      body: JSON.stringify({ email }),
    }),
  getTeacherOverview: () => request<TeacherOverview>("/teacher/overview"),
  addTeacherStudent: (email: string) =>
    request<{ email: string; linked: boolean }>("/teacher/students", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  removeTeacherStudent: (studentId: number) =>
    request<void>(`/teacher/students/${studentId}`, { method: "DELETE" }),
  revokeTeacherInvite: (email: string) =>
    request<void>("/teacher/invites", {
      method: "DELETE",
      body: JSON.stringify({ email }),
    }),
  getTeacherStudentVocabulary: (studentId: number, profileId: number) =>
    request<TeacherStudentVocabulary>(
      `/teacher/students/${studentId}/vocabulary?profileId=${encodeURIComponent(String(profileId))}`,
    ),
  pickTeacherTopicWords: (studentId: number, profileId: number, topic: string) =>
    request<TeacherTopicPick>(`/teacher/students/${studentId}/vocabulary/pick-topic`, {
      method: "POST",
      body: JSON.stringify({ profileId, topic }),
    }),
  getTeacherStudentActivity: (studentId: number, days = 14) =>
    request<TeacherStudentActivity>(
      `/teacher/students/${studentId}/activity?days=${encodeURIComponent(String(days))}`,
    ),
  getAdminAnalytics: (days = 7, campaign = "") => {
    const params = new URLSearchParams({ days: String(days) });
    if (campaign.trim()) params.set("campaign", campaign.trim());
    return request<AdminAnalytics>(`/admin/analytics?${params.toString()}`);
  },
  getProfiles: () => request<Profile[]>("/profiles"),
  createProfile: (payload: {
    name: string;
    level: CefrLevel;
    avatar?: string;
    courseCode?: string;
    nativeLang?: string;
    dailyGoal?: number;
  }) => request<Profile>("/profiles", { method: "POST", body: JSON.stringify(payload) }),
  updateProfile: (
    id: number,
    payload: {
      name: string;
      level: CefrLevel;
      avatar?: string;
      nativeLang?: string;
      dailyGoal?: number;
      courseCode?: string;
    },
  ) => request<Profile>(`/profiles/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteProfile: (id: number) => request<void>(`/profiles/${id}`, { method: "DELETE" }),
  getCourses: () => request<Course[]>("/courses"),
  startCourse: (code: string) =>
    request<Course[]>(`/courses/${code}/start`, { method: "POST" }),
  getWords: () => request<Word[]>("/words"),
  getWord: (id: string) => request<Word>(`/words/${id}`),
  getStats: () => request<Stats>("/words/stats"),
  getDueWords: () => request<Word[]>("/words/due"),
  getWeakWords: () => request<Word[]>("/words/weak"),
  getMistakes: () => request<MistakeList>("/words/mistakes"),
  clearMistakes: (id: number) => request<void>(`/words/${id}/mistakes`, { method: "DELETE" }),
  getAiStatus: () => request<AiStatus>("/words/ai"),
  extractWords: (text: string) =>
    request<ExtractResult>("/words/extract", {
      method: "POST",
      body: JSON.stringify({ text }),
    }),
  suggestWords: (payload: { level?: CefrLevel; topic?: string }) =>
    request<SuggestResult>("/words/suggest", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  enrichWord: (payload: { word: string; level?: CefrLevel }) =>
    request<WordContext>("/words/enrich", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  createWord: (payload: WordInput) =>
    request<Word>("/words", { method: "POST", body: JSON.stringify(payload) }),
  importWords: (words: WordInput[]) =>
    request<ImportResult>("/words/import", {
      method: "POST",
      body: JSON.stringify({ words }),
    }),
  createShare: (rotate = false) =>
    request<{ token: string }>("/shares", {
      method: "POST",
      body: JSON.stringify({ rotate }),
    }),
  getShare: (token: string) => request<ShareDeck>(`/shares/${token}`),
  copyShare: (token: string, words?: string[]) =>
    request<ImportResult>(`/shares/${token}/copy`, {
      method: "POST",
      body: JSON.stringify(words ? { words } : {}),
    }),
  revokeShare: () => request<void>("/shares", { method: "DELETE" }),
  updateWord: (id: number, payload: WordInput) =>
    request<Word>(`/words/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteWord: (id: number) => request<void>(`/words/${id}`, { method: "DELETE" }),
  reviewWord: (
    id: number,
    rating: Rating,
    extra?: {
      answer?: string;
      correct?: boolean;
      exerciseType?: string;
      prompt?: string;
      contextId?: number;
    },
  ) =>
    request<Word>(`/words/${id}/review`, {
      method: "POST",
      body: JSON.stringify({ rating, ...extra }),
    }),
};
