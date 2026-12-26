# Dashboard design brief

Our own design. First version (calm, 2026-12-20) replaced on 2026-12-24: Luka wanted it futuristic, with 3D and motion.

## Who it's for
Developers who build websites often. They should see the site's state in one second, and see it was made by someone who knows the tools.

## The idea: a pulse core made of real checks
- A 3D sphere of glowing contour lines that beats like a heart.
- A ring of bars around it: the checks of the chosen time range. Bar height = response time, red = failed, a small tick = no checks.
- The core sits inside the ring: the back bars go behind it, the front bars pass in front.
- A check counts until the next one, so bars between two checks are filled. A site added recently begins at its first check.
- Scrolling unrolls the ring into the flat timeline, and the bars land exactly behind the heartbeat chart.

## Motion must be true
| What you see | What it means |
|---|---|
| Green, whole, beating | up; a slower site has a slower beat |
| Red, broken into plates | down |
| Grey, no beat | no check for 30+ minutes: we don't know |

Every change of state plays its own short story (`CHANGES` in `coreScene.js`):

| Change | What happens |
|---|---|
| to up | a bright edge climbs the core and turns it green, then the first strong beat sends out a ring of light; from down, the pieces come home first |
| to down | the core bursts apart and red runs through it |
| to no signal | the core glitches, the colour drains away and the heart stops; then it keeps sending faint rings that nothing answers |

The words change at once: nobody waits for an animation to read the status.

When a new check arrives, a beam of light shoots up at "now" and settles into its bar, and a small wave runs through the older bars. Red if the check failed. It never plays for old checks (opening the page, choosing another site).

The ring can be turned: a sideways swipe or a drag spins it, it rolls on, then "now" comes back to the front. By itself it only sways a little (`SWAY` in `coreScene.js`, 0 = off). It never spins all the time, because "now" would be hidden.

Other motion: the pieces come together when the page opens, the title's letters rise in, the core follows the mouse.
Visitors who turned motion off (`prefers-reduced-motion`) get one still picture.

## Colour
Dark only, near black. Green = up and is the only accent. Red = down only. Grey = no data.

## Type
- Title: Anybody, extra wide. Name solid, state as an outline so the core shines through.
- Text: Instrument Sans. Numbers and small labels: JetBrains Mono.

## Layout
1. First screen: name + state, core, site buttons.
2. Timeline with 24h / 7d / 30d and exact values on hover.
3. The numbers for that range: uptime and average response, each with a sentence and a picture that explain it.
4. All sites and outages.

## How it's built
- 3D: plain Three.js (`coreScene.js`, `coreShaders.js`), connected to React by `PulseCore.jsx`. Loaded separately, so the numbers show first. Without 3D support the page still works.
- Chart: hand-drawn SVG, no chart library.
- The API groups checks into time buckets, so 30 days stay small.
