// Plain functions that turn the API's history points into what the page draws. No React here.

const HOUR_MS = 60 * 60 * 1000
export const DAY_MS = 24 * HOUR_MS

// Where the pictures of a site begin. Usually 24 hours, 7 or 30 days ago. A site that was added later
// begins at its first check, so it doesn't start with a long empty space. At least one hour is shown.
export function historyStart(site, end) {
  const { points, days } = site.history
  const start = end - days * DAY_MS
  if (points.length === 0 || new Date(site.created_at).getTime() <= start) return start
  return Math.min(end - HOUR_MS, Math.max(start, new Date(points[0].time).getTime()))
}

// Space in pixels above the highest point of the big chart, and below its line for the time labels.
// The 3D scene uses them too, to put its bars exactly behind the chart.
export const CHART_TOP = 28
export const CHART_BOTTOM = 34

// Neighbouring points further apart than this are a gap (no checks), so we don't join them.
// 30 min = 2 missed checks in a row (the cron runs every 12 min).
export const GAP_MS = { minute: 30 * 60 * 1000, hour: 2 * 60 * 60 * 1000 }

// Give every point a pixel position. toX(time) and toY(ms) do the maths, baseline is the bottom.
export function placePoints(points, toX, toY, baseline) {
  return points.map((p) => {
    const time = new Date(p.time).getTime()
    return {
      ...p,
      time,
      isDown: p.down > 0,
      x: toX(time),
      // All checks in this bucket failed: no speed to show, so it drops to the bottom.
      y: p.avg_response_ms === null ? baseline : toY(p.avg_response_ms),
    }
  })
}

// Join neighbours into two SVG paths: one for normal time, one for outages.
// "M" lifts the pen and moves it, "L" draws a line. After a gap we lift the pen.
export function buildPaths(placed, bucket) {
  const paths = { up: '', down: '' }
  const penAt = { up: null, down: null } // the point where each path's pen is now
  for (let i = 1; i < placed.length; i++) {
    const a = placed[i - 1]
    const b = placed[i]
    if (b.time - a.time > GAP_MS[bucket]) continue
    const kind = a.isDown || b.isDown ? 'down' : 'up'
    if (penAt[kind] !== a) paths[kind] += `M${a.x.toFixed(1)},${a.y.toFixed(1)}`
    paths[kind] += `L${b.x.toFixed(1)},${b.y.toFixed(1)}`
    penAt[kind] = b
  }
  return paths
}

// Stretches of time without checks, as [{ from, to }], including before the first and after the last.
export function findGaps(points, bucket, start, end) {
  const times = [start, ...points.map((p) => new Date(p.time).getTime()), end]
  const gaps = []
  for (let i = 1; i < times.length; i++) {
    if (times[i] - times[i - 1] > GAP_MS[bucket]) gaps.push({ from: times[i - 1], to: times[i] })
  }
  return gaps
}

// Neighbouring points with failed checks belong to one outage. Newest outage first.
export function findOutages(points, bucket) {
  const outages = []
  let current = null
  for (const p of points) {
    const time = new Date(p.time).getTime()
    if (p.down === 0) {
      current = null
      continue
    }
    if (current && time - current.to <= GAP_MS[bucket]) {
      current.to = time
      current.failed += p.down
    } else {
      current = { from: time, to: time, failed: p.down }
      outages.push(current)
    }
  }
  return outages.reverse()
}

// Totals for the numbers under the headline. average is null when nothing was up.
export function summarize(points) {
  let checks = 0
  let failed = 0
  let totalMs = 0
  for (const p of points) {
    checks += p.checks
    failed += p.down
    // A bucket's average counts once for every successful check inside it.
    totalMs += (p.avg_response_ms ?? 0) * (p.checks - p.down)
  }
  const up = checks - failed
  return { checks, failed, average: up > 0 ? Math.round(totalMs / up) : null }
}

// The slowest response, used as the top of the scale. At least 100 ms, so a very fast site isn't all spikes.
export const slowestMs = (points) => Math.max(100, ...points.map((p) => p.avg_response_ms ?? 0))

// In which of the `count` equal slices of time a point falls: 0 = oldest.
// The oldest bucket can start just before `start`: it belongs to the first slice.
function sliceOf(point, start, end, count) {
  const position = (new Date(point.time).getTime() - start) / (end - start)
  return Math.min(count - 1, Math.max(0, Math.floor(position * count)))
}

// The slice with the newest check, or -1 when there are no checks.
export const newestSlot = (points, start, end, count) => (points.length ? sliceOf(points.at(-1), start, end, count) : -1)

// Cut the time from start to end into `count` equal slices, for the bars of the 3D ring.
// Each slice: { ms: average response or null, isDown: true if any check in it failed }
// A check counts until the next one, so the slices between two checks are filled too.
export function intoSlots(points, bucket, start, end, count) {
  const slots = Array.from({ length: count }, () => ({ total: 0, answered: 0, isDown: false }))
  for (const p of points) {
    const slot = slots[sliceOf(p, start, end, count)]
    if (p.down > 0) slot.isDown = true
    if (p.avg_response_ms !== null) {
      slot.total += p.avg_response_ms
      slot.answered += 1
    }
  }
  const result = slots.map((s) => ({ ms: s.answered ? s.total / s.answered : null, isDown: s.isDown }))

  points.forEach((p, i) => {
    const next = points[i + 1] ?? { ...p, time: end } // after the newest check: the same until now
    if (new Date(next.time).getTime() - new Date(p.time).getTime() > GAP_MS[bucket]) return
    const from = sliceOf(p, start, end, count)
    const to = points[i + 1] ? sliceOf(next, start, end, count) : count
    const a = p.avg_response_ms ?? next.avg_response_ms
    const b = next.avg_response_ms ?? a
    for (let n = from + 1; n < to; n++) {
      result[n] = { ms: a === null ? null : a + ((b - a) * (n - from)) / (to - from), isDown: p.down > 0 }
    }
  })
  return result
}

// The height (in ms) of the chart's line at `count` evenly spaced moments from start to end.
// 0 where there is no line: outages and gaps. The 3D bars are cut off at this height.
export function sampleLine(points, bucket, start, end, count) {
  const heights = new Float32Array(count)
  for (let i = 1; i < points.length; i++) {
    const from = new Date(points[i - 1].time).getTime()
    const to = new Date(points[i].time).getTime()
    if (to - from > GAP_MS[bucket]) continue
    const a = points[i - 1].avg_response_ms ?? 0
    const b = points[i].avg_response_ms ?? 0
    // Sample number n sits in the middle of its small step: (n + 0.5) / count of the way.
    const toSample = (time) => ((time - start) / (end - start)) * count - 0.5
    const last = Math.min(count - 1, Math.floor(toSample(to)))
    for (let n = Math.max(0, Math.ceil(toSample(from))); n <= last; n++) {
      const progress = (n - toSample(from)) / (toSample(to) - toSample(from))
      heights[n] = a + (b - a) * progress
    }
  }
  return heights
}

// Count checks and failures in `count` equal slices of time: [{ checks, failed }], oldest first.
export function countBySlice(points, start, end, count) {
  const slices = Array.from({ length: count }, () => ({ checks: 0, failed: 0 }))
  for (const p of points) {
    const position = (new Date(p.time).getTime() - start) / (end - start)
    const slice = slices[Math.min(count - 1, Math.max(0, Math.floor(position * count)))]
    slice.checks += p.checks
    slice.failed += p.down
  }
  return slices
}
