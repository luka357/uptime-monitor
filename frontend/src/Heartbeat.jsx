import { useEffect, useRef, useState } from 'react'

const HEIGHT = 180 // chart height in pixels
const TOP = 16 // space above the highest point
const BOTTOM = 24 // space below the line for the time labels
const DAY_MS = 24 * 60 * 60 * 1000

// Neighbouring points further apart than this are a gap (no checks), so we don't join them.
// 15 min = 3 missed checks in a row (the cron runs every 5 min).
const GAP_MS = { minute: 15 * 60 * 1000, hour: 2 * 60 * 60 * 1000 }

// The heartbeat: a line of response time over time. Outages turn red and drop to the bottom.
// points: from /api/sites/<id>/history/, oldest first. bucket: "minute" or "hour".
// end: the time (ms) of the right edge, "now" when the data was loaded.
export default function Heartbeat({ points, bucket, days, end }) {
  const boxRef = useRef(null)
  const [width, setWidth] = useState(0)
  const [hover, setHover] = useState(null) // the point under the mouse, or null

  // SVG needs real pixel numbers, so measure the box and re-measure when it resizes.
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(boxRef.current)
    return () => observer.disconnect()
  }, [])

  const start = end - days * DAY_MS
  const baseline = HEIGHT - BOTTOM // the y of "0 ms" and of outages
  const slowest = Math.max(100, ...points.map((p) => p.avg_response_ms ?? 0))
  const yMax = slowest * 1.15 // a little headroom above the slowest point

  // Turn time and milliseconds into pixel positions.
  const toX = (time) => ((time - start) / (end - start)) * width
  const toY = (ms) => TOP + (1 - ms / yMax) * (baseline - TOP)

  const pts = points.map((p) => {
    const time = new Date(p.time).getTime()
    return {
      ...p,
      time,
      isDown: p.down > 0,
      x: toX(time),
      // All checks in this bucket were down: no speed to show, so it drops to the bottom.
      y: p.avg_response_ms === null ? baseline : toY(p.avg_response_ms),
    }
  })

  // One short line between each pair of neighbours, unless there's a gap between them.
  const segments = []
  const joined = new Set() // points that are part of at least one segment
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    if (b.time - a.time > GAP_MS[bucket]) continue
    segments.push({ a, b, isDown: a.isDown || b.isDown })
    joined.add(a).add(b)
  }
  // A point with no neighbour close enough would be invisible, so it gets a dot.
  const lonely = pts.filter((p) => !joined.has(p) || p.isDown)

  function handleMouseMove(event) {
    if (pts.length === 0) return
    const mouseX = event.clientX - boxRef.current.getBoundingClientRect().left
    // The point whose x is closest to the mouse.
    let nearest = pts[0]
    for (const p of pts) {
      if (Math.abs(p.x - mouseX) < Math.abs(nearest.x - mouseX)) nearest = p
    }
    setHover(nearest)
  }

  const rangeLabel = days === 1 ? '24h ago' : `${days}d ago`
  const downCount = pts.filter((p) => p.isDown).length

  return (
    <div className="heartbeat" ref={boxRef}>
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={`Response time over the last ${days === 1 ? '24 hours' : `${days} days`}: ${pts.length} points, ${downCount} with outages`}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHover(null)}
        >
          <line className="hb-baseline" x1={0} x2={width} y1={baseline} y2={baseline} />
          <text className="hb-label" x={0} y={TOP - 4}>{Math.round(slowest)} ms</text>
          <text className="hb-label" x={0} y={HEIGHT - 6}>{rangeLabel}</text>
          <text className="hb-label" x={width} y={HEIGHT - 6} textAnchor="end">now</text>

          {segments.map(({ a, b, isDown }) => (
            <line
              key={a.time}
              className={isDown ? 'hb-line hb-down' : 'hb-line'}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
            />
          ))}
          {lonely.map((p) => (
            <circle key={p.time} className={p.isDown ? 'hb-dot hb-down' : 'hb-dot'} cx={p.x} cy={p.y} r={2.5} />
          ))}

          {hover && (
            <g>
              <line className="hb-cursor" x1={hover.x} x2={hover.x} y1={TOP} y2={baseline} />
              <circle className={hover.isDown ? 'hb-dot hb-down' : 'hb-dot'} cx={hover.x} cy={hover.y} r={4} />
            </g>
          )}
        </svg>
      )}

      {hover && (
        <div
          className="hb-tooltip"
          // Keep the tooltip inside the chart near the left and right edges.
          style={{ left: Math.min(Math.max(hover.x, 70), width - 70) }}
        >
          <span>{new Date(hover.time).toLocaleString()}</span>
          <span className={hover.isDown ? 'down' : 'up'}>
            {hover.avg_response_ms === null
              ? 'DOWN'
              : hover.isDown
                ? `${hover.down} of ${hover.checks} down · ${hover.avg_response_ms} ms`
                : `${hover.avg_response_ms} ms`}
          </span>
        </div>
      )}

      {pts.length === 0 && <p className="muted">No checks in this period</p>}
    </div>
  )
}
