// Display helpers. Dates follow the design system: "21 Oct 2026", 24h "09:41" in the staff app,
// shown in the hospital's time zone (the API stores UTC).

export function formatMoney(minor: number, currency = "INR") {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(minor / 100);
}

// "300.00" or "300" -> 30000. Returns null for anything that is not a valid amount.
export function parseMoneyToMinor(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, fraction = ""] = trimmed.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function minorToInput(minor: number) {
  return (minor / 100).toFixed(2);
}

// 1800 -> "18%", 250 -> "2.5%"
export function formatRate(basisPoints: number) {
  return `${(basisPoints / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}%`;
}

export function formatDate(iso: string | null | undefined, timeZone?: string) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone }).format(new Date(iso));
}

export function formatDateTime(iso: string | null | undefined, timeZone?: string) {
  if (!iso) return "—";
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone }).format(date);
  const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone }).format(date);
  return `${day} ${time}`;
}

// "14:05" -> "2:05 pm". The patient-facing pages use 12-hour times; the staff app uses 24-hour.
export function formatClock12(time: string) {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "am" : "pm"}`;
}

export function formatDateTime12(iso: string | null | undefined, timeZone?: string) {
  if (!iso) return "—";
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone }).format(date);
  const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }).format(date);
  return `${day} ${formatClock12(time)}`;
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

// Age from a date of birth ("YYYY-MM-DD"): "42 y", "8 mo" under 2 years, "12 d" under a month.
export function formatAge(dateOfBirth: string, today = new Date()) {
  const dob = new Date(`${dateOfBirth}T00:00:00`);
  let months = (today.getFullYear() - dob.getFullYear()) * 12 + (today.getMonth() - dob.getMonth());
  if (today.getDate() < dob.getDate()) months -= 1;
  if (months >= 24) return `${Math.floor(months / 12)} y`;
  if (months >= 1) return `${months} mo`;
  const days = Math.max(0, Math.floor((today.getTime() - dob.getTime()) / 86_400_000));
  return `${days} d`;
}

// "9876543210" -> "98765 43210"; landlines and others are left as stored.
export function formatPhone(phone: string | null | undefined) {
  if (!phone) return "—";
  return /^[6-9]\d{9}$/.test(phone) ? `${phone.slice(0, 5)} ${phone.slice(5)}` : phone;
}

export function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// "YYYY-MM-DD" in the given time zone (the hospital's), for date inputs and comparisons.
export function todayIn(timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

// A date-only value ("YYYY-MM-DD") shown as "14 Mar 1984", without time zone shifts.
export function formatDay(day: string | null | undefined) {
  if (!day) return "—";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
}

// "Chrome on Windows" from a browser's user-agent string, for session lists.
export function describeDevice(userAgent: string | null | undefined) {
  if (!userAgent) return "Unknown device";
  const ua = userAgent;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : null;
  const os = /Android/.test(ua)
    ? "Android"
    : /iPhone|iPad/.test(ua)
      ? "iPhone / iPad"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac OS X/.test(ua)
          ? "Mac"
          : /Linux/.test(ua)
            ? "Linux"
            : null;
  if (browser && os) return `${browser} on ${os}`;
  return browser ?? os ?? ua.slice(0, 40);
}
