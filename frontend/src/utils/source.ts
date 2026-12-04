export function safeSource(url: string | null | undefined) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" &&
      (parsed.hostname === "sec.gov" || parsed.hostname.endsWith(".sec.gov"))
      ? parsed.href
      : null;
  } catch {
    return null;
  }
}
