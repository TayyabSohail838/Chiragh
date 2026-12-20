// The live junction: four roads, one camera feed each, and which one is green. Times are in seconds.
import { RULES, greenForArea, areaUsed } from './sim.js';

export const NAMES = ['School road', 'Market road', 'Main road', 'Canal road'];
const YELLOW = 3, ALL_RED = 2, STALE = 15; // A road with no picture for this long is left out of the turns.

export function createJunction() {
  const roads = NAMES.map(() => null), log = [];
  let road = null, phase = 'red', until = 0, since = 0;
  const live = (i, now) => roads[i] !== null && now - roads[i].seenAt <= STALE;
  // The middle of the last 5 looks, so one missed vehicle does not change the light.
  const area = (i) => { const a = [...(roads[i]?.recent ?? [])].sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : 0; };

  function choose(now) {
    const on = [0, 1, 2, 3].filter((i) => live(i, now));
    if (!on.length) { road = null; phase = 'red'; return; }
    const red = (i) => now - roads[i].redSince, need = (i) => greenForArea(area(i));
    const late = on.filter((i) => i !== road && red(i) >= RULES.maxWait + (need(i) ? 0 : 15)).sort((a, b) => red(b) - red(a));
    let best = late[0], why = 'late';
    if (best === undefined) { let top = 0; why = 'most'; for (const i of on) { const score = need(i) && need(i) + red(i) * 0.45; if (score > top) { top = score; best = i; } } }
    if (best === undefined) { best = on.find((i) => i > (road ?? -1)) ?? on[0]; why = 'empty'; }
    road = best; phase = 'green'; since = now; until = now + Math.max(RULES.minGreen, need(best));
    log.unshift({ road, why, green: Math.round(until - now), counts: roads[road].counts }); log.length = Math.min(log.length, 6);
  }

  function tick(now) {
    if (road === null) return choose(now);
    if (phase === 'green') {
      const others = [0, 1, 2, 3].some((i) => i !== road && live(i, now) && area(i));
      if (live(road, now) && !others) { if (until - now < 3) until = now + 3; return; } // Nobody else is waiting: stay green.
      if (!live(road, now) || (!area(road) && now - since >= RULES.minGreen)) until = now; // Do not waste green.
      if (now >= until) { phase = 'yellow'; until = now + YELLOW; }
    } else if (now >= until) {
      if (phase === 'yellow') { phase = 'red'; until = now + ALL_RED; if (roads[road]) roads[road].redSince = now; }
      else choose(now);
    }
  }

  return {
    see(i, counts, now) {
      const r = (roads[i] ??= { recent: [], redSince: now });
      r.counts = counts; r.seenAt = now; r.recent.push(areaUsed(counts)); if (r.recent.length > 5) r.recent.shift();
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
