import { memo } from 'react'
import { formatMs, formatPercent, formatUrl } from './format.js'
import { buildPaths, historyStart, placePoints, slowestMs } from './history.js'

// A tiny heartbeat for one row. It's drawn in a 200 x 32 box that stretches to the space it gets.
const MiniHeartbeat = memo(function MiniHeartbeat({ history, start, end }) {
  const slowest = slowestMs(history.points)
  const placed = placePoints(
    history.points,
    (time) => ((time - start) / (end - start)) * 200,
    (ms) => 2 + (1 - ms / slowest) * 28,
    30,
  )
  const paths = buildPaths(placed, history.bucket)
  return (
    <svg className="mini" viewBox="0 0 200 32" preserveAspectRatio="none" aria-hidden="true">
      <path className="mini-line" d={paths.up} />
      <path className="mini-line hb-down" d={paths.down} />
    </svg>
  )
})

// All sites, one button per row. Clicking a row makes that site the big one.
export default function SiteList({ sites, loadedAt, selectedId, onSelect, getState }) {
  return (
    <ul className="sites">
      {sites.map((site) => {
        const state = getState(site)
        return (
          <li key={site.id}>
            <button className="site" data-state={state.kind} aria-pressed={site.id === selectedId} onClick={() => onSelect(site.id)}>
              <span className="dot" aria-hidden="true" />
              <span className="site-name">
                <b>{site.name}</b>
                <span className="muted">{formatUrl(site.url)}</span>
              </span>
              <MiniHeartbeat history={site.history} start={historyStart(site, loadedAt)} end={loadedAt} />
              <span className="site-now">{state.kind === 'up' ? formatMs(site.status.latest.response_time_ms) : state.short}</span>
              <span className="site-uptime">{formatPercent(site.status.uptime_percent)}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
