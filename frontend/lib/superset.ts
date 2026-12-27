/** Address of the optional Superset dashboard, or null when absent or not http(s). */
export function parseSupersetUrl(value: string | undefined): URL | null {
  if (!value || !URL.canParse(value)) {
    return null;
  }
  const url = new URL(value);
  return url.protocol === "https:" || url.protocol === "http:" ? url : null;
}
