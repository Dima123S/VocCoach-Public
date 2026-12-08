export function safeNext(value: string | null) {
  if (!value) return "";
  return /^\/share\/[a-f0-9]{32}$/i.test(value) ? value : "";
}
