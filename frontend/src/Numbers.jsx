import { formatMs, formatPercent } from './format.js'
import { countBySlice, DAY_MS, summarize } from './history.js'

// How the range is cut into blocks: 24 hours, 7 days or 30 days.
const SLICES = { 1: { count: 24, unit: 'hours' }, 7: { count: 7, unit: 'days' }, 30: { count: 30, unit: 'days' } }

// Say in words how the last response compares with the average. Within 25% counts as normal.
function compareWithUsual(ms, average) {
  if (ms > average * 1.25) return 'slower than usual'
  if (ms < average * 0.75) return 'faster than usual'
  return 'about as fast as usual'
}

// One block per hour or day. Failed checks fill it with red from the bottom.
function UptimeBlocks({ slices }) {
  return (
    <div className="blocks" aria-hidden="true">
      {slices.map((s, i) => (
        <span key={i} className={s.checks === 0 ? 'block block-empty' : 'block'}>
          {/* At least 22% high, so one failed check in a whole day is still visible. */}
          {s.failed > 0 && <span style={{ height: `${Math.max(22, (s.failed / s.checks) * 100)}%` }} />}
        </span>
      ))}
    </div>
  )
}

// The key numbers of the chosen time range, each with a sentence and a picture that explain it.
export default function Numbers({ site, rangeText, loadedAt }) {
  const { points, bucket, days } = site.history
  const { latest, uptime_percent: uptime } = site.status
  const { checks, failed, average } = summarize(points)
  const { count, unit } = SLICES[days]
  const slices = countBySlice(points, loadedAt - days * DAY_MS, loadedAt, count)
  const checked = slices.filter((s) => s.checks > 0)
  const empty = count - checked.length
  const clean = checked.filter((s) => s.failed === 0)

  const speeds = points.map((p) => p.avg_response_ms).filter((ms) => ms !== null)
  // Longer ranges come as one average per hour, so there the honest label is "fastest hour".
  const per = bucket === 'hour' ? ' hour' : ''
  const rows = [
    { label: 'Last', ms: latest?.response_time_ms ?? null, isLast: true },
    { label: 'Average', ms: average },
    { label: `Fastest${per}`, ms: speeds.length ? Math.min(...speeds) : null },
    { label: `Slowest${per}`, ms: speeds.length ? Math.max(...speeds) : null },
  ]
  const longest = Math.max(1, ...rows.map((r) => r.ms ?? 0))

  return (
    <section className="numbers reveal">
      <div>
        <h3>Uptime</h3>
        <p className="big">{formatPercent(uptime)}</p>
        <p className="explain">
          {checks === 0 && `No checks in the ${rangeText}.`}
          {checks > 0 && failed === 0 && (checks === 1 ? `The only check in the ${rangeText} worked.` : `All ${checks} checks in the ${rangeText} worked.`)}
          {failed > 0 && (
            <>
              <b className="down">{failed} of {checks} checks failed</b> in the {rangeText}.
              {' '}{clean.length} of {checked.length} {unit} had no failures.
            </>
          )}
          {checks > 0 && empty > 0 && ` Dashed: no checks for ${empty} ${empty === 1 ? unit.slice(0, -1) : unit}.`}
        </p>
        <UptimeBlocks slices={slices} />
        <p className="ends mono">
          <span>{count} {unit} ago</span>
          <span>now</span>
        </p>
      </div>

      <div>
        <h3>Average response</h3>
        <p className="big">{formatMs(average)}</p>
        <p className="explain">
          {latest?.is_up && average !== null && `The last check took ${latest.response_time_ms}\u00a0ms, ${compareWithUsual(latest.response_time_ms, average)}.`}
          {latest && !latest.is_up && <b className="down">The last check got no good answer.</b>}
          {!latest && 'No checks yet.'}
        </p>
        <dl className="speeds">
          {rows.map((r) => (
            <div key={r.label} className={r.isLast ? 'speed speed-last' : 'speed'}>
              <dt>{r.label}</dt>
              <dd>{formatMs(r.ms)}</dd>
              <span className="speed-bar" style={{ width: `${((r.ms ?? 0) / longest) * 100}%` }} aria-hidden="true" />
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}
