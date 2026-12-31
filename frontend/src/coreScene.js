// The 3D scene behind the page, in plain Three.js. No React here: PulseCore.jsx creates it and
// tells it which site to show. Everything that moves is driven by the real checks.
import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, CustomBlending, DataTexture, DoubleSide, FloatType, Group, IcosahedronGeometry,
  InstancedBufferAttribute, InstancedBufferGeometry, LinearSRGBColorSpace, MathUtils, Mesh, OneFactor, OneMinusSrcAlphaFactor,
  PerspectiveCamera, PlaneGeometry, Raycaster, RedFormat, Scene, ShaderMaterial, Sphere, Vector2, Vector3, WebGLRenderer,
} from 'three'
import { barFragment, barVertex, coreFragment, coreShade, coreVertex, glowFragment, glowVertex } from './coreShaders.js'
import { CHART_BOTTOM, CHART_TOP } from './history.js'

const { clamp, damp, lerp, smoothstep } = MathUtils

const CAMERA_DISTANCE = 12
const CAMERA_ANGLE = 35 // degrees the camera sees from bottom to top
const CORE_RADIUS = 1.1 // clearly smaller than the ring, so there is space between them
const RING_RADIUS = 2.35
const RING_SWEEP = Math.PI * 2 * 0.9 // not a full circle: the opening is between "now" and the oldest check
const RING_HEIGHT = 0.95
const TOUCH_SIZE = 0.75 // how far around the mouse plates are lifted (the sphere's radius is 1)
// How quickly plates follow the mouse: up fast, back down softly (about a second). Higher = faster.
const LIFT_SPEED = 9
const SETTLE_SPEED = 1.8

// When the status changes, the new colour runs over the core. seconds: how long that takes.
// direction: 1 = from the bottom up, -1 = from the top down. flare: how bright the moving edge is.
const CHANGES = {
  up: { seconds: 1.7, direction: 1, flare: 1 },
  down: { seconds: 1.1, direction: -1, flare: 0.8 },
  unknown: { seconds: 2.8, direction: -1, flare: 0.25 },
}
const FIRST_BEAT = 0.8 // the heart starts when a change to "up" is this far (0..1)
const REPAIR_SECONDS = 0.9 // from down to up: the plates come home first, then the core lights up
const CALL_SECONDS = 4.5 // without a signal the core calls for an answer this often
const SHOCK_SECONDS = 1.5 // how long the ring of light travels
const BIRTH_SECONDS = 2.8 // a new check: a beam of light that settles into its bar

// The ring turns when you drag it: it rolls on after you let go, then comes back until "now" is in front.
const ROLL_FRICTION = 1.6 // higher = it stops sooner
const HOME_SPEED = 2.2 // how quickly it comes back
const MAX_HOME_SPEED = 1.6 // radians per second: from the far side it comes back calmly too
const SWAY = 0.16 // without a visitor it turns gently left and right by this angle (radians). 0 = off
const SWAY_SECONDS = 14 // once left, right and back

// At rest "now" is in front. On wide screens the ring stands on the right, so we see it a little from its
// left side, and "now" would look far right. Turned this much further, it is in front of the core again.
const NARROW = 820 // pixels; below this the core is above the title, in the middle
const REST_ANGLE_WIDE = MathUtils.degToRad(22) // higher = "now" is further left

const MAX_PIXELS = 6_000_000 // per picture; more gets slow on ordinary graphics cards

export const BAR_COUNT = 168
export const LINE_SAMPLES = BAR_COUNT * 12 // about one per pixel on a wide screen

// One heartbeat lasts 1.1 s for a very fast site and up to 2.6 s for a slow one.
export const beatSeconds = (responseMs) => clamp(1 + (responseMs ?? 500) / 800, 1.1, 2.6)

// "lub-dub": two bumps, then rest. phase goes from 0 to 1 during one beat.
function beatShape(phase) {
  const bump = (at, width) => Math.exp(-(((phase - at) / width) ** 2))
  return bump(0.08, 0.05) + 0.55 * bump(0.27, 0.07)
}

// Read a colour from index.css, so colours are defined in one place only.
function cssColor(name) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return new Color().setStyle(value, LinearSRGBColorSpace) // "linear" = use the numbers as they are
}

// A sphere made of 320 plates that can fly off on their own when a site goes down.
// Every plate is cut into 36 small triangles, so it can bend and stay round.
function makePlateSphere() {
  const CUTS = 6
  const plates = new IcosahedronGeometry(1, 3).attributes.position
  // The final size is known, so the lists are made once at full length: much faster than growing them.
  const corners = (plates.count / 3) * CUTS * CUTS * 3
  const positions = new Float32Array(corners * 3)
  const centers = new Float32Array(corners * 3)
  const randoms = new Float32Array(corners)
  const numbers = new Float32Array(corners)
  let next = 0 // the corner we fill in next
  const plateCenters = []
  const a = new Vector3()
  const b = new Vector3()
  const c = new Vector3()
  const corner = new Vector3()

  for (let plate = 0; plate < plates.count; plate += 3) {
    a.fromBufferAttribute(plates, plate)
    b.fromBufferAttribute(plates, plate + 1).sub(a)
    c.fromBufferAttribute(plates, plate + 2).sub(a)
    const center = a.clone().addScaledVector(b, 1 / 3).addScaledVector(c, 1 / 3).normalize()
    const random = Math.random()
    plateCenters.push(center)
    // i steps along one side of the plate and j along the other.
    const add = (i, j) => {
      corner.copy(a).addScaledVector(b, i / CUTS).addScaledVector(c, j / CUTS).normalize()
      corner.toArray(positions, next * 3)
      center.toArray(centers, next * 3)
      randoms[next] = random
      numbers[next] = plate / 3
      next += 1
    }
    for (let i = 0; i < CUTS; i++) {
      for (let j = 0; j < CUTS - i; j++) {
        for (const [x, y] of [[i, j], [i + 1, j], [i, j + 1]]) add(x, y)
        if (i + j === CUTS - 1) continue // no second triangle at the edge
        for (const [x, y] of [[i + 1, j], [i + 1, j + 1], [i, j + 1]]) add(x, y)
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('aCenter', new BufferAttribute(centers, 3))
  geometry.setAttribute('aRandom', new BufferAttribute(randoms, 1))
  geometry.setAttribute('aPlate', new BufferAttribute(numbers, 1))
  return { geometry, plateCenters }
}

// One box, drawn BAR_COUNT times in a single call ("instancing").
function makeBars() {
  const box = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
  const geometry = new InstancedBufferGeometry()
  geometry.index = box.index
  geometry.setAttribute('position', box.attributes.position)
  geometry.instanceCount = BAR_COUNT
  const times = Float32Array.from({ length: BAR_COUNT }, (_, i) => (i + 0.5) / BAR_COUNT)
  geometry.setAttribute('aTime', new InstancedBufferAttribute(times, 1))
  geometry.setAttribute('aPeak', new InstancedBufferAttribute(new Float32Array(BAR_COUNT), 1))
  geometry.setAttribute('aFrom', new InstancedBufferAttribute(new Float32Array(BAR_COUNT * 2), 2))
  geometry.setAttribute('aTo', new InstancedBufferAttribute(new Float32Array(BAR_COUNT * 2), 2))
  return geometry
}

// container: the element the canvas goes into. labels: { oldest, now }, two elements that follow the ring.
// still: true for visitors who turned motion off. Returns { show, destroy }.
export function createCoreScene(container, labels, still) {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'low-power' })
  renderer.outputColorSpace = LinearSRGBColorSpace // our colours are ready for the screen: don't convert them again
  renderer.setClearColor(cssColor('--bg'))
  container.append(renderer.domElement)

  const scene = new Scene()
  const camera = new PerspectiveCamera(CAMERA_ANGLE, 1, 0.1, 60)
  camera.position.z = CAMERA_DISTANCE
  camera.updateMatrixWorld() // the labels need it before the first picture, which is the only one without motion

  const colors = { up: cssColor('--up'), down: cssColor('--down'), unknown: cssColor('--unknown') }
  // Light adds up where things overlap, like real glow.
  const glowing = { blending: AdditiveBlending, transparent: true, depthTest: false, depthWrite: false }

  // These uniforms are shared: change .value once and every material sees it.
  const shared = {
    uTime: { value: 0 },
    uBeat: { value: 0 },
    uPhase: { value: 0 },
    uBreak: { value: still ? 0 : 1.6 }, // start in pieces, then come together
    uColor: { value: colors.unknown.clone() },
    uOldColor: { value: colors.unknown.clone() },
    uChange: { value: 1 }, // 0 = the old colour everywhere, 1 = the new one everywhere
    uDirection: { value: 1 },
    uFlare: { value: 0 },
    uShock: { value: 1 }, // the ring of light: 0 = starts, 1 = gone
    uLost: { value: 0 }, // 1 = no signal: weak, broken lines
    uGlitch: { value: 0 }, // how far slices of the core jump sideways
    uClock: { value: 0 }, // real seconds (uTime almost stops without a signal)
    uCall: { value: 1 }, // the faint ring that looks for a signal: 0 = starts, 1 = gone
    uAlive: { value: 0 }, // 0 = the heart stands still, 1 = it beats
    uOpacity: { value: 1 },
    uUnroll: { value: 0 },
  }
  // A picture of 1 pixel high is the usual way to hand a long list of numbers to a shader.
  const listTexture = (length) => new DataTexture(new Float32Array(length), length, 1, RedFormat, FloatType)

  const { geometry: plateGeometry, plateCenters } = makePlateSphere()
  const lift = listTexture(plateCenters.length)
  const coreMaterial = new ShaderMaterial({
    ...glowing, side: DoubleSide, vertexShader: coreVertex, fragmentShader: coreFragment,
    uniforms: { ...shared, uLift: { value: lift } },
  })
  const glowMaterial = new ShaderMaterial({
    ...glowing, vertexShader: glowVertex, fragmentShader: glowFragment, uniforms: shared,
  })
  const line = listTexture(LINE_SAMPLES)
  // Hides a part of what is behind the core, so you see that it sits inside the ring.
  const shadeMaterial = new ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, side: DoubleSide,
    vertexShader: coreVertex, fragmentShader: coreShade,
    uniforms: { ...shared, uLift: { value: lift }, uBackground: { value: cssColor('--bg') } },
  })
  const barUniforms = {
    ...shared,
    uUp: { value: colors.up }, uDown: { value: colors.down }, uNone: { value: colors.unknown },
    uBirth: { value: 1 }, // the newest check's bar: 0 = not there yet, 1 = an ordinary bar
    uSpin: { value: 0 }, // how far the ring is turned, in radians
    uNewest: { value: -1 }, // where that bar is: 0 = oldest, 1 = now
    uMorph: { value: 1 }, uGrow: { value: still ? 1 : 0 },
    uRadius: { value: RING_RADIUS }, uSweep: { value: RING_SWEEP }, uRingHeight: { value: RING_HEIGHT },
    uFlatLength: { value: 10 }, uFlatHeight: { value: 2 }, uBars: { value: BAR_COUNT },
    uLine: { value: line }, uSamples: { value: LINE_SAMPLES },
  }
  // The ring is drawn in two halves: the back one before the core and the front one after it.
  // The front bars are solid. Their colour is added, and their alpha says how much they hide.
  const makeBarMaterial = (isFront) => new ShaderMaterial({
    transparent: true, depthTest: isFront, depthWrite: isFront,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    vertexShader: barVertex, fragmentShader: barFragment,
    uniforms: { ...barUniforms, uFront: { value: Number(isFront) } },
  })

  const core = new Mesh(plateGeometry, coreMaterial)
  core.scale.setScalar(CORE_RADIUS)
  const glow = new Mesh(new PlaneGeometry(11, 11), glowMaterial)
  const shade = new Mesh(plateGeometry, shadeMaterial)
  shade.scale.copy(core.scale)
  const bars = new Mesh(makeBars(), makeBarMaterial(false))
  const frontBars = new Mesh(bars.geometry, makeBarMaterial(true))
  bars.frustumCulled = frontBars.frustumCulled = false // the shader moves the bars, so Three.js can't know where they are
  // Nothing here sorts itself by distance, so this is the order: from the back to the front.
  ;[bars, shade, glow, core, frontBars].forEach((mesh, i) => { mesh.renderOrder = i })
  const heart = new Group().add(shade, glow, core)
  const ring = new Group().add(bars, frontBars)
  scene.add(heart, ring)

  let isReady = false // true when the graphics card has prepared the shaders
  let kind = null // 'up', 'down' or 'unknown'; null until the first show()
  let period = 1.5
  let phase = 0
  let waited = 0 // seconds since the signal was lost
  let change = 1 // like uChange, but below 0 it is still waiting to start
  let birth = 1 // like uBirth, but below 0 it is still waiting to start
  let shownKey = null
  let shownCheck = null
  const view = { width: 1, height: 1, worldPerPixel: 1 }
  const mouse = new Vector2(0, 0) // -1..1 from the middle of the screen
  const tilt = new Vector2(0, 0) // follows the mouse with a delay
  const raycaster = new Raycaster()
  const touchSphere = new Sphere(new Vector3(), CORE_RADIUS * 1.15)
  const hit = new Vector3()
  const labelPoint = new Vector3()
  let mouseOnPage = false
  let spin = 0 // the angle of the ring; it rests at restAngle()
  let spinSpeed = 0 // rolling on after a drag, in radians per second
  let homeSpeed = 0 // coming back, in radians per second
  let sinceDrag = 100 // seconds since the visitor let go
  let swayTime = 0
  // While a finger or the mouse holds the ring: { id, startX, startY, x, time, isTurning, path }.
  // path: the last moments in one direction, as { spin, time }. It gives the speed after letting go.
  let drag = null

  // The status is different from the one on screen: start the animation from the old to the new one.
  function startChange(state) {
    const { seconds, direction, flare } = CHANGES[state]
    shared.uOldColor.value.lerp(shared.uColor.value, clamp(change, 0, 1)) // also right halfway through a change
    shared.uColor.value.copy(colors[state])
    shared.uDirection.value = direction
    shared.uFlare.value = flare
    change = state === 'up' && kind === 'down' ? -REPAIR_SECONDS / seconds : 0
    if (state === 'down') shared.uShock.value = 0
    if (state === 'unknown') waited = 0
  }

  // Tell the scene what to show. slots: the BAR_COUNT slices from history.js intoSlots().
  // lineMs: the LINE_SAMPLES heights from sampleLine().
  function show({ key, state, checkId, newest, slots, lineMs, slowest, responseMs }) {
    const from = bars.geometry.attributes.aFrom
    const to = bars.geometry.attributes.aTo
    if (key !== shownKey) {
      // Another site or time range: grow or shrink every bar from its old height to the new one.
      from.array.set(to.array)
      from.needsUpdate = true
      barUniforms.uMorph.value = still || shownKey === null ? 1 : 0
    }
    if (kind !== null && key !== shownKey && !still) shared.uBreak.value = Math.max(shared.uBreak.value, 0.55)
    slots.forEach((slot, i) => {
      const height = slot.isDown ? 1 : slot.ms === null ? 0.03 : Math.max(0.03, slot.ms / slowest)
      to.setXY(i, height, slot.isDown ? 2 : slot.ms === null ? 0 : 1)
    })
    to.needsUpdate = true

    const peak = bars.geometry.attributes.aPeak
    peak.array.fill(0)
    const perBar = LINE_SAMPLES / BAR_COUNT
    lineMs.forEach((ms, i) => {
      const height = ms / slowest
      line.image.data[i] = height
      const bar = Math.floor(i / perBar)
      peak.array[bar] = Math.max(peak.array[bar], height)
    })
    peak.needsUpdate = true
    line.needsUpdate = true
    if (kind === null) {
      // The page just opened. Nothing has changed, so there is no story to play: only the pieces come together.
      shared.uOldColor.value.copy(colors[state])
      shared.uColor.value.copy(colors[state])
      waited = CHANGES.unknown.seconds
    } else if (state !== kind && !still) startChange(state)
    // The same site and range, but another newest check: it has just arrived. Opening the page or
    // choosing another site is not news. When the core turns green too, the bar waits for the first beat.
    if (key === shownKey && checkId !== shownCheck && newest >= 0 && !still) {
      const wait = state === 'up' ? Math.max(0, FIRST_BEAT - change) * CHANGES.up.seconds : 0
      birth = -wait / BIRTH_SECONDS
      barUniforms.uNewest.value = (newest + 0.5) / BAR_COUNT
    }
    kind = state
    period = beatSeconds(responseMs)
    shownKey = key
    shownCheck = checkId
    if (still && isReady) draw(0)
  }

  function resize() {
    view.width = container.clientWidth
    view.height = container.clientHeight
    view.worldPerPixel = (2 * CAMERA_DISTANCE * Math.tan(MathUtils.degToRad(CAMERA_ANGLE / 2))) / view.height
    // Draw with every real pixel of the screen (a phone has about 3 per CSS pixel), or the core is blurry.
    // Only when that is more than MAX_PIXELS in total, on big sharp monitors, draw a bit less.
    const affordable = Math.sqrt(MAX_PIXELS / (view.width * view.height))
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, affordable))
    renderer.setSize(view.width, view.height)
    camera.aspect = view.width / view.height
    camera.updateProjectionMatrix()
    if (!kind) spin = restAngle() // the first picture already shows the ring at rest
    if (kind && isReady) draw(0) // resizing empties the canvas: draw again at once, or it blinks
  }

  // Put a label at one end of the ring. side: -1 = oldest check, 1 = now.
  function placeLabel(element, side, unroll) {
    const angle = (side * RING_SWEEP) / 2 + barUniforms.uSpin.value
    const isInFront = smoothstep(-Math.cos(angle), -0.2, 0.4) // fades out behind the core
    labelPoint.set(Math.sin(angle) * RING_RADIUS, -0.16, -Math.cos(angle) * RING_RADIUS)
    ring.localToWorld(labelPoint).project(camera)
    const x = ((labelPoint.x + 1) / 2) * view.width
    const y = ((1 - labelPoint.y) / 2) * view.height
    element.style.transform = `translate(${x}px, ${y}px) translateX(-50%)`
    element.style.opacity = clamp(1 - unroll * 4, 0, 1) * smoothstep(barUniforms.uGrow.value, 0.8, 1) * isInFront
  }

  // "No signal": a strong glitch when the connection breaks. After that the core keeps calling:
  // a faint ring goes out, nothing answers, and there is a short crackle.
  function loseSignal(dt) {
    const isLost = kind === 'unknown'
    if (still) {
      shared.uLost.value = Number(isLost)
      return
    }
    shared.uClock.value = (shared.uClock.value + dt) % 1000 // small numbers stay exact on graphics cards
    shared.uLost.value = damp(shared.uLost.value, Number(isLost), isLost ? 1.6 : 3, dt)
    waited += dt
    const breaking = clamp(1 - waited / 1.3, 0, 1)
    const calling = waited - CHANGES.unknown.seconds // below 0: the colour is still draining away
    const inCall = calling > 0 ? calling % CALL_SECONDS : 0
    shared.uCall.value = isLost && calling > 0 ? Math.min(1, inCall / 2.4) : 1
    const crackle = inCall > 2.9 && inCall < 3.3 ? 0.4 : 0
    shared.uGlitch.value = damp(shared.uGlitch.value, isLost ? Math.max(breaking, crackle) : 0, 18, dt)
  }

  // Where the ring is on the screen, in pixels.
  function ringOnScreen() {
    return {
      x: view.width / 2 + ring.position.x / view.worldPerPixel,
      y: view.height / 2 - ring.position.y / view.worldPerPixel,
      radius: (RING_RADIUS * ring.scale.x) / view.worldPerPixel,
    }
  }

  function isOnRing(event) {
    if (shared.uUnroll.value > 0.2 || event.target.closest?.('a, button, .letters > *')) return false
    const { x, y, radius } = ringOnScreen()
    return Math.hypot((event.clientX - x) / (radius * 1.2), (event.clientY - y) / (radius * 0.75)) < 1
  }

  const restAngle = () => (view.width < NARROW ? 0 : REST_ANGLE_WIDE)

  // Turn the ring: by hand, then rolling on, then softly back home.
  function turnRing(dt, alive, unroll) {
    if (still) spin = restAngle()
    swayTime += dt * alive // without a signal it stands still
    if (!still && !drag) {
      sinceDrag += dt
      spin += spinSpeed * dt
      spinSpeed *= Math.exp(-ROLL_FRICTION * dt)
      // Forget full turns: they look the same as none, but scrolling down would unwind them all at once.
      spin -= Math.round(spin / (2 * Math.PI)) * 2 * Math.PI
      const home = restAngle() + SWAY * Math.sin((swayTime / SWAY_SECONDS) * 2 * Math.PI)
      // A new check: come back quickly, so the visitor sees it. Otherwise calmly, and speed up softly.
      const isArriving = birth < 1
      const wanted = (home - spin) * (isArriving ? 6 : HOME_SPEED * smoothstep(sinceDrag, 0.5, 2.5))
      homeSpeed = isArriving ? wanted : damp(homeSpeed, clamp(wanted, -MAX_HOME_SPEED, MAX_HOME_SPEED), 7, dt)
      spin += homeSpeed * dt
    }
    barUniforms.uSpin.value = spin * (1 - smoothstep(unroll, 0, 0.5)) // the flat chart isn't turned
  }

  // Move everything a little (dt = seconds since the last frame) and draw one picture.
  function draw(dt) {
    const world = view.worldPerPixel
    const bar = barUniforms
    const chartBox = still ? null : document.querySelector('.heartbeat')
    const chart = chartBox?.getBoundingClientRect()

    // 0 = ring, 1 = flat timeline. Starts when the chart is just below the screen (chart.top = begin)
    // and is finished a little before the whole chart is visible (chart.top = finish).
    const begin = view.height * 1.1
    const finish = chart ? view.height - chart.height * 0.85 : 0
    const unroll = chart ? smoothstep(begin - chart.top, 0, begin - finish) : 0
    // The chart's line appears when the bars have landed, so moving bars never cross it.
    const chartSvg = chartBox?.querySelector('svg')
    if (chartSvg) chartSvg.style.opacity = smoothstep(unroll, 0.94, 1)
    // Scrolled past it all: hide the last picture (a fast jump could leave the core in it)
    // and draw nothing, so the graphics card can rest.
    const isPast = Boolean(chart) && chart.bottom < 0
    container.style.visibility = isPast ? 'hidden' : 'visible'
    if (isPast) return

    // damp() moves a value towards its target smoothly, at the same speed on slow and fast screens.
    // Going down: the plates first burst far out, then hang there broken.
    const isBursting = kind === 'down' && change < 0.3
    const breakTarget = kind === 'down' ? (isBursting ? 1.3 : 0.5) : 0
    if (still) {
      shared.uBreak.value = breakTarget
      shared.uColor.value.copy(colors[kind])
    } else {
      shared.uBreak.value = damp(shared.uBreak.value, breakTarget, isBursting ? 7 : 2.6, dt)
      const before = change
      change = Math.min(1, change + dt / CHANGES[kind].seconds)
      shared.uShock.value = Math.min(1, shared.uShock.value + dt / SHOCK_SECONDS)
      if (kind === 'up' && before < FIRST_BEAT && change >= FIRST_BEAT) {
        // The light has reached the top: the first heartbeat, and it sends out a ring of light.
        phase = 0
        shared.uAlive.value = 1
        shared.uShock.value = 0
      }
      birth = Math.min(1, birth + dt / BIRTH_SECONDS)
      bar.uBirth.value = Math.max(0, birth)
      bar.uMorph.value = damp(bar.uMorph.value, 1, 5, dt)
      bar.uGrow.value = Math.min(1, bar.uGrow.value + dt / 2.2)
    }
    shared.uChange.value = clamp(change, 0, 1)
    loseSignal(dt)
    // No signal = no heartbeat, and time almost stands still. The heart slows down softly instead of stopping
    // at once, and on the way to "up" it rests until the first beat.
    const isResting = kind === 'unknown' || (kind === 'up' && change < FIRST_BEAT)
    shared.uAlive.value = still ? Number(!isResting) : damp(shared.uAlive.value, isResting ? 0 : 1, kind === 'unknown' ? 1.3 : 5, dt)
    const alive = shared.uAlive.value
    phase = (phase + (alive * dt) / period) % 1
    shared.uTime.value += dt * lerp(0.12, 1, alive)
    shared.uPhase.value = phase
    // The first beat is stronger: the ring of light adds to it while it is young.
    const firstBeat = kind === 'up' ? 0.7 * (1 - shared.uShock.value) ** 3 : 0
    shared.uBeat.value = damp(shared.uBeat.value, alive * beatShape(phase) * (1 + firstBeat), 30, dt)
    shared.uUnroll.value = unroll
    shared.uOpacity.value = (1 - unroll) * lerp(0.75, 1, alive)

    tilt.x = damp(tilt.x, mouse.x, 3, dt)
    tilt.y = damp(tilt.y, mouse.y, 3, dt)

    // Wide screens: the core sits to the right of the title. Narrow screens: above it.
    const narrow = view.width < NARROW
    let size = Math.min(1.12, (view.width * world) / 10.5)
    let homeY = view.height * world * 0.07
    if (narrow) {
      // Between the header and the title, as big as fits. Seen from its middle, the core with its ring
      // reaches 1.35 up and 1.6 down (times size), and below that there are the labels.
      const title = document.querySelector('.hero-title')
      const top = 56
      const bottom = (title ? title.getBoundingClientRect().top + window.scrollY : view.height * 0.55) - 20
      const space = Math.max(120, bottom - top) * world
      size = Math.min(0.78, (view.width * world) / 5.6, space / 2.95)
      homeY = (view.height / 2 - top) * world - 1.35 * size - (space - 2.95 * size) / 2
    }
    // Wide screens: right of the title, but not close to the edge: the empty space on both sides of the ring
    // should look equal. The ring reaches 2.55 times size to the side and always stays inside the gutter.
    const gutter = Math.max(16, view.width * 0.05) * world
    const homeX = narrow ? 0 : Math.min(view.width * world * 0.225, (view.width * world) / 2 - gutter - 2.55 * size)
    const scrolled = still ? 0 : window.scrollY * world

    heart.position.set(homeX, homeY + scrolled * 0.55, -7 * unroll)
    heart.scale.setScalar(size)
    core.rotation.set(0.35 - tilt.y * 0.35, shared.uTime.value * 0.12 + tilt.x * 0.6, -0.3)
    shade.rotation.copy(core.rotation)
    core.updateWorldMatrix(true, false)

    // The ring: from its place around the core to exactly behind the chart (measured in pixels above).
    const flat = { x: 0, y: 0 }
    if (chart) {
      const length = view.width * world - gutter
      flat.x = length / 2 - (view.width / 2) * world
      flat.y = (view.height / 2 - (chart.bottom - CHART_BOTTOM)) * world
      bar.uFlatLength.value = length
      bar.uFlatHeight.value = (chart.height - CHART_BOTTOM - CHART_TOP) * world
    }
    turnRing(dt, alive, unroll)
    const rest = 1 - unroll
    const ringSize = lerp(size, 1, unroll)
    ring.position.set(lerp(homeX, flat.x, unroll), lerp(homeY + scrolled * 0.55 - 0.3 * size, flat.y, unroll), 0)
    ring.scale.setScalar(ringSize)
    ring.rotation.set((0.36 - tilt.y * 0.16) * rest, tilt.x * 0.22 * rest, (-0.13 + tilt.x * 0.03) * rest)
    ring.updateWorldMatrix(true, false)
    placeLabel(labels.oldest, -1, unroll)
    placeLabel(labels.now, 1, unroll)

    // Which point of the sphere is under the mouse? null = none.
    let touch = null
    if (mouseOnPage) {
      raycaster.setFromCamera(mouse, camera)
      touchSphere.center.copy(heart.position)
      touchSphere.radius = CORE_RADIUS * 1.15 * size
      if (raycaster.ray.intersectSphere(touchSphere, hit)) touch = core.worldToLocal(hit).normalize()
    }
    // Every plate moves on its own, so the ones the mouse has left sink back softly behind it.
    const lifts = lift.image.data
    plateCenters.forEach((center, i) => {
      const target = touch ? Math.max(0, 1 - center.distanceTo(touch) / TOUCH_SIZE) : 0
      lifts[i] = damp(lifts[i], target, target > lifts[i] ? LIFT_SPEED : SETTLE_SPEED, dt)
    })
    lift.needsUpdate = true
    renderer.render(scene, camera)
  }

  function onPointerMove(event) {
    if (event.pointerType === 'touch') return // on phones a finger scrolls; don't tilt with it
    mouse.set((event.clientX / view.width) * 2 - 1, 1 - (event.clientY / view.height) * 2)
    mouseOnPage = true
    if (!drag) document.body.style.cursor = isOnRing(event) ? 'grab' : ''
  }
  function onDragStart(event) {
    if (drag || event.button !== 0 || !isOnRing(event)) return
    drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x: event.clientX, time: event.timeStamp, isTurning: false, path: [] }
    spinSpeed = homeSpeed = 0 // a hand on the ring stops it
  }
  function onDragMove(event) {
    if (event.pointerId !== drag?.id) return
    if (!drag.isTurning) {
      // A finger that moves up or down wants to scroll. Only a sideways move turns the ring.
      const sideways = Math.abs(event.clientX - drag.startX)
      if (sideways < 6 || sideways < Math.abs(event.clientY - drag.startY)) return
      drag.isTurning = true
      document.body.style.cursor = 'grabbing'
    }
    // The front of the ring follows the finger, and the front moves left when the angle grows.
    const step = -(event.clientX - drag.x) / ringOnScreen().radius
    if (step === 0) return
    const { path } = drag
    // The other direction: forget the way before it, or the ring would roll on the wrong way.
    if (path.length > 1 && step * (path.at(-1).spin - path.at(-2).spin) < 0) path.splice(0, path.length - 1)
    if (path.length === 0) path.push({ spin, time: drag.time })
    spin += step
    path.push({ spin, time: event.timeStamp })
    while (path.length > 2 && event.timeStamp - path[0].time > 80) path.shift() // only the last moments count
    drag.x = event.clientX
    drag.time = event.timeStamp
  }
  function onDragEnd(event) {
    if (event.pointerId !== drag?.id) return
    sinceDrag = 0
    // Roll on as fast as the hand moved. Held still before letting go: don't roll on.
    if (drag.path.length > 1 && event.timeStamp - drag.time < 100) {
      const [first, last] = [drag.path[0], drag.path.at(-1)]
      spinSpeed = clamp((last.spin - first.spin) / Math.max(0.016, (last.time - first.time) / 1000), -9, 9)
    }
    drag = null
    document.body.style.cursor = ''
  }
  // Don't select text while turning the ring with the mouse.
  function onSelectStart(event) {
    if (drag) event.preventDefault()
  }
  const listeners = [
    ['pointerdown', onDragStart], ['pointermove', onDragMove], ['pointerup', onDragEnd], ['pointercancel', onDragEnd],
    ['selectstart', onSelectStart],
  ]
  function onPointerLeave() {
    mouseOnPage = false
  }

  const observer = new ResizeObserver(resize)
  observer.observe(container)
  resize()
  let last = 0
  if (!still) {
    window.addEventListener('pointermove', onPointerMove)
    for (const [name, listener] of listeners) window.addEventListener(name, listener)
    document.documentElement.addEventListener('pointerleave', onPointerLeave)
    // Called before every screen refresh. The browser pauses it while the tab is hidden.
    renderer.setAnimationLoop((time) => {
      const dt = Math.min(0.05, (time - last) / 1000)
      last = time
      if (kind && isReady) draw(dt)
    })
  }
  // Preparing the shaders takes a moment. Doing it in the background keeps the page from freezing meanwhile.
  let isDestroyed = false
  renderer.compileAsync(scene, camera).then(() => {
    if (isDestroyed) return
    isReady = true
    if (kind) draw(0)
  })

  return {
    show,
    destroy() {
      isDestroyed = true
      renderer.setAnimationLoop(null)
      observer.disconnect()
      document.querySelector('.heartbeat svg')?.style.removeProperty('opacity') // no scene: the chart must be visible
      window.removeEventListener('pointermove', onPointerMove)
      for (const [name, listener] of listeners) window.removeEventListener(name, listener)
      document.body.style.cursor = ''
      document.documentElement.removeEventListener('pointerleave', onPointerLeave)
      for (const mesh of [core, shade, glow, bars, frontBars]) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
      line.dispose()
      lift.dispose()
      renderer.dispose()
      renderer.forceContextLoss() // give the graphics memory back now, not "some time later"
      renderer.domElement.remove()
    },
  }
}
