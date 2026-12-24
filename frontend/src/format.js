// "12 s ago", "3 min ago", "5 h ago", "2 d ago"
export function formatAgo(ms) {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s} s ago`
  const min = Math.floor(s / 60)
  if (min < 60) return `${min} min ago`
  const h = Math.floor(min / 60)
  if (h < 48) return `${h} h ago`
  return `${Math.floor(h / 24)} d ago`
}

// "14:05", in the visitor's own time zone
export const formatTime = (time) =>
  new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

// "Dec 23"
export const formatDate = (time) => new Date(time).toLocaleDateString([], { month: 'short', day: 'numeric' })

export const formatMs = (ms) => (ms === null || ms === undefined ? '–' : `${ms} ms`)
export const formatPercent = (percent) => (percent === null ? '–' : `${percent}%`)

// The address without "https://" and the trailing slash: easier to read.
export const formatUrl = (url) => url.replace(/^https?:\/\//, '').replace(/\/$/, '')
