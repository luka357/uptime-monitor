// Shaders: small programs that run on the graphics card, written in GLSL.
// A vertex shader decides where each corner of a triangle goes.
// A fragment shader decides the colour of each pixel inside it.
// Uniforms (u...) are values we send from coreScene.js. Attributes (a...) differ per corner or per bar.

// Smooth random numbers in 3D ("value noise"): nearby positions give similar values, from -1 to 1.
const NOISE = /* glsl */ `
  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return 2.0 * mix(
      mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
      f.z) - 1.0;
  }
`

/* --- The core: a sphere made of loose plates, covered in glowing contour lines --- */

export const coreVertex = /* glsl */ `
  attribute vec3 aCenter; // the middle of the plate this corner belongs to
  attribute float aRandom; // 0..1, the same for the whole plate
  uniform float uTime, uBeat, uPhase, uBreak, uAlive, uGlitch, uClock;
  attribute float aPlate; // the number of the plate this corner belongs to
  uniform sampler2D uLift; // how far the mouse has lifted each plate, 0..1, one pixel per plate
  varying vec3 vDir, vNormal, vView;
  varying float vWave;
  ${NOISE}

  // How far the surface is pushed out in a direction.
  float surface(vec3 dir) {
    return 1.0 + 0.13 * noise(dir * 1.7 + uTime * 0.16) + 0.045 * uBeat;
  }
  // Turn v around an axis (Rodrigues' formula).
  vec3 turn(vec3 v, vec3 axis, float angle) {
    return v * cos(angle) + cross(axis, v) * sin(angle) + axis * dot(axis, v) * (1.0 - cos(angle));
  }

  void main() {
    vec3 dir = normalize(position);
    vec3 middle = normalize(aCenter);

    // Each beat sends a wave from the top of the sphere to the bottom.
    float fromTop = acos(clamp(dir.y, -1.0, 1.0)) / 3.14159;
    float distanceToWave = (fromTop - uPhase * 1.5) * 7.0;
    vWave = exp(-distanceToWave * distanceToWave) * uAlive;

    // The plates near the mouse lift off. smoothstep: they start and stop gently.
    float lift = 0.34 * smoothstep(0.0, 1.0, texelFetch(uLift, ivec2(int(aPlate + 0.5), 0), 0).r);

    vec3 center = middle * surface(middle);
    vec3 corner = dir * (surface(dir) + 0.05 * vWave) - center;

    // Breaking apart: every plate turns, shrinks a little and flies outwards by its own random amount.
    float apart = uBreak * (0.12 + 1.5 * aRandom * aRandom) + lift * (0.4 + aRandom);
    vec3 axis = normalize(vec3(aRandom - 0.5, fract(aRandom * 7.3) - 0.5, fract(aRandom * 13.7) - 0.5) + 0.001);
    corner = turn(corner, axis, apart * 1.5 + uBreak * sin(uTime * 0.5 + aRandom * 40.0) * 0.4);
    corner *= 1.0 - 0.25 * min(apart + uBreak * 0.4, 1.0);
    vec3 moved = center + corner + middle * apart * 0.8;

    vec4 viewPosition = modelViewMatrix * vec4(moved, 1.0);
    // Losing the signal: horizontal slices jump sideways, 10 times per second. About half of them stay in place.
    float slice = hash(vec3(floor(dir.y * 7.0 + 20.0), floor(uClock * 10.0), 3.0)) * 2.0 - 1.0;
    viewPosition.x += sign(slice) * max(0.0, abs(slice) - 0.45) * uGlitch * 1.1;
    vDir = dir;
    vNormal = normalize(normalMatrix * turn(dir, axis, apart * 1.5));
    vView = normalize(-viewPosition.xyz);
    gl_Position = projectionMatrix * viewPosition;
  }
`

export const coreFragment = /* glsl */ `
  uniform float uTime, uBeat, uBreak, uOpacity, uChange, uDirection, uFlare, uLost, uGlitch, uClock, uCall;
  uniform vec3 uColor, uOldColor;
  varying vec3 vDir, vNormal, vView;
  varying float vWave;
  ${NOISE}

  void main() {
    // Contour lines, like the height lines on a hiking map: one line at every whole number of "level".
    float level = vDir.y * 13.0 + 2.6 * noise(vDir * 1.9 + uTime * 0.07);
    float toLine = abs(fract(level) - 0.5);
    float pixel = fwidth(level); // how much "level" changes from one pixel to the next
    float line = 1.0 - smoothstep(0.0, 1.6, (0.5 - toLine) / pixel);
    float glow = exp(-(0.5 - toLine) * 9.0) * 0.22;
    line *= 1.0 - smoothstep(0.35, 0.9, pixel); // too tight to draw: fade out instead of flickering

    // No signal: the lines break into weak pieces that slowly come and go, and a glitch makes them crackle.
    float reception = smoothstep(-0.3, 0.25, noise(vDir * 4.5 + vec3(0.0, uClock * 0.3, uClock * 0.15)));
    line *= mix(1.0, 0.12 + 0.95 * reception, uLost);
    line *= 1.0 - 0.6 * uGlitch * hash(vec3(floor(vDir.y * 40.0 + 50.0), floor(uClock * 10.0), 7.0));

    // The edge of the sphere glows, as light does on thin glass.
    float facing = abs(dot(normalize(vNormal), normalize(vView)));
    float rim = pow(1.0 - facing, 3.0);

    float light = line * (0.62 + 0.9 * vWave) + glow * (0.7 + 1.3 * vWave) + rim * (0.35 + 0.25 * uBeat);
    light += uBreak * 0.13; // broken pieces are faintly filled, so they read as pieces

    // The status changes: the new colour runs over the sphere behind a bright, slightly wavy edge.
    float place = 0.5 + 0.5 * vDir.y * uDirection + 0.05 * noise(vDir * 3.0); // 0 = where it starts, 1 = where it ends
    float ahead = uChange * 1.3 - 0.15 - place; // above 0: the edge has already passed here
    float isMoving = min(1.0, 8.0 * uChange) * min(1.0, 8.0 * (1.0 - uChange));
    float edge = exp(-ahead * ahead * 160.0) * isMoving * uFlare;
    vec3 stateColor = mix(uOldColor, uColor, smoothstep(-0.05, 0.05, ahead));
    light += edge * (0.35 + 1.6 * line);

    // Every call for a signal starts as a soft light that climbs the sphere.
    float climb = (vDir.y + 1.2 - uCall * 5.0) * 4.0;
    light += exp(-climb * climb) * line * 0.9 * uLost;

    if (!gl_FrontFacing) light *= 0.24; // the far side shows through, but dimmer
    vec3 color = mix(stateColor, vec3(1.0), clamp(line * vWave * 0.75 + edge * 0.6, 0.0, 1.0));
    gl_FragColor = vec4(color * light * uOpacity, 1.0);
  }
`

// The same shape as the core in the colour of the page: it covers the back half of the ring.
export const coreShade = /* glsl */ `
  uniform vec3 uBackground;
  uniform float uOpacity;
  void main() {
    gl_FragColor = vec4(uBackground, 0.8 * uOpacity);
  }
`

/* --- The soft light behind and inside the core --- */

export const glowVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

export const glowFragment = /* glsl */ `
  uniform float uBeat, uOpacity, uBreak, uChange, uShock, uCall, uLost;
  uniform vec3 uColor, uOldColor;
  varying vec2 vUv;
  void main() {
    float r = length(vUv);
    float wide = pow(max(0.0, 1.0 - r), 2.4) * (0.20 + 0.10 * uBeat);
    float heart = exp(-r * r * 170.0) * (0.35 + 0.75 * uBeat) * (1.0 - 0.5 * uBreak);
    heart *= 1.0 - 0.8 * uLost; // no light inside without a signal
    // A little random grain hides the visible steps that dark gradients get on screens.
    float grain = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0;
    vec3 stateColor = mix(uOldColor, uColor, uChange);
    vec3 color = stateColor * wide + mix(stateColor, vec3(1.0), 0.55) * heart;
    // The ring of light that a status change sends out: fast at first, then slower and fainter.
    float travelled = 1.0 - (1.0 - uShock) * (1.0 - uShock);
    float fromRing = (r - travelled * 0.95) * mix(60.0, 34.0, travelled);
    color += mix(uColor, vec3(1.0), 0.25) * exp(-fromRing * fromRing) * 0.42 * (1.0 - uShock);
    // Looking for a signal: thin rings that fade before they reach anything.
    float called = max(0.0, uCall - 0.3) / 0.7; // it leaves when the light has climbed the sphere
    float reach = 0.2 + 0.42 * called;
    float fromCall = (r - reach) * 130.0;
    float fromEcho = (r - reach + 0.035) * 130.0;
    float call = exp(-fromCall * fromCall) + 0.5 * exp(-fromEcho * fromEcho);
    color += uColor * call * 0.55 * smoothstep(0.0, 0.15, called) * (1.0 - called) * uLost;
    gl_FragColor = vec4((color + grain * step(r, 1.0) * (1.0 - r)) * uOpacity, 1.0);
  }
`

/* --- The checks: one bar per slice of time. A ring that unrolls into the flat timeline --- */

export const barVertex = /* glsl */ `
  attribute float aTime; // 0 = oldest, 1 = now
  attribute float aPeak; // the highest point of the chart's line inside this bar's slice of time
  attribute vec2 aFrom, aTo; // x = height 0..1, y = kind (0 no checks, 1 up, 2 down)
  uniform float uMorph, uGrow, uUnroll, uRadius, uSweep;
  uniform float uFlatLength, uFlatHeight, uRingHeight, uBars;
  uniform float uBirth, uNewest, uFront, uSpin;
  varying float vKind, vUp, vTime, vSpace, vHeight, vBeam, vWave;

  void main() {
    // Bending: a strip of length "len" with some curvature. Full curvature = ring, 0 = straight.
    float ringLength = uSweep * uRadius;
    float len = mix(ringLength, uFlatLength, uUnroll);
    float curve = max((1.0 - uUnroll) * uSweep / len, 0.00001);
    float s = (aTime - 0.5) * len; // position along the strip, 0 in the middle
    float angle = s * curve;
    float middleZ = mix(-uRadius, 0.0, uUnroll);
    // Almost straight: use the simple formula. sin() of a tiny angle is too inexact on graphics cards.
    bool straight = abs(angle) < 0.01;
    float x = straight ? s : sin(angle) / curve;
    float towardsUs = straight ? s * angle * 0.5 : 2.0 * pow(sin(angle * 0.5), 2.0) / curve;
    vec3 base = vec3(x, 0.0, middleZ + towardsUs);

    // The bars grow one after another, from the oldest to now.
    float grown = smoothstep(aTime * 0.8, aTime * 0.8 + 0.2, uGrow);
    float share = mix(mix(aFrom.x, aTo.x, uMorph), aPeak, smoothstep(0.6, 1.0, uUnroll));
    float height = share * mix(uRingHeight, uFlatHeight, uUnroll) * grown;
    float width = len / uBars * mix(0.42, 0.5, uUnroll);

    // A new check: a beam shoots up, then sinks and bounces into the height of its bar.
    float isNewest = 1.0 - step(0.5 / uBars, abs(aTime - uNewest));
    float inRing = 1.0 - smoothstep(0.0, 0.4, uUnroll); // behind the flat chart it would be in the way
    float beam = smoothstep(0.0, 0.08, uBirth) * exp(-max(uBirth - 0.2, 0.0) * 6.5) * (1.0 - uBirth);
    float settled = 1.0 - exp(-uBirth * 7.0) * cos(uBirth * 22.0);
    vBeam = isNewest * beam * inRing;
    height *= mix(1.0, mix(settled, 1.0, step(1.0, uBirth)), isNewest);
    height += vBeam * uRingHeight * 2.4;
    width *= 1.0 + vBeam * 1.6;
    // The older bars make room: a small wave runs away from the new one.
    float behind = (uNewest - aTime - (uBirth - 0.1) * 0.75) * 26.0;
    vWave = (1.0 - isNewest) * exp(-behind * behind) * smoothstep(0.1, 0.16, uBirth) * (1.0 - uBirth) * inRing;
    height += vWave * uRingHeight * 0.4;

    vec3 along = vec3(cos(angle), 0.0, sin(angle));
    vec3 inwards = vec3(-sin(angle), 0.0, cos(angle));
    vec3 moved = base + along * position.x * width + inwards * position.z * width * 1.5 * (1.0 - uUnroll);
    moved.y += position.y * height;

    vKind = mix(aFrom.y, aTo.y, step(0.5, uMorph));
    vUp = position.y;
    vTime = aTime + position.x * 0.5 / uBars; // the exact moment under this side of the bar
    vHeight = position.y * share * grown;
    vSpace = mix(0.35 + 0.65 * abs(cos(angle + uSpin)), 1.0, uUnroll); // at the sides of the ring bars overlap: dim them
    // Turn the whole ring around the core.
    mat2 spin = mat2(cos(uSpin), sin(uSpin), -sin(uSpin), cos(uSpin));
    base.xz = spin * base.xz;
    moved.xz = spin * moved.xz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(moved, 1.0);
    // Each half of the ring is drawn on its own: skip the bars of the other one. Flat bars are all in front.
    if (step(-0.0001, base.z) != uFront) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`

export const barFragment = /* glsl */ `
  uniform vec3 uUp, uDown, uNone;
  uniform float uPhase, uUnroll, uAlive, uSamples, uShock, uLost, uFront;
  uniform sampler2D uLine; // the height of the chart's line over time, one pixel per moment
  varying float vKind, vUp, vTime, vSpace, vHeight, vBeam, vWave;
  void main() {
    vec3 color = vKind > 1.5 ? uDown : (vKind > 0.5 ? uUp : uNone);
    color = mix(color, vec3(1.0), 0.45 * vBeam * (1.0 - vUp)); // the beam is almost white at its foot
    // As the ring flattens into the chart, cut off everything above the chart's line.
    float at = clamp(vTime * uSamples - 0.5, 0.0, uSamples - 1.0);
    float left = floor(at);
    float line = mix(
      texelFetch(uLine, ivec2(int(left), 0), 0).r,
      texelFetch(uLine, ivec2(int(min(left + 1.0, uSamples - 1.0)), 0), 0).r,
      at - left);
    float flatness = smoothstep(0.6, 1.0, uUnroll);
    if (vHeight > line + 1.0 - flatness) discard;

    float up = mix(vUp, min(vHeight / max(line, 0.001), 1.0), flatness); // 0 at the bottom, 1 at the top
    float light = mix(0.10, 0.62, up * up);
    // A spark runs through time with every beat, and arrives at "now".
    float d = (vTime - uPhase * 1.15) * 16.0;
    light += exp(-d * d) * 0.75 * uAlive * (1.0 - 0.6 * uUnroll);
    // A status change also runs through the checks, from "now" back to the oldest.
    float back = (1.0 - vTime - uShock * 1.2) * 7.0;
    light += exp(-back * back) * 0.9 * (1.0 - uShock) * (1.0 - uUnroll);
    light *= 1.0 - 0.4 * uLost * (1.0 - uUnroll); // old checks step back: they say nothing about now
    light = mix(light, 1.5 * (1.0 - vUp) + 0.15, min(1.0, vBeam * 1.5)); // the beam fades towards its top
    light += vWave * 0.55;
    light *= vSpace * mix(1.0, 0.42, uUnroll); // behind the chart's line they step back
    float solid = uFront * (1.0 - smoothstep(0.0, 0.5, uUnroll));
    gl_FragColor = vec4(color * light * mix(1.0, 1.5, solid), 0.92 * solid);
  }
`
