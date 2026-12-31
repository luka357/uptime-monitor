import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react'
import { version } from '../package.json'
import Account from './Account.jsx'
import './App.css'
import { formatAgo, formatDate, formatTime, formatUrl } from './format.js'
import Heartbeat from './Heartbeat.jsx'
import { DAY_MS, findOutages, historyStart } from './history.js'
import { useDashboard, useNow, useRefresh, useUser } from './hooks.js'
import { firstMessage } from './loginResult.js'
import MySites, { AddDialog } from './MySites.jsx'
import Numbers from './Numbers.jsx'
import SiteList from './SiteList.jsx'

// The 3D code is big, so it's downloaded separately and the numbers are readable before it arrives.
// The download starts right away, together with the data. If it fails, we show nothing in its place
// and the page still works.
const pulseCoreCode = import('./PulseCore.jsx').catch(() => ({ default: () => null }))
const PulseCore = lazy(() => pulseCoreCode)

const REFRESH_MS = 2 * 60 * 1000 // reload data every 2 min; new checks come only every 12 min
const STALE_MS = 30 * 60 * 1000 // no check for 30 min (2 missed cron runs) = "no signal"

const RANGES = [
  { days: 1, label: '24h', text: 'last 24 hours' },
  { days: 7, label: '7d', text: 'last 7 days' },
  { days: 30, label: '30d', text: 'last 30 days' },
]

const NO_SIGNAL = { kind: 'unknown', short: 'No signal', headline: 'no signal' }
const UP = { kind: 'up', short: 'Up', headline: 'is up' }
const DOWN = { kind: 'down', short: 'Down', headline: 'is down' }

// What we can honestly say about a site right now. An old check proves nothing about now,
// so after 30 minutes the answer is "no signal", whatever the last check said.
function siteState(latest, now) {
  if (!latest) return { kind: 'unknown', short: 'No checks', headline: 'no checks' }
  if (now - new Date(latest.checked_at).getTime() > STALE_MS) {
    return NO_SIGNAL
  }
  return latest.is_up ? UP : DOWN
}

// The one-line summary at the top right.
function summaryText(kinds) {
  const count = (kind) => kinds.filter((k) => k === kind).length
  if (count('up') === kinds.length) return kinds.length === 1 ? 'Site is up' : `All ${kinds.length} sites up`
  const parts = [`${count('up')} of ${kinds.length} up`]
  if (count('down')) parts.push(`${count('down')} down`)
  if (count('unknown')) parts.push(`${count('unknown')} no signal`)
  return parts.join(', ')
}

// 24h / 7d / 30d buttons.
function RangeToggle({ value, onChange }) {
  return (
    <div className="range" role="group" aria-label="Time range">
      {RANGES.map((r) => (
        <button key={r.days} aria-pressed={value === r.days} onClick={() => onChange(r.days)}>
          {r.label}
        </button>
      ))}
    </div>
  )
}

// Measures the title, so its size can be chosen to fit the screen (see h2 in App.css).
// Letters have different widths (W is much wider than I), so counting them isn't enough.
// This is an invisible copy of the title at a fixed size of 100px. The first box is as wide as the
// longest line, the second as the longest word. The browser tells us whenever a box changes its
// width: another site, or our font arriving after the page.
function TitleRuler({ lines }) {
  const longestLine = useRef(null)
  const longestWord = useRef(null)

  useLayoutEffect(() => {
    const line = longestLine.current
    const word = longestWord.current
    const title = line.closest('h2')
    const observer = new ResizeObserver(() => {
      // Divided by the 100px: how many times its own font size the text is wide.
      title.style.setProperty('--line-width', line.offsetWidth / 100)
      title.style.setProperty('--word-width', word.offsetWidth / 100)
    })
    observer.observe(line)
    observer.observe(word)
    return () => observer.disconnect()
  }, [])

  return (
    <span className="ruler" aria-hidden="true">
      <span ref={longestLine}>{lines.map((line, i) => <span key={i}>{line}</span>)}</span>
      <span ref={longestWord}>{lines.join(' ').split(/\s+/).map((word, i) => <span key={i}>{word}</span>)}</span>
    </span>
  )
}

// One line of the giant title. Every letter rises into place a moment after the one before it.
// Screen readers get the whole word instead of single letters.
function TitleLine({ text, className }) {
  const words = text.split(/\s+/)
  // How many letters come before each word, so the letters keep rising one after another.
  const starts = words.map((_, i) => words.slice(0, i).join('').length)
  return (
    <span className={className}>
      <span className="sr-only">{text}</span>
      {/* key: a new text is a new element, so its entrance plays again */}
      <span key={text} className="letters" aria-hidden="true">
        {/* A long title goes to the next line between words, never inside one. */}
        {words.map((word, w) => (
          <span key={w} className="word">
            {[...word].map((letter, i) => <span key={i} style={{ '--i': starts[w] + i }}>{letter}</span>)}
          </span>
        ))}
      </span>
    </span>
  )
}

// For people without a site of their own: what this page is for, and the next step.
function Welcome({ user, onSignup, onAdded }) {
  const [isAdding, setIsAdding] = useState(false)
  return (
    <div className="welcome">
      <p>{user.username ? 'Your account is ready.\nWhich website should we watch?' : 'Is your website up right now?\nWe check it every 12 minutes, for free.'}</p>
      <button className="pill" onClick={() => (user.username ? setIsAdding(true) : onSignup())}>
        {user.username ? 'Add your website' : 'Watch your own website'}
      </button>
      {isAdding && <AddDialog onClose={() => setIsAdding(false)} onDone={(site) => { setIsAdding(false); onAdded(site) }} />}
    </div>
  )
}

// The first screen: the selected site's name and state, giant, next to the 3D core.
function Hero({ sites, site, getState, onSelect, now, welcome }) {
  const state = getState(site)
  const { latest } = site.status

  return (
    <section className="hero" data-state={state.kind}>
      <div className="hero-title">
        <h2>
          <TitleRuler lines={[site.name, state.headline]} />
          <TitleLine text={site.name} className="title-name" />
          <TitleLine text={state.headline} className="title-state" />
        </h2>
        <p className="hero-sub mono">
          <a href={site.url}>{formatUrl(site.url)}</a>
          {latest && <span>checked {formatAgo(now - new Date(latest.checked_at).getTime())}</span>}
          {latest?.is_up && <span>answered in {latest.response_time_ms} ms</span>}
          {latest?.error && <span className="state">{latest.error}</span>}
        </p>
        {welcome}
      </div>

      {sites.length > 1 && (
        <div className="switcher" role="group" aria-label="Choose a site">
          {sites.map((s) => (
            <button key={s.id} data-state={getState(s).kind} aria-pressed={s.id === site.id} onClick={() => onSelect(s.id)}>
              <span className="dot" aria-hidden="true" />
              {s.name}
              <span className="sr-only">, {getState(s).short}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

// A test button that plays every status change, one per click. It shows invented states,
// so it exists only with `npm run dev`: the published site doesn't contain it.
const TEST_STATES = [NO_SIGNAL, UP, DOWN, UP]

// The site as if one more check had just arrived. number: how many test checks there are.
function withTestCheck(site, number, isDown, loadedAt) {
  const ms = 250 + ((number * 370) % 900) // every test check gets another height
  const point = { time: new Date(loadedAt).toISOString(), checks: 1, down: Number(isDown), avg_response_ms: isDown ? null : ms }
  return {
    ...site,
    status: { ...site.status, latest: { ...site.status.latest, id: `test-${number}` } },
    history: { ...site.history, points: [...site.history.points, point] },
  }
}

function TestButton({ step, realKind, onChange, onNewCheck }) {
  // Before the first click, continue from the real state.
  const current = step ?? TEST_STATES.findIndex((s) => s.kind === realKind)
  const next = (current + 1) % TEST_STATES.length
  return (
    <div className="test-button range" role="group" aria-label="Test the status animations">
      <button onClick={() => onChange(next)}>Test: {TEST_STATES[next].headline}</button>
      <button onClick={onNewCheck}>Test: new check</button>
      {step !== null && <button onClick={() => onChange(null)}>Real status</button>}
    </div>
  )
}

// When the selected site was down, newest first.
function OutageList({ site, state, rangeText }) {
  const { points, bucket } = site.history
  const outages = findOutages(points, bucket)
  const lastTime = points.length ? new Date(points.at(-1).time).getTime() : 0

  if (points.length === 0) return <p className="muted">No checks in the {rangeText}.</p>
  if (outages.length === 0) return <p className="muted">None in the {rangeText}.</p>
  return (
    <ul className="outages">
      {outages.map((o) => (
        <li key={o.from}>
          <span className="mono">{formatDate(o.from)}, {formatTime(o.from)}</span>
          {state.kind === 'down' && o.to === lastTime && <b className="down">ongoing</b>}
          <span className="muted">{o.failed} failed {o.failed === 1 ? 'check' : 'checks'}</span>
        </li>
      ))}
    </ul>
  )
}

export default function App() {
  const [days, setDays] = useState(1)
  const [selectedId, setSelectedId] = useState(null) // null = nothing clicked yet: show the first site
  const [testStep, setTestStep] = useState(null) // null = show the real state (see TestButton)
  const [testChecks, setTestChecks] = useState(0) // how often "new check" was clicked
  const refresh = useRefresh(REFRESH_MS) // changes every 2 min, which makes useDashboard reload
  const [changes, setChanges] = useState(0) // goes up after log in, log out, add and delete: load again
  const { data, error } = useDashboard(days, `${refresh} ${changes}`)
  const [user, setUser] = useUser()
  const [accountOpen, setAccountOpen] = useState(firstMessage ? 'login' : null) // see Account.jsx
  const now = useNow(1000) // re-render every second so "checked X ago" counts up

  const sites = data?.sites ?? []
  const reload = () => setChanges((n) => n + 1)
  const selected = sites.find((s) => s.id === selectedId) ?? sites[0]
  // Judge a check by its age when we loaded it. Otherwise, after a long time in a hidden tab, the old
  // data would flash "no signal" until the new data arrives. If loading fails, its real age counts.
  const getRealState = (site) => siteState(site.status.latest, error ? now : data.loadedAt)
  const getState = (site) => (testStep !== null && site.id === selected.id ? TEST_STATES[testStep] : getRealState(site))
  const pageState = selected && getState(selected).kind // colours selected text on the whole page
  const coreSite = testChecks ? withTestCheck(selected, testChecks, pageState === 'down', data.loadedAt) : selected
  const start = selected && historyStart(selected, data.loadedAt)
  const isNewSite = selected && start > data.loadedAt - data.days * DAY_MS // added after the range began
  // The range of the data on screen, which can be one click behind the buttons while loading.
  const range = RANGES.find((r) => r.days === data?.days)

  // From the list at the bottom: also go back up, where the core shows the chosen site.
  function selectAndShow(id) {
    setSelectedId(id)
    window.scrollTo({ top: 0 }) // smooth or instant is decided in App.css
  }

  function onAdded(site) {
    reload()
    selectAndShow(site.id)
  }

  const mySites = user?.username && <MySites sites={sites} onDeleted={reload} onAdded={onAdded} />
  const welcome = user && !sites.some((s) => s.is_mine) && (
    <Welcome user={user} onSignup={() => setAccountOpen('signup')} onAdded={onAdded} />
  )

  return (
    <>
      {selected && (
        <Suspense fallback={null}>
          <PulseCore site={coreSite} state={pageState} loadedAt={data.loadedAt} />
        </Suspense>
      )}

      <header className="page-head" data-state={pageState}>
        <h1>Uptime Monitor <small className="mono">v{version}</small></h1>
        {sites.length > 0 && <p className="mono summary">{summaryText(sites.map((s) => getState(s).kind))}</p>}
        <p className="mono clock">{new Date(now).toISOString().slice(11, 19)} UTC</p>
        <Account user={user} open={accountOpen} setOpen={setAccountOpen} onChange={(newUser) => { setUser({ ...user, ...newUser }); setSelectedId(null); reload() }} />
      </header>

      <main data-state={pageState} aria-busy={data !== null && data.days !== days && !error}>
        {error && (
          <p className="notice" role="alert">
            Can't reach the API ({error}). {data ? `Showing data from ${formatTime(data.loadedAt)}.` : 'Is Django running?'}
          </p>
        )}
        {!data && !error && <p className="notice muted">Loading…</p>}
        {data && !selected && <div className="notice muted">No sites yet.{mySites}</div>}

        {selected && (
          <>
            <Hero sites={sites} site={selected} getState={getState} onSelect={setSelectedId} now={now} welcome={welcome} />
            <section className="timeline">
              <div className="section-head">
                <h3>Response time {isNewSite ? 'so far' : `in the ${range.text}`}</h3>
                <RangeToggle value={days} onChange={setDays} />
              </div>
              <Heartbeat history={selected.history} start={start} end={data.loadedAt} />
            </section>
            <Numbers site={selected} rangeText={range.text} loadedAt={data.loadedAt} />
            <div className="below">
              {(sites.length > 1 || mySites) && (
                <section className="reveal">
                  <h3>All sites</h3>
                  <SiteList sites={sites} loadedAt={data.loadedAt} selectedId={selected.id} onSelect={selectAndShow} getState={getState} />
                  {mySites}
                </section>
              )}
              <section className="reveal">
                <h3>Outages of {selected.name}</h3>
                <OutageList site={selected} state={getState(selected)} rangeText={range.text} />
              </section>
            </div>
          </>
        )}
      </main>

      {import.meta.env.DEV && selected && (
        <TestButton step={testStep} realKind={getRealState(selected).kind} onChange={setTestStep}
          onNewCheck={() => setTestChecks((n) => n + 1)} />
      )}
    </>
  )
}
