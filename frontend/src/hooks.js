import { useEffect, useState } from 'react'

// Fetch a URL from our API and return the JSON. Throws if Django answers with an error.
export async function getJson(url) {
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`)
  }
  return response.json()
}

// Send data to our API and return the JSON answer. If Django refuses, the error's `answer` says why.
export async function sendJson(url, data = {}, method = 'POST') {
  // Django gave us this cookie. Sending its value back proves that the request comes from our own page:
  // other websites can't read our cookies.
  const token = document.cookie.match(/(?:^|; )csrftoken=([^;]+)/)?.[1] ?? ''
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-CSRFToken': token },
    body: JSON.stringify(data),
  })
  if (response.status === 204) return null // done, and nothing to tell
  const answer = await response.json().catch(() => null) // null: not JSON, for example a crash page
  if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { answer })
  return answer
}

// Who is logged in: [user, setUser]. user is null until we know, then { username, github, github_connected }:
// username is null for nobody, github says if people can log in with GitHub here.
export function useUser() {
  const [user, setUser] = useState(null)
  useEffect(() => {
    let ignore = false
    getJson('/api/auth/me/')
      .then((answer) => !ignore && setUser(answer))
      .catch(() => {}) // the page works without accounts too
    return () => {
      ignore = true
    }
  }, [])
  return [user, setUser]
}

// A number that goes up by 1 every `ms` milliseconds, but only while the tab is visible.
// Put it in an effect's dependency list to re-run that effect on a timer.
// A hidden tab asks for nothing, so a forgotten one doesn't keep the free database awake.
export function useRefresh(ms) {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let last = Date.now()
    function refreshIfDue() {
      if (document.hidden || Date.now() - last < ms) return
      last = Date.now()
      setTick((t) => t + 1)
    }
    const id = setInterval(refreshIfDue, 1000)
    document.addEventListener('visibilitychange', refreshIfDue) // back in the tab: don't wait
    return () => {
      // stop when the component goes away
      clearInterval(id)
      document.removeEventListener('visibilitychange', refreshIfDue)
    }
  }, [ms])
  return tick
}

// The current time, updated every `ms` milliseconds (for text like "checked 12 s ago").
export function useNow(ms) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

// Load every site with its status and history: { days, loadedAt, sites: [{ ...site, status, history }] }
async function loadDashboard(days) {
  const { results } = await getJson('/api/sites/')
  // Promise.all sends the requests at the same time instead of one after another.
  const sites = await Promise.all(
    results.map(async (site) => {
      const [status, history] = await Promise.all([
        getJson(`/api/sites/${site.id}/status/?days=${days}`),
        getJson(`/api/sites/${site.id}/history/?days=${days}`),
      ])
      return { ...site, status, history }
    }),
  )
  return { days, sites, loadedAt: Date.now() }
}

// Everything the page shows, loaded again whenever `days` or `refresh` changes.
// Returns { data, error }. While new data loads, the last good data stays on screen,
// so the page doesn't flash "loading…".
export function useDashboard(days, refresh) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    // If days changes before this answer arrives (e.g. a quick click from 7d to 30d),
    // the cleanup below sets ignore, so a late, outdated answer can't overwrite newer data.
    let ignore = false
    loadDashboard(days)
      .then((loaded) => {
        if (ignore) return
        setData(loaded)
        setError(null)
      })
      .catch((err) => {
        if (!ignore) setError(err.message)
      })
    return () => {
      ignore = true
    }
  }, [days, refresh])

  return { data, error }
}
