import { useEffect, useState } from 'react'

// Fetch a URL from our API and return the JSON. Throws if Django answers with an error.
export async function getJson(url) {
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`)
  }
  return response.json()
}

// A number that goes up by 1 every `ms` milliseconds.
// Put it in an effect's dependency list to re-run that effect on a timer.
export function useTick(ms) {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), ms)
    return () => clearInterval(id) // stop this timer when the component goes away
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

// Load JSON from `url`, and again whenever `url` or `refresh` changes.
// Returns { data, error }. data also gets loadedAt: the time (ms) the answer arrived.
// While a refresh is loading, the last good data stays, so the page doesn't flash "loading…".
export function useJson(url, refresh) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    // If url changes before this answer arrives (e.g. a quick click from 7d to 30d),
    // the cleanup below sets ignore, so a late, outdated answer can't overwrite newer data.
    let ignore = false
    getJson(url)
      .then((json) => {
        if (ignore) return
        setData({ ...json, loadedAt: Date.now() })
        setError(null)
      })
      .catch((err) => {
        if (!ignore) setError(err.message)
      })
    return () => {
      ignore = true
    }
  }, [url, refresh])

  return { data, error }
}
