export const COURSE_OPTIONS = [
  { code: "en", name: "English", nativeName: "English", flag: "🇬🇧" },
  { code: "pl", name: "Polish", nativeName: "Polski", flag: "🇵🇱" },
] as const;

export type CourseCode = (typeof COURSE_OPTIONS)[number]["code"];

export function courseLanguage(code?: string) {
  return code === "pl" ? "Polish" : "English";
}
