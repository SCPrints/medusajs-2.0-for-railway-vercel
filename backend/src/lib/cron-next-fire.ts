/**
 * One cron field as the sorted numbers it matches, "*" for every value, or
 * null when it can't be read. Reads lists (0,30), ranges (1-5) and steps
 * (*\/15, 0-30/10): the cron list used to read all of those as "*", so
 * "every 15 minutes" showed the next minute and "weekdays" included Sunday.
 */
const parseField = (field: string, min: number, max: number): number[] | "*" | null => {
  if (field === "*") return "*"
  const out = new Set<number>()
  for (const part of field.split(",")) {
    const m = part.match(/^(\*|\d+(?:-\d+)?)(?:\/(\d+))?$/)
    if (!m) return null
    const step = m[2] ? Number(m[2]) : 1
    const [lo, hiRaw] = m[1] === "*" ? [min, max] : m[1].split("-").map(Number)
    const hi = hiRaw ?? (m[2] ? max : lo)
    if (step < 1 || lo < min || hi > max || lo > hi) return null
    for (let n = lo; n <= hi; n += step) out.add(n)
  }
  return [...out].sort((a, b) => a - b)
}

/**
 * Next fire time of a 5-field UTC cron expression, or null when a field can't
 * be read (better no time than a wrong one).
 * shortcut: day-of-month and day-of-week are ANDed (cron ORs them when both
 * are set); no job sets both. Month and day names aren't read.
 */
export const nextFireUtc = (expr: string, from: Date = new Date()): Date | null => {
  const parts = expr.trim().split(/\s+/)
  if (parts.length !== 5) return null
  const mins = parseField(parts[0], 0, 59)
  const hours = parseField(parts[1], 0, 23)
  const days = parseField(parts[2], 1, 31)
  const months = parseField(parts[3], 1, 12)
  const dowRaw = parseField(parts[4], 0, 7)
  if (!mins || !hours || !days || !months || !dowRaw) return null
  const dows = dowRaw === "*" ? "*" : dowRaw.map((d) => d % 7) // 7 is Sunday too

  // Search up to 366 days forward.
  for (let dayOffset = 0; dayOffset < 366; dayOffset++) {
    const candidateDay = new Date(from.getTime() + dayOffset * 86_400_000)
    const cy = candidateDay.getUTCFullYear()
    const cm = candidateDay.getUTCMonth() + 1
    const cd = candidateDay.getUTCDate()
    if (months !== "*" && !months.includes(cm)) continue
    if (days !== "*" && !days.includes(cd)) continue
    if (dows !== "*" && !dows.includes(candidateDay.getUTCDay())) continue
    const hourList = hours === "*" ? Array.from({ length: 24 }, (_, h) => h) : hours
    const minList = mins === "*" ? Array.from({ length: 60 }, (_, m) => m) : mins
    for (const h of hourList) {
      for (const m of minList) {
        const ms = Date.UTC(cy, cm - 1, cd, h, m, 0)
        if (ms > from.getTime()) return new Date(ms)
      }
    }
  }
  return null
}
