# Dashboard design brief

Decided with Luka on 2026-12-20. Our own design, not a copy of an existing status page.

## Who it's for
Developers who build websites often. They should trust it at a glance and see it was made by someone who knows the tools.

## Feeling: alive and technical, on a calm base
- Calm base: quiet greys, lots of space, colour only where it means something.
- Alive details: a pulsing status dot, a live "checked 2 min ago", new points sliding into the chart.
- **Alive must be true.** The page refreshes itself (about every 30 s). The dot pulses only while data is fresh. If no check has arrived for 15+ minutes, the dot stops, turns grey and says "no signal".

## Theme
Light and dark, following the visitor's system setting. Both are designed, neither is an afterthought.

## Colour
- Black, white and greys for everything.
- Green = up and is the only accent. Red = down, and appears only during outages.
- Grey = no data.

## Type
- Clean sans-serif for headings and text.
- Monospace for numbers and small labels (ms, %, times).

## Motion: subtle
Pulse, ticking time, new chart points sliding in. Nothing else moves. Respect `prefers-reduced-motion` (no pulse or slide for people who turn motion off).

## Layout
1. **Header:** "Uptime Monitor".
2. **Status line:** site name, pulse dot + UP/DOWN, "checked X ago", uptime % as a secondary number.
3. **Hero: the heartbeat chart.** A wide line of response time over time, like a heart monitor. During an outage the line turns red and drops to the bottom. Gaps (no checks) are shown as gaps, not as a fake line. Hover shows time + response.
4. **Range toggle:** 24h / 7d / 30d.
5. **More sites (later):** the selected site gets the big heartbeat; the others are compact rows with a mini line, click to switch.

## How it's built
- Chart: hand-drawn SVG in React, no chart library.
- Data: 24h is about 288 checks (one every 5 min), 30d is about 8,640. That's too many points to send and draw, so the API will need to group checks into time buckets (for example average response time per hour, and "down" if any check in that hour was down).
