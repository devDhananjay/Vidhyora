export function appointmentTime(value: string | Date) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
  }).format(new Date(value)) + " IST";
}

export function parseAppointmentTime(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:(?:00|30)$/.test(value)) return null;
  const timestamp = Date.parse(`${value}:00+05:30`);
  if (!Number.isFinite(timestamp)) return null;
  if (new Date(timestamp + 330 * 60_000).toISOString().slice(0, 16) !== value) return null;
  return new Date(timestamp);
}

export function safeMeetingLink(value: string) {
  if (value.length > 500) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.port || url.username || url.password || url.hash) return null;
    if (url.hostname === "meet.google.com" && /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}\/?$/i.test(url.pathname)) return url.href;
    if ((url.hostname === "zoom.us" || url.hostname.endsWith(".zoom.us")) && /^\/j\/\d{9,11}\/?$/.test(url.pathname)) {
      return url.href;
    }
  } catch {
    return null;
  }
  return null;
}
