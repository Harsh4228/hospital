// Dates in the hospital's time zone. Times are stored in UTC; "today", a day's range and a
// clock time like 09:30 mean the hospital's local time.

// Today's date where the hospital is, as YYYY-MM-DD.
export function todayIn(timezone: string, at = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

// Minutes the zone is ahead of UTC at that instant (330 for India).
function offsetMinutes(timezone: string, at: Date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60_000);
}

// The UTC instant of a local date and time (YYYY-MM-DD, HH:MM) in the zone.
export function zonedTime(timezone: string, day: string, time = '00:00') {
  const naive = new Date(`${day}T${time}:00Z`);
  // Two passes settle the offset on days the clocks change.
  let at = new Date(naive.getTime() - offsetMinutes(timezone, naive) * 60_000);
  at = new Date(naive.getTime() - offsetMinutes(timezone, at) * 60_000);
  return at;
}

// [start, end) of a local day, as UTC instants.
export function dayRangeIn(timezone: string, day: string) {
  const next = new Date(`${day}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return { start: zonedTime(timezone, day), end: zonedTime(timezone, next.toISOString().slice(0, 10)) };
}

// The local date and HH:MM of an instant in the zone.
export function localParts(timezone: string, at: Date) {
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).format(at);
  return { day: todayIn(timezone, at), time };
}
