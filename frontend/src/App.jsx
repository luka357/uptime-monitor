import { useState } from 'react'
import './App.css'
import Heartbeat from './Heartbeat.jsx'
import { useJson, useNow, useTick } from './hooks.js'

const REFRESH_MS = 30 * 1000 // reload data every 30 s
const STALE_MS = 15 * 60 * 1000 // no check for 15 min (3 missed cron runs) = "no signal"

const RANGES = [
  { days: 1, label: '24h' },
  { days: 7, label: '7d' },
  { days: 30, label: '30d' },
]

// "12 s ago", "3 min ago", "5 h ago", "2 d ago"
function formatAgo(ms) {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s} s ago`
  const min = Math.floor(s / 60)
  if (min < 60) return `${min} min ago`
  const h = Math.floor(min / 60)
  if (h < 48) return `${h} h ago`
  return `${Math.floor(h / 24)} d ago`
}

// The live line under the site name: dot + UP/DOWN + details + "checked X ago".
function StatusLine({ latest }) {
  const now = useNow(1000) // re-render every second so "X ago" counts up

  if (!latest) return <p className="status-line muted">No checks yet</p>

  const age = now - new Date(latest.checked_at).getTime()
  const fresh = age < STALE_MS
  // Pulse only while the data is fresh: a page that looks alive must really be alive.
  const dotClass = !fresh ? 'dot dot-stale' : latest.is_up ? 'dot dot-up pulse' : 'dot dot-down pulse'

  return (
    <p className="status-line">
      <span className={dotClass} aria-hidden="true" />
      {!fresh ? (
        <span className="muted">No signal</span>
      ) : latest.is_up ? (
        <span className="up">UP</span>
      ) : (
        <span className="down">DOWN</span>
      )}
      <span className="mono muted">
        {latest.is_up ? `${latest.status_code} · ${latest.response_time_ms} ms` : latest.error}
      </span>
      <span className="mono muted">checked {formatAgo(age)}</span>
    </p>
  )
}

// 24h / 7d / 30d buttons.
function RangeToggle({ value, onChange }) {
  return (
    <div className="range" role="group" aria-label="Time range">
      {RANGES.map((r) => (
        <button key={r.days} aria-pressed={value === r.days} onClick={() => onChange(r.days)}>
          {r.label}
        </button>
      ))}
    </div>
  )
}

// One card: live status, uptime % and the heartbeat for the chosen range.
function StatusCard({ site, refresh }) {
  const [days, setDays] = useState(1)
  const status = useJson(`/api/sites/${site.id}/status/?days=${days}`, refresh)
  const history = useJson(`/api/sites/${site.id}/history/?days=${days}`, refresh)
  const rangeLabel = RANGES.find((r) => r.days === days).label

  return (
    <section className="card">
      <header className="card-head">
        <div>
          <h2>{site.name}</h2>
          <a href={site.url}>{site.url}</a>
        </div>
        <RangeToggle value={days} onChange={setDays} />
      </header>

      {status.data ? (
        <>
          <StatusLine latest={status.data.latest} />
          <p className="uptime">
            <span className="mono">{status.data.uptime_percent ?? '–'}{status.data.uptime_percent !== null && '%'}</span>
            <span className="muted"> uptime · {rangeLabel}</span>
          </p>
        </>
      ) : (
        <p className="muted">{status.error ? `Could not load status (${status.error})` : 'Loading…'}</p>
      )}

      {history.data ? (
        <Heartbeat
          points={history.data.points}
          bucket={history.data.bucket}
          days={history.data.days}
          end={history.data.loadedAt}
        />
      ) : (
        <p className="muted">{history.error ? `Could not load history (${history.error})` : 'Loading history…'}</p>
      )}
    </section>
  )
}

export default function App() {
  const refresh = useTick(REFRESH_MS) // changes every 30 s, which makes every useJson reload
  const sites = useJson('/api/sites/', refresh)

  return (
    <main>
      <h1>Uptime Monitor</h1>
      {sites.error && !sites.data && (
        <p className="down">Could not reach the API ({sites.error}). Is Django running?</p>
      )}
      {sites.data?.results.map((site) => (
        <StatusCard key={site.id} site={site} refresh={refresh} />
      ))}
    </main>
  )
}
