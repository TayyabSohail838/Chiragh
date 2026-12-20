# Design Document — AI Traffic Management System (Landing Page)

> Status: Draft v0.2 · Last updated: 2026-12-20
> Product name: **TBD** (placeholder `[PRODUCT]` used below)
> Scope: Landing page with an interactive 3D city-traffic background, scroll-driven camera story, HUD controls and content sections.

---

## 1. Overview

### 1.1 Product summary
An AI-powered traffic management system that controls traffic lights based on **real-time traffic density** and **time of day**. Instead of fixed timers, the AI counts how many vehicles are waiting in each direction and decides how long each signal stays green. It also clears a path for emergency vehicles.

### 1.2 Landing page concept
The whole landing page sits on a **live 3D "digital twin" of a city**: a 2×2 grid of intersections in a neon-cyan hologram style. Cars flow, stop and queue; the AI visibly detects them and changes the lights. Visitors can click cars, lights and roads to see what the AI is thinking, switch between **AI and Fixed timer** to see the difference, and **send an ambulance** to watch the AI clear a green corridor.

As the visitor scrolls, the **camera tells the story**: each content section moves the camera to a new shot of the city.

### 1.3 Decisions locked
| Topic | Decision |
|---|---|
| Rendering | **Three.js, true 3D**, with bloom post-processing |
| City size | **2×2 grid** (4 intersections, coordinated "green wave") |
| Visual style | **Neon cyan hologram** (dark navy, cyan glow, red detection rings) |
| Click info | **Floating holo card** next to the object, joined by a glowing leader line |
| Scroll behavior | **Camera tells a story**: each section has its own camera shot and city state |
| Extra features | **AI vs Fixed timer switch**, **Ambulance priority** |
| Controls | **Bottom HUD bar**, always visible |
| Stack | **Next.js + React Three Fiber** (+ drei, postprocessing) |

### 1.4 Goals
- Explain the product **visually** within 10 seconds, before any reading.
- Make the AI's decisions understandable through clicking and comparing.
- Feel premium: cinematic camera, smooth glow, polished micro-interactions.
- 60 fps on a mid-range laptop; usable on mid-range phones.

### 1.5 Non-goals (for now)
- Real camera feeds or trained models (AI logic is simulated in the browser).
- Backend, accounts or database.

---

## 2. Visual Design System

### 2.1 Color tokens
| Token | Hex | Usage |
|---|---|---|
| `--bg-void` | `#020814` | Page and sky background |
| `--bg-deep` | `#030B1A` | Ground plane |
| `--road` | `#0A1A2F` | Road surface |
| `--cyan` | `#00E5FF` | Primary glow: road edges, lane lines, buildings, UI accents |
| `--cyan-soft` | `#00E5FF33` | Borders, grid lines, inactive states |
| `--blue` | `#2F7BFF` | Secondary glow, building fills, gradients |
| `--red` | `#FF3B4E` | Detection rings, red signals, warnings |
| `--amber` | `#FFB020` | Amber signals |
| `--green` | `#22FF88` | Green signals, "AI wins" numbers |
| `--ambulance` | `#FF2D55` ↔ `#2F7BFF` | Ambulance flashing light (alternates) |
| `--text-1` | `#E6F7FF` | Headings, main text |
| `--text-2` | `#7FA6C2` | Secondary text, labels |
| `--glass` | `rgba(6, 20, 40, 0.55)` | Cards, HUD (+ `backdrop-filter: blur(14px)`) |

**Rule:** cyan is the brand color. Red, amber and green are only for signal states and data, never decoration.

### 2.2 Typography
| Role | Font | Size (desktop / mobile) | Notes |
|---|---|---|---|
| Display (hero) | **Orbitron** 700 | 64 / 36 px | Uppercase, letter-spacing 0.04em, cyan text-shadow glow |
| H2 section | **Space Grotesk** 600 | 40 / 28 px | |
| H3 card | Space Grotesk 600 | 20 / 18 px | |
| Body | **Inter** 400 | 17 / 15 px | line-height 1.6, `--text-2` |
| Data / numbers | **JetBrains Mono** 500 | 14–32 px | Tabular numbers, used in HUD and holo cards |
| Label / eyebrow | JetBrains Mono 500 | 12 px | Uppercase, letter-spacing 0.15em, cyan |

### 2.3 UI building blocks
- **Glass panel:** `--glass` fill, 1px `--cyan-soft` border, 12px radius, blur 14px, inner top highlight `inset 0 1px 0 #ffffff10`.
- **Corner brackets:** thin cyan L-shapes on panel corners (HUD / sci-fi look) instead of full borders on important cards.
- **Glow button (primary):** cyan fill, dark text, `box-shadow: 0 0 24px #00E5FF66`; hover → glow grows, 1px lift.
- **Ghost button (secondary):** transparent, cyan border, cyan text; hover → faint cyan fill.
- **Eyebrow label** above each heading, e.g. `// 02 — THE PROBLEM`.
- **Scanline shimmer:** a faint diagonal light sweep on panels every ~6 s (subtle, disabled for reduced motion).
- **Icons:** Lucide, 1.5px stroke, cyan.

### 2.4 3D scene look
- Ground: dark plane with a faint cyan grid (fades out with distance).
- Roads: dark surface, glowing cyan edge lines, dashed lane markings, glowing zebra crosswalks.
- Buildings: extruded boxes, translucent blue fill + bright cyan wireframe edges, random heights; a few have antenna lights blinking.
- Vehicles: low-poly cars with emissive cyan outline; headlights/taillights as small emissive points.
- Detection ring: red ring on the ground under each detected car, slow pulse.
- Signals: poles with 3-light heads; active light emissive + small point glow.
- Sensors: small cameras on poles with a faint cyan cone when "AI vision" is shown.
- Atmosphere: exponential fog in `--bg-void`, so the city fades at the edges and blends into the page.
- Post-processing: **Bloom** (threshold so only emissive parts glow), slight **vignette**, very light **chromatic aberration** on edges.

---

## 3. Page Layout & Layering

```
┌───────────────────────────────────────────────┐
│ Layer 3: Holo cards / tooltips (fixed)        │
├───────────────────────────────────────────────┤
│ Layer 2: Top nav + Bottom HUD (fixed)         │
├───────────────────────────────────────────────┤
│ Layer 1: Content sections (scroll)            │
├───────────────────────────────────────────────┤
│ Layer 0: 3D canvas (fixed, full screen)       │
└───────────────────────────────────────────────┘
```

| Layer | CSS | Notes |
|---|---|---|
| 0 — R3F `<Canvas>` | `position: fixed; inset: 0; z-index: 0` | Never scrolls |
| 1 — Content | `position: relative; z-index: 1; pointer-events: none` | Cards/buttons inside get `pointer-events: auto` |
| 2 — Nav + HUD | `position: fixed; z-index: 10` | Always on top of content |
| 3 — Holo cards | `position: fixed; z-index: 20` | Positioned from 3D → screen coordinates |

### 3.1 Click-through rule
- Content wrapper is `pointer-events: none`; only cards, buttons and links are clickable.
- Each section keeps content to **one side** (left or right) so the other side of the city stays clickable.
- A small hint chip in the hero: `◉ Click anything in the city`.

### 3.2 Readability over the 3D scene
- A soft radial gradient (`--bg-void` → transparent) sits behind text blocks only.
- The city dims to ~60% brightness while a text-heavy section is centered, and returns to full brightness between sections.

---

## 4. Top Navigation

```
┌──────────────────────────────────────────────────────────────┐
│ ◈ [PRODUCT]     How it works   Demo   Impact   [Request Demo]│
└──────────────────────────────────────────────────────────────┘
```
- Transparent at top; becomes glass panel after 40px of scroll.
- Logo: simple hexagon/signal mark in cyan + wordmark.
- Links scroll smoothly to sections (and trigger the matching camera shot).
- Active section link gets a cyan underline that glows.
- Mobile: logo + hamburger → full-screen glass menu.

---

## 5. Bottom HUD Bar

Always visible, centered, max-width 880px, 16px from bottom.

```
┌──────────────────────────────────────────────────────────────────────┐
│ ◉ LIVE │ [ AI ●│ Fixed ] │ AVG WAIT  08.4s ▼42% │ FLOW 38/min │ [🚑 SEND AMBULANCE] │
└──────────────────────────────────────────────────────────────────────┘
```

| Element | Behavior |
|---|---|
| **◉ LIVE** | Pulsing dot; shows simulation is running. Click → pause/resume |
| **AI / Fixed toggle** | Segmented switch with sliding glow pill. Switching mode: city flashes a soft cyan wave from the center, a toast says "Switched to Fixed timer: every light gets 20s" |
| **AVG WAIT** | Live average wait (mono, counts smoothly). Delta vs the other mode: green `▼42%` in AI mode, red `▲` in Fixed |
| **FLOW** | Vehicles passing per minute |
| **🚑 SEND AMBULANCE** | Red/blue glowing button; disabled with a cooldown ring while an ambulance is active |

- Expand arrow (▴) opens a **mini chart** above the HUD: last 60 s of wait time, AI line in cyan vs Fixed line in red (ghost line from the last Fixed run).
- Mobile: HUD collapses to `[AI|Fixed]  08.4s  [🚑]`; tap to expand.
- The HUD fades in after the hero intro animation finishes.

---

## 6. Floating Holo Cards (Click Info)

### 6.1 Anatomy
```
      🚗
       ╲   (glowing leader line, follows the object)
        ╲
   ┌────────────────────────┐
   │ VEHICLE  #042    ✕     │  ← eyebrow + id + close
   │────────────────────────│
   │ STATUS   ● Waiting     │
   │ WAIT     12.4 s        │
   │ SPEED    0 km/h        │
   │ LANE     North → 2     │
   │ SEEN BY  Sensor N-1    │
   └────────────────────────┘
```
- Glass panel with corner brackets, 240px wide.
- **Leader line:** SVG line from the card to the object's screen position, cyan, with a small dot on the object. Card stays attached as the object moves (updated every frame).
- **Open animation (180ms):** line draws first, then card scales from 0.96 and fades in, rows type in one by one (mono "typing" effect, 20ms per row).
- Only **one card open** at a time; clicking another object moves it. Click empty space or ✕ / Esc to close.
- Card flips side automatically to stay on screen.

### 6.2 Card content per object
| Object | Hover | Card content |
|---|---|---|
| **Car** | Outline brightens, ring pulses faster | Status, wait time, speed, lane, which sensor detected it |
| **Traffic signal** | Signal head glows | Phase (N–S green), **countdown ring**, cars counted per direction as mini bars, AI reason in plain words: *"North has 9 cars waiting, East has 2 → North gets 24s green"* |
| **Road / lane** | Lane surface tints by density | Queue length, avg wait, density % bar |
| **Ambulance** | Siren lights flash faster | ETA to destination, signals cleared so far (e.g. 3/4), time saved vs Fixed |
| **Sensor pole** | Cone appears | "Sensor N-1 · tracking 7 vehicles"; toggles **AI vision** (all rings + cones + IDs on screen) |
| **Building** | Faint edge glow | Only the "Control Center" building is clickable → "[PRODUCT] Control Center · 4 junctions · uptime 99.9%" |

### 6.3 Cursor
- Custom cursor over the canvas: small cyan crosshair; becomes a **target bracket** `[ ]` when hovering a clickable object (snaps around it).
- Normal cursor over content and HUD.

---

## 7. Scroll Story (Camera Shots)

Scrolling moves the camera between preset shots with smooth easing (GSAP ScrollTrigger or drei `ScrollControls`). City state also changes per section.

| # | Section | Camera shot | City state |
|---|---|---|---|
| 0 | **Intro (load)** | Starts high and far, fades in from black, glides down into the hero shot (2.5s) | Roads draw in as glowing lines, then buildings rise, then cars spawn |
| 1 | **Hero** | Wide aerial at ~50° tilt, very slow auto-orbit | Normal traffic, AI mode |
| 2 | **The Problem** | Low angle on one junction | Forced **Fixed** mode, long queues, red rings everywhere, wait counter climbs (red) |
| 3 | **How it works — Detect** | Close-up on a sensor pole | AI vision on: cones + IDs + rings |
| 4 | **How it works — Decide** | Hover above one signal | Floating mini panel above the junction shows counts + chosen green time |
| 5 | **How it works — Control** | Pull back to the 2×2 grid | A cyan pulse travels along the road showing the **green wave** across junctions |
| 6 | **Live Demo** | Hero-like wide shot, user can **orbit** with drag | Full interactivity, HUD highlighted with a glow pulse ("try it") |
| 7 | **Emergency priority** | Chase camera behind an auto-sent ambulance | Signals turn green ahead of it one by one |
| 8 | **Impact** | High top-down | Traffic flows smoothly; numbers count up in content cards |
| 9 | **CTA** | Slow pull-back + rise, city calm | Light traffic, everything green-ish and calm |

Rules:
- If the user clicked an object, scrolling closes the holo card first.
- If the user is dragging/orbiting in the Demo section, scroll still wins when they scroll.
- Reduced motion: instant cuts between shots (no fly), no auto-orbit.

---

## 8. Landing Page Content (Section by Section)

Content sits on one side with ~45% max width; the other side shows the city.

### 8.1 Hero (left aligned)
```
// AI TRAFFIC CONTROL
TRAFFIC LIGHTS
THAT THINK.
[PRODUCT] reads live traffic and times every signal in real time,
so cities move faster, safer and cleaner.

[ See it work ↓ ]   [ Request a demo ]

◉ Click anything in the city
```
- Headline lines reveal with a mask slide-up (stagger 80ms).
- "THINK." has a cyan gradient + glow.

### 8.2 The Problem (right aligned)
- Eyebrow `// 01 — THE PROBLEM`
- H2: "Fixed timers don't see traffic."
- 3 stat chips (placeholder numbers, replace with real sources): hours lost in traffic, fuel wasted, empty-road green time.
- Linked to the city: queues grow while this section is on screen.

### 8.3 How It Works (3 steps, pinned)
Section is **pinned** while the user scrolls through 3 steps; the camera changes per step.

| Step | Icon | Title | Text |
|---|---|---|---|
| 01 | 👁 eye/scan | **Detect** | Cameras and AI count every vehicle in every lane. |
| 02 | 🧠 chip | **Decide** | The AI scores each direction by queue size and wait time and picks the green time. |
| 03 | ⚡ signal | **Control** | Signals switch instantly and coordinate a green wave across junctions. |

- A vertical progress line with 3 nodes on the left; the active node glows.

### 8.4 Live Demo
- H2: "Take control."
- Short instructions with key hints:
  - Click a light → see why it's green
  - Switch **AI / Fixed** in the HUD → watch the wait time
  - **Send an ambulance** → watch the corridor clear
- The HUD pulses once when this section enters.

### 8.5 Emergency Priority
- H2: "Every second counts."
- Text: when an ambulance is detected, the AI turns its path green, junction by junction.
- A small live readout: "Corridor cleared: 4/4 · Time saved: 38s".

### 8.6 Impact
- 3–4 big mono numbers that count up (placeholder, mark as "simulated" until real pilot data):
  - `−42%` average wait
  - `+31%` vehicles per hour
  - `−18%` idle emissions
  - `< 1s` decision time
- Footnote: "Figures from in-browser simulation."

### 8.7 Features grid (2×3 glass cards)
Density detection · Time-of-day profiles · Emergency priority · Green-wave coordination · Pedestrian safety · City dashboard.
Hover: card lifts 4px, corner brackets extend, icon glows.

### 8.8 CTA
- H2: "Bring smart signals to your city."
- Email field + glow button `[ Request a demo ]`, secondary `Contact us`.

### 8.9 Footer
Glass strip: logo, links, socials, © line. City is calm and dim behind it.

---

## 9. Simulation

### 9.1 World
- 2×2 grid of 4-way junctions (J1–J4), 2 lanes per direction, crosswalks on all sides.
- Block size ~120 units; road width ~24 units.
- 1 "Control Center" building (taller, with a rotating beacon on top).
- Ambulance spawns at a hospital marker on the map edge and drives to a destination on the opposite edge, passing through at least 2 junctions.

### 9.2 Entities
| Entity | Properties | Behavior |
|---|---|---|
| **Vehicle** | id, lane, position, speed, maxSpeed, waitTime | Follows lane path, car-following (keeps safe gap), stops at red/amber |
| **Ambulance** | extends Vehicle + `emergency: true` | Faster, flashing lights, sends priority request to signals ahead |
| **Lane** | id, direction, path, stopLine, queue[] | Reports queue length and density |
| **Signal** | id, junction, approach, state (R/A/G), timer | Set by the active controller |
| **Junction** | id, signals[], phase, controller | Runs one phase at a time (N–S or E–W) |
| **Sensor** | position, cone | Visual; "detects" vehicles in its cone |

### 9.3 Vehicle movement
- Spawn at map edges (rate depends on scroll section / demo state).
- Car-following: brake if gap < safe distance, else accelerate.
- Stop line: stop on red; stop on amber if able to stop safely.
- Turns at junctions: straight 70%, left 15%, right 15%. Smooth turn along a curve.
- **Yield to ambulance:** cars in the ambulance's lane ahead shift slightly to the side.

### 9.4 Performance in 3D
- Cars rendered with **InstancedMesh** (one draw call for all cars).
- Detection rings also instanced.
- Simulation logic runs in plain TypeScript (outside React state); R3F `useFrame` reads it and updates instance matrices.
- Max cars: desktop ~120, mobile ~40.

---

## 10. AI Controller Logic

### 10.1 Inputs per approach
`queueLength`, `avgWaitTime`, `emergencyApproaching`, `timeOfDay` (fixed to "day" for now, slider can come later).

### 10.2 Decision rule
```
score(approach) = queueLength * W_QUEUE + avgWaitTime * W_WAIT

if emergencyApproaching(approach):
    switch to that approach as soon as amber allows → EMERGENCY_GREEN

nextGreen = approach with highest score
greenTime = clamp(BASE_TIME + queueLength * SECONDS_PER_CAR, MIN_GREEN, MAX_GREEN)
```
- **Green wave:** when J1 gives green east-bound, J2 (east of J1) gets a head start offset by travel time between them.
- Wait weight prevents any direction waiting forever.
- Fixed amber between every change.

### 10.3 Constants (tune later)
| Constant | Value |
|---|---|
| `MIN_GREEN` | 6 s |
| `MAX_GREEN` | 40 s |
| `AMBER_TIME` | 3 s |
| `BASE_TIME` | 12 s |
| `SECONDS_PER_CAR` | 2 s |
| `W_QUEUE` | 1.0 |
| `W_WAIT` | 0.15 |
| `EMERGENCY_DETECT_DISTANCE` | 2 blocks ahead |

### 10.4 AI vs Fixed mode
- **Fixed:** every phase gets 20 s green, no emergency handling (ambulance waits at red).
- **AI:** rule above.
- Stats tracked per mode: average wait, flow per minute, longest queue, ambulance travel time.
- The HUD shows the % difference using the last run of the other mode.

### 10.5 Ambulance flow
1. User presses **🚑 Send Ambulance** in the HUD.
2. Camera does a short glide to the hospital marker (skipped if user is mid-section reading; then a small "Ambulance dispatched" toast with a `Follow` button).
3. Ambulance drives with red/blue flashing lights and a siren-ring ripple on the ground.
4. Each junction ahead turns green ~2 blocks before it arrives; a cyan **corridor line** lights up along its path.
5. On arrival: toast "Arrived in 24s · 38s faster than Fixed timer".
6. In **Fixed** mode, the ambulance waits at red lights; the toast shows the delay in red.

---

## 11. Motion & Micro-interactions

| Moment | Animation | Duration / easing |
|---|---|---|
| Page load | Black → roads draw as lines → buildings rise → cars spawn → hero text reveals → HUD slides up | ~3 s total, `power3.out` |
| Hover object | Outline + bloom increase, cursor snaps to bracket | 120 ms |
| Holo card open | Line draws → card scale/fade → rows type in | 180 ms + 20 ms/row |
| Mode switch | Cyan ripple from city center, HUD numbers re-count | 600 ms |
| Signal change | Light cross-fades, small glow pop | 200 ms |
| Section change | Camera fly with ease-in-out | 1.2–1.6 s, `power2.inOut` |
| Stats | Numbers tween to new values (no jumping) | 400 ms |
| Buttons | Glow grows, 1px lift | 150 ms |

Rule: nothing important happens instantly or too slowly; most UI motion is 120–300 ms, camera motion 1–2 s.

---

## 12. Technical Architecture

### 12.1 Stack
- **Next.js (App Router) + TypeScript**
- **@react-three/fiber**, **@react-three/drei** (camera controls, Html, instances)
- **@react-three/postprocessing** (Bloom, Vignette, ChromaticAberration)
- **GSAP + ScrollTrigger** (scroll-driven camera + section pinning)
- **Zustand** (shared UI state: mode, selected object, stats)
- **Tailwind CSS** (UI styling with the tokens above)
- Fonts via `next/font` (Orbitron, Space Grotesk, Inter, JetBrains Mono)

### 12.2 Folder structure
```
/app
  page.tsx                 # landing page
  layout.tsx
/components
  /scene
    CityCanvas.tsx         # <Canvas>, lights, fog, postprocessing
    Ground.tsx
    Roads.tsx
    Buildings.tsx
    Vehicles.tsx           # InstancedMesh, reads sim state in useFrame
    Signals.tsx
    Sensors.tsx
    Ambulance.tsx
    DetectionRings.tsx
    CameraRig.tsx          # scroll-driven shots
  /ui
    Nav.tsx
    HUD.tsx
    HoloCard.tsx
    LeaderLine.tsx
    Cursor.tsx
    Toast.tsx
  /sections
    Hero.tsx  Problem.tsx  HowItWorks.tsx  Demo.tsx
    Emergency.tsx  Impact.tsx  Features.tsx  CTA.tsx  Footer.tsx
/sim
  engine.ts                # fixed-step update loop
  world.ts                 # grid, lanes, junctions
  vehicle.ts  ambulance.ts  signal.ts  junction.ts  sensor.ts
  aiController.ts
  fixedController.ts
  spawner.ts
  stats.ts
  config.ts
/store
  useSimStore.ts           # mode, selection, stats (Zustand)
/lib
  cameraShots.ts           # positions/targets per section
  project.ts               # 3D → screen coords for holo cards
```

### 12.3 Data flow
```
sim/engine (fixed 60Hz step, plain TS)
      │  reads mode from store, writes stats to store (throttled 4×/s)
      ▼
scene components (useFrame) → update meshes from sim state
      │
      ▼
UI (HUD, HoloCard) ← Zustand store (mode, selectedId, stats)
```
- The simulation never depends on React; React only renders it.
- Clicking a 3D object → `setSelected(id)` → HoloCard reads the object's live position each frame.

---

## 13. Responsive, Performance & Accessibility

### 13.1 Breakpoints
| Width | Changes |
|---|---|
| ≥ 1280 | Full layout, 120 cars, all post-processing |
| 768–1279 | Content width 55%, 80 cars |
| < 768 | Content full width at bottom, city above; HUD collapsed; 40 cars; no chromatic aberration; lower bloom resolution; camera shots simplified |

### 13.2 Performance budget
- 60 fps desktop, ≥ 40 fps mid-range phone.
- DPR capped at `[1, 1.75]`.
- Instanced meshes for cars and rings; merged static geometry for roads/buildings.
- Pause rendering when tab hidden or canvas off-screen.
- Adaptive quality: drei `PerformanceMonitor` lowers DPR / bloom / car count if fps drops.
- Lazy-load the 3D scene; show the intro loader (glowing line drawing a road) meanwhile.

### 13.3 Accessibility
- `prefers-reduced-motion`: no auto-orbit, instant camera cuts, no scanlines, slow traffic.
- Canvas is `aria-hidden`; every insight from the city also exists in text (content sections, HUD labels).
- HUD and holo cards keyboard accessible (Tab, Enter, Esc); `aria-live="polite"` for stats/toasts.
- Text contrast ≥ 4.5:1 on glass panels (use the radial backing gradient).
- Fallback: if WebGL is unavailable, show a static rendered image of the city.

---

## 14. Open Items
| # | Item | Notes |
|---|---|---|
| 1 | Product name + logo | Needed for nav, hero, footer |
| 2 | Real impact numbers | Replace simulated figures with sources or pilot results |
| 3 | Density heatmap / time slider | Not selected now; can be added to the HUD later |
| 4 | Demo request form backend | Email service or form tool |

---

## 15. Build Plan

| # | Milestone | Done when |
|---|---|---|
| 1 | Scene setup | R3F canvas, fog, ground grid, bloom; camera at hero shot |
| 2 | City | 2×2 roads, lanes, crosswalks, buildings, Control Center |
| 3 | Traffic | Instanced cars spawn, follow lanes, keep gaps, turn |
| 4 | Signals + controllers | Fixed and AI controllers; cars queue at red; green wave |
| 5 | Ambulance | Dispatch, corridor clearing, yield behavior, arrival stats |
| 6 | Interactions | Hover, custom cursor, holo cards with leader lines |
| 7 | HUD | Mode toggle, live stats, mini chart, ambulance button, toasts |
| 8 | Scroll story | Camera shots per section, pinned How It Works, city states |
| 9 | Content sections | All sections styled with the design system |
| 10 | Intro + polish | Load sequence, micro-interactions, sound off by default |
| 11 | Responsive + perf | Breakpoints, adaptive quality, reduced motion, WebGL fallback |

---

## 16. Success Criteria
- A first-time visitor understands "the AI gives green to the busier road" within 10 seconds.
- Switching to Fixed visibly increases queues and the HUD wait number within 15 seconds.
- An ambulance in AI mode never stops at a red light.
- 60 fps desktop with ~100 cars; no layout jumps; all text readable over the city.