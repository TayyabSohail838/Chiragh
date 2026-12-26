// The live junction: four roads, one camera feed each, and which one is green. Times are in seconds.
import { RULES, greenForArea, areaUsed } from './sim.js';

export const NAMES = ['School road', 'Market road', 'Main road', 'Canal road'];
const YELLOW = 3, ALL_RED = 2, STALE = 15; // A road with no picture for this long is left out of the turns.

/**
 * One camera over the whole junction: which road a vehicle belongs to, or -1 in the middle, where it is already crossing.
 * corners: the four corners of the crossing. Road i comes in between corner i and corner i + 1.
 */
export function roadAt(x, y, [cx, cy], corners) {
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = corners[i], [bx, by] = corners[(i + 1) % 4], a = [ax - cx, ay - cy], b = [bx - cx, by - cy], p = [x - cx, y - cy];
    const d = a[0] * b[1] - a[1] * b[0], u = (p[0] * b[1] - p[1] * b[0]) / d, v = (a[0] * p[1] - a[1] * p[0]) / d;
    if (u >= 0 && v >= 0) return u + v < 0.5 ? -1 : i; // u + v is 0 in the centre and 1 on the edge.
  }
  return -1;
}

export function createJunction() {
  const roads = NAMES.map(() => null), log = [];
  let road = null, phase = 'red', until = 0, since = 0;
  const live = (i, now) => roads[i] !== null && now - roads[i].seenAt <= STALE;
  // Seen in two of the last looks, so one wrong box does not stop the whole junction.
  const urgent = (i, now) => live(i, now) && roads[i].ambulance.filter(Boolean).length >= 2;
  // The middle of the last 3 looks, so one missed vehicle does not change the light.
  const area = (i) => { const a = [...(roads[i]?.recent ?? [])].sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : 0; };

  function choose(now) {
    const on = [0, 1, 2, 3].filter((i) => live(i, now));
    if (!on.length) { road = null; phase = 'red'; return; }
    const red = (i) => now - roads[i].redSince, need = (i) => greenForArea(area(i));
    const late = on.filter((i) => i !== road && red(i) >= RULES.maxWait + (need(i) ? 0 : 15)).sort((a, b) => red(b) - red(a));
    const hurry = on.find((i) => urgent(i, now));
    let best = hurry ?? late[0], why = hurry === undefined ? 'late' : 'ambulance';
    if (best === undefined) { let top = 0; why = 'most'; for (const i of on) { const score = need(i) && need(i) + red(i) * 0.45; if (score > top) { top = score; best = i; } } }
    if (best === undefined) { best = on.find((i) => i > (road ?? -1)) ?? on[0]; why = 'empty'; }
    road = best; phase = 'green'; since = now; until = now + Math.max(RULES.minGreen, need(best));
    log.unshift({ road, why, green: Math.round(until - now), counts: roads[road].counts }); log.length = Math.min(log.length, 6);
  }

  function tick(now) {
    if (road === null) return choose(now);
    if (phase === 'green') {
      const others = [0, 1, 2, 3].some((i) => i !== road && live(i, now) && area(i));
      const hurry = [0, 1, 2, 3].find((i) => urgent(i, now));
      if (hurry === road) { if (until - now < 4) until = now + 4; return; } // Hold green until the ambulance has gone.
      if (hurry !== undefined && now - since >= 4) until = now;
      else if (live(road, now) && !others) { if (until - now < 3) until = now + 3; return; } // Nobody else is waiting: stay green.
      else if (!live(road, now) || (!area(road) && now - since >= RULES.minGreen)) until = now; // Do not waste green.
      if (now >= until) { phase = 'yellow'; until = now + YELLOW; }
    } else if (now >= until) {
      if (phase === 'yellow') { phase = 'red'; until = now + ALL_RED; if (roads[road]) roads[road].redSince = now; }
      else choose(now);
    }
  }

  return {
    see(i, counts, now) {
      const r = (roads[i] ??= { recent: [], ambulance: [], redSince: now });
      r.counts = counts; r.seenAt = now; r.recent.push(areaUsed(counts)); if (r.recent.length > 3) r.recent.shift();
      r.ambulance.push(!!counts.ambulance); if (r.ambulance.length > 3) r.ambulance.shift();
    },
    remove(i) { roads[i] = null; if (road === i) road = null; },
    state(now) {
      tick(now);
      return {
        road, phase, left: road === null ? 0 : Math.max(0, Math.ceil(until - now)), log,
        roads: NAMES.map((name, i) => ({
          name, live: live(i, now), counts: roads[i]?.counts ?? {}, area: Math.round(area(i)), green: greenForArea(area(i)),
          light: road === i ? phase : 'red',
        })),
      };
    },
  };
}
