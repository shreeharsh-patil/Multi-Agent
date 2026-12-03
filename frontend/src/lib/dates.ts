/** The API sends UTC times without a zone, which browsers would read as local. */
export function parseServerDate(value?: string | null): Date | null {
  if (!value) return null
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)
  const date = new Date(hasZone || !value.includes('T') ? value : `${value}Z`)
  return Number.isNaN(date.getTime()) ? null : date
}

export function relativeTime(value?: string | null): string {
  const parsed = parseServerDate(value)
  if (!parsed) return ''
  const minutes = Math.max(0, Math.floor((Date.now() - parsed.getTime()) / 60_000))
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`
  const sameYear = parsed.getFullYear() === new Date().getFullYear()
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) }).format(parsed)
}
