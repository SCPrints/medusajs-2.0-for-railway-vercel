export const fmtDate = (iso: string | null | undefined) => {
  if (!iso) return "—"
  const t = Date.parse(iso)
  return Number.isFinite(t) ? new Date(t).toLocaleDateString() : "—"
}

export const fmtDateTime = (iso: string | null | undefined) => {
  if (!iso) return "—"
  const t = Date.parse(iso)
  return Number.isFinite(t) ? new Date(t).toLocaleString() : "—"
}
