const apiBase = (import.meta.env.VITE_NAVIGATE_API_URL || "").trim();

export const isPlaceholderApi = (value: string) =>
  !value || /your-worker|replace-me|example\.(com|workers\.dev)/i.test(value);

export const config = {
  apiBase,
  buildVersion: import.meta.env.VITE_BUILD_VERSION || "2.0.0-dev",
  noticeVersion: import.meta.env.VITE_NOTICE_VERSION || "2026-08-03",
  apiIsPlaceholder: isPlaceholderApi(apiBase),
  storageKey: "navigate-design-studio:v2:journey",
  maxPendingRequests: 100,
} as const;
