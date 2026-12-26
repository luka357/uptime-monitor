import { memo, useEffect, useRef, useState } from 'react'
import { formatDate, formatMs, formatTime } from './format.js'
import { buildPaths, CHART_BOTTOM as BOTTOM, CHART_TOP as TOP, DAY_MS, findGaps, findOutages, placePoints, slowestMs } from './history.js'

// Times for the labels under the chart, in the visitor's own time zone, newest first:
// up to about a day -> round times (24 hours: 00:00, 06:00, ...; one hour: every 15 minutes),
// a week -> every midnight, a month -> every 5th midnight.
function timeTicks(start, end) {
  const midnight = new Date(end).setHours(0, 0, 0, 0)
  const ticks = []
  if (showsTimes(start, end)) {
    const MINUTE = 60 * 1000
    const step = ([15, 30, 60, 120, 180].find((m) => (end - start) / (m * MINUTE) <= 4.5) ?? 360) * MINUTE
    for (let t = midnight + Math.floor((end - midnight) / step) * step; t > start; t -= step) ticks.push(t)
    return ticks
  }
  const tick = new Date(midnight)
  while (tick.getTime() > start) {
    ticks.push(tick.getTime())
    tick.setDate(tick.getDate() - (end - start > 10 * DAY_MS ? 5 : 1))
  }
  return ticks
}
// Labels are times for short ranges and dates for long ones.
const showsTimes = (start, end) => end - start < 1.5 * DAY_MS

// Round numbers for the horizontal lines, at most 3 of them: 500, 1000, 1500.
function speedTicks(slowest) {
  const step = [50, 100, 200, 250, 500, 1000, 2000, 2500, 5000].find((s) => slowest / s <= 3.5) ?? 10000
  return [1, 2, 3].map((n) => n * step).filter((ms) => ms <= slowest)
}

// The heartbeat: response time over time, across the whole screen. The left edge is the start of
// the range and runs off the screen; "now" lines up with the right edge of the page's content.
// history: the answer of /api/sites/<id>/history/. end: the time (ms) the data was loaded.
// start: the time at the left edge.
function Heartbeat({ history, start, end }) {
  const { points, bucket, days } = history
  const boxRef = useRef(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [hover, setHover] = useState(null) // the point under the mouse, or null

  // SVG needs real pixel numbers, so measure the box and re-measure when it resizes.
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(boxRef.current)
    return () => observer.disconnect()
  }, [])

  const { width, height } = size
  const gutter = Math.max(16, width * 0.05) // same as --gutter in index.css
  const nowX = width - gutter
  const baseline = height - BOTTOM // the y of "0 ms" and of outages
  const slowest = slowestMs(points)

  // Turn time and milliseconds into pixel positions.
  const toX = (time) => ((time - start) / (end - start)) * nowX
  const toY = (ms) => TOP + (1 - ms / slowest) * (baseline - TOP)

  const placed = placePoints(points, toX, toY, baseline)
  const paths = buildPaths(placed, bucket)
  const outages = findOutages(points, bucket)
  const gaps = findGaps(points, bucket, start, end)
  const last = placed.at(-1)

  function handlePointer(event) {
    if (placed.length === 0) return
    const mouseX = event.clientX - boxRef.current.getBoundingClientRect().left
    // The point whose x is closest to the mouse.
    let nearest = placed[0]
    for (const p of placed) {
      if (Math.abs(p.x - mouseX) < Math.abs(nearest.x - mouseX)) nearest = p
    }
    setHover(nearest)
  }

  const label = `Response time over the last ${days === 1 ? '24 hours' : `${days} days`}, ${outages.length} ${outages.length === 1 ? 'outage' : 'outages'}`

  return (
    <div className="heartbeat" ref={boxRef}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={label}
          onPointerMove={handlePointer}
          onPointerDown={handlePointer}
          onPointerLeave={() => setHover(null)}
        >
          <defs>
            {/* Older time is fainter, like the trail on a hospital monitor. */}
            <linearGradient id="trail" gradientUnits="userSpaceOnUse" x1="0" x2={nowX} y1="0" y2="0">
              <stop className="hb-trail" offset="0" stopOpacity="0.4" />
              <stop className="hb-trail" offset="0.75" stopOpacity="1" />
            </linearGradient>
            <pattern id="no-checks" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line className="hb-hatch" y2="7" />
            </pattern>
          </defs>

          {gaps.map((g) => (
            <g key={g.from}>
              <rect x={toX(g.from)} y={TOP} width={toX(g.to) - toX(g.from)} height={baseline - TOP} fill="url(#no-checks)" />
              {toX(g.to) - toX(g.from) > 84 && (
                <text className="hb-label" x={(toX(g.from) + toX(g.to)) / 2} y={(TOP + baseline) / 2} textAnchor="middle">
                  no checks
                </text>
              )}
            </g>
          ))}
          {outages.map((o) => (
            <rect
              key={o.from}
              className="hb-outage"
              x={toX(o.from) - 2}
              y={0}
              width={Math.max(4, toX(o.to) - toX(o.from) + 4)}
              height={baseline}
            />
          ))}

          {speedTicks(slowest).map((ms) => (
            <line key={ms} className="hb-grid" x2={width} y1={toY(ms)} y2={toY(ms)} />
          ))}
          <line className="hb-baseline" x2={width} y1={baseline} y2={baseline} />

          <path className="hb-line" d={paths.up} stroke="url(#trail)" />
          <path className="hb-line hb-down" d={paths.down} />

          {speedTicks(slowest).map((ms) => (
            <text key={ms} className="hb-label" x={gutter} y={toY(ms) - 6}>{ms} ms</text>
          ))}
          {timeTicks(start, end)
            // Skip labels too close to the edges, where they'd be cut off.
            .filter((t) => toX(t) > gutter + 16 && toX(t) < nowX - 48)
            // On a phone, 7 dates don't fit next to each other: show every second one.
            .filter((t, i) => width > 500 || showsTimes(start, end) || i % 2 === 0)
            .map((t) => (
              <g key={t}>
                <line className="hb-baseline" x1={toX(t)} x2={toX(t)} y1={baseline} y2={baseline + 6} />
                <text className="hb-label" x={toX(t)} y={baseline + 22} textAnchor="middle">
                  {showsTimes(start, end) ? formatTime(t) : formatDate(t)}
                </text>
              </g>
            ))}
          <text className="hb-label" x={nowX} y={baseline + 22} textAnchor="end">now</text>

          {last && <circle className={last.isDown ? 'hb-dot hb-down' : 'hb-dot'} cx={last.x} cy={last.y} r={4.5} />}
          {hover && (
            <g>
              <line className="hb-cursor" x1={hover.x} x2={hover.x} y1={0} y2={baseline} />
              <circle className={hover.isDown ? 'hb-dot hb-down' : 'hb-dot'} cx={hover.x} cy={hover.y} r={5} />
            </g>
          )}
        </svg>
      )}

      {hover && (
        <div
          className="hb-tooltip"
          // Keep the tooltip on the screen near the left and right edges.
          style={{ left: Math.min(Math.max(hover.x, 90), width - 90) }}
        >
          <b className={hover.isDown ? 'down' : undefined}>
            {hover.avg_response_ms === null ? 'Down' : formatMs(hover.avg_response_ms)}
          </b>
          {hover.isDown && hover.checks > 1 && <span className="down">{hover.down} of {hover.checks} checks failed</span>}
          <span className="muted">{formatDate(hover.time)}, {formatTime(hover.time)}</span>
        </div>
      )}
    </div>
  )
}

// memo: the page re-renders every second for "checked X ago", but the chart only needs to be
// drawn again when its data changes.
export default memo(Heartbeat)
