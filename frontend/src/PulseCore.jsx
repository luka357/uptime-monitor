import { useEffect, useRef } from 'react'
import { BAR_COUNT, createCoreScene, LINE_SAMPLES } from './coreScene.js'
import { DAY_MS, intoSlots, sampleLine, slowestMs } from './history.js'

// The bridge between React and the 3D scene. React decides WHAT to show (site, state, checks);
// coreScene.js decides HOW it looks and moves, 60 times per second, without re-rendering React.
export default function PulseCore({ site, state, loadedAt }) {
  const boxRef = useRef(null)
  const oldestRef = useRef(null)
  const nowRef = useRef(null)
  const sceneRef = useRef(null)
  const { id, history, status } = site

  // Build the scene once, and clean it up when the component goes away.
  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    try {
      sceneRef.current = createCoreScene(boxRef.current, { oldest: oldestRef.current, now: nowRef.current }, still)
    } catch (err) {
      console.warn('No 3D on this device, showing the page without it.', err)
    }
    return () => {
      sceneRef.current?.destroy()
      sceneRef.current = null
    }
  }, [])

  // Tell the scene when the data or the state changes. This effect runs after the one above.
  useEffect(() => {
    const start = loadedAt - history.days * DAY_MS
    sceneRef.current?.show({
      key: `${id}-${history.days}`,
      state,
      slots: intoSlots(history.points, start, loadedAt, BAR_COUNT),
      lineMs: sampleLine(history.points, history.bucket, start, loadedAt, LINE_SAMPLES),
      slowest: slowestMs(history.points),
      responseMs: status.latest?.response_time_ms,
    })
  }, [id, state, history, status, loadedAt])

  return (
    <div className="core" ref={boxRef} aria-hidden="true">
      <span className="core-label" ref={oldestRef}>{history.days === 1 ? '24 h ago' : `${history.days} days ago`}</span>
      <span className="core-label" ref={nowRef}>now</span>
    </div>
  )
}
