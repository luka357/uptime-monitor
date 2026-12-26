import { useEffect, useRef } from 'react'
import { BAR_COUNT, createCoreScene, LINE_SAMPLES } from './coreScene.js'
import { DAY_MS, historyStart, intoSlots, newestSlot, sampleLine, slowestMs } from './history.js'

// The bridge between React and the 3D scene. React decides WHAT to show (site, state, checks);
// coreScene.js decides HOW it looks and moves, 60 times per second, without re-rendering React.
export default function PulseCore({ site, state, loadedAt }) {
  const boxRef = useRef(null)
  const oldestRef = useRef(null)
  const nowRef = useRef(null)
  const sceneRef = useRef(null)
  const latestRef = useRef(null) // what to show, for when the scene is ready later than the data
  const { id, history, status } = site
  const start = historyStart(site, loadedAt)
  const isNew = start > loadedAt - history.days * DAY_MS // added not long ago: it begins at its first check

  // Build the scene once, and clean it up when the component goes away.
  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    // Wait for the next frame, so the words are on screen first. It also skips the extra mount that
    // React's StrictMode does during development: that one is cancelled before it builds anything.
    const frame = requestAnimationFrame(() => {
      try {
        sceneRef.current = createCoreScene(boxRef.current, { oldest: oldestRef.current, now: nowRef.current }, still)
        sceneRef.current.show(latestRef.current)
      } catch (err) {
        console.warn('No 3D on this device, showing the page without it.', err)
      }
    })
    return () => {
      cancelAnimationFrame(frame)
      sceneRef.current?.destroy()
      sceneRef.current = null
    }
  }, [])

  // Tell the scene when the data or the state changes.
  useEffect(() => {
    latestRef.current = {
      key: `${id}-${history.days}`,
      state,
      checkId: status.latest?.id ?? null, // a new number = a new check has arrived
      newest: newestSlot(history.points, start, loadedAt, BAR_COUNT),
      slots: intoSlots(history.points, history.bucket, start, loadedAt, BAR_COUNT),
      lineMs: sampleLine(history.points, history.bucket, start, loadedAt, LINE_SAMPLES),
      slowest: slowestMs(history.points),
      responseMs: status.latest?.response_time_ms,
    }
    sceneRef.current?.show(latestRef.current)
  }, [id, state, history, status, start, loadedAt])

  return (
    <div className="core" ref={boxRef} aria-hidden="true">
      <span className="core-label" ref={oldestRef}>{isNew ? 'first check' : history.days === 1 ? '24 h ago' : `${history.days} days ago`}</span>
      <span className="core-label" ref={nowRef}>now</span>
    </div>
  )
}
