import { useEffect, useState } from 'react'
import './App.css'

// Fetch a URL from our API and return the JSON. Throws if Django answers with an error.
async function getJson(url) {
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`)
  }
  return response.json()
}

// A row of bars, one per recent check: green = up, red = down. Oldest on the left.
function Timeline({ siteId }) {
  const [checks, setChecks] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    getJson(`/api/sites/${siteId}/checks/`)
      // The API sends newest first; reverse so time runs left → right.
      .then((data) => setChecks([...data.results].reverse()))
      .catch((err) => setError(err.message))
  }, [siteId])

  if (error) return <p className="muted">Could not load history ({error})</p>
  if (!checks) return <p className="muted">Loading history…</p>
  if (checks.length === 0) return null

  return (
    <div className="timeline" aria-label={`Last ${checks.length} checks`}>
      {checks.map((check) => (
        <span
          key={check.id}
          className={`bar ${check.is_up ? 'bar-up' : 'bar-down'}`}
          // title shows as a tooltip when you hover the bar.
          title={`${new Date(check.checked_at).toLocaleString()}: ${
            check.is_up ? `UP, ${check.response_time_ms} ms` : `DOWN, ${check.error}`
          }`}
        />
      ))}
    </div>
  )
}

// One card: the current state of one site.
function StatusCard({ site }) {
  const [status, setStatus] = useState(null) // the /status/ answer, once it arrives
  const [error, setError] = useState(null)

  // Runs once when the card appears (and again if the site id changes).
  useEffect(() => {
    getJson(`/api/sites/${site.id}/status/`)
      .then(setStatus)
      .catch((err) => setError(err.message))
  }, [site.id])

  if (error) return <div className="card">{site.name}: could not load status ({error})</div>
  if (!status) return <div className="card">{site.name}: loading…</div>

  const latest = status.latest // null if the site has never been checked
  return (
    <div className="card">
      <h2>{site.name}</h2>
      <a href={site.url}>{site.url}</a>
      {latest ? (
        <>
          <p className={latest.is_up ? 'up' : 'down'}>{latest.is_up ? '🟢 UP' : '🔴 DOWN'}</p>
          <p>
            {latest.is_up
              ? `${latest.status_code} · ${latest.response_time_ms} ms`
              : latest.error}
          </p>
          <p className="muted">Checked {new Date(latest.checked_at).toLocaleString()}</p>
        </>
      ) : (
        <p className="muted">No checks yet</p>
      )}
      <p>
        Uptime ({status.days} day): {status.uptime_percent ?? '–'}
        {status.uptime_percent !== null && '%'}
      </p>
      <Timeline siteId={site.id} />
    </div>
  )
}

export default function App() {
  const [sites, setSites] = useState([])
  const [error, setError] = useState(null)

  useEffect(() => {
    getJson('/api/sites/')
      .then((data) => setSites(data.results)) // the list is paginated: sites are in "results"
      .catch((err) => setError(err.message))
  }, [])

  return (
    <main>
      <h1>Uptime Monitor</h1>
      {error && <p className="down">Could not reach the API ({error}). Is Django running?</p>}
      {sites.map((site) => (
        <StatusCard key={site.id} site={site} />
      ))}
    </main>
  )
}
