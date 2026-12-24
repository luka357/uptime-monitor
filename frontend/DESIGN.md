# Dashboard design brief

Our own design. First version (calm, 2026-12-20) replaced on 2026-12-24: Luka wanted it futuristic, with 3D and motion.

## Who it's for
Developers who build websites often. They should see the site's state in one second, and see it was made by someone who knows the tools.

## The idea: a pulse core made of real checks
- A 3D sphere of glowing contour lines that beats like a heart.
- A ring of bars around it: the checks of the chosen time range. Bar height = response time, red = failed, a small tick = no checks.
- Scrolling unrolls the ring into the flat timeline, and the bars land exactly behind the heartbeat chart.

## Motion must be true
| What you see | What it means |
|---|---|
| Green, whole, beating | up; a slower site has a slower beat |
| Red, broken into plates | down |
| Grey, no beat | no check for 15+ minutes: we don't know |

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
