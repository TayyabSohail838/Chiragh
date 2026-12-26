# Green Signal landing page

A 3D city behind the page, drawn as a flat illustration, with traffic and signals simulated in your browser.

```
npm install
npm run dev     # http://localhost:4300
npm test        # simulation tests
```

"Check live" opens `/dashboard`, which needs the backend: also run `npm start` in `../green-signal`. Set `BACKEND_URL` if it runs elsewhere.

| Folder | Holds |
| --- | --- |
| `app/dashboard/` | The live dashboard for the four road videos |
| `app/dashboard/junction/` | One camera over a four-way junction, with a signal for each road |
| `sim/` | Traffic, signals and the ambulance, in plain TypeScript |
| `components/scene/` | The 3D city, camera and picking |
| `components/ui/`, `components/sections/` | Controls, info cards and page text |

The junction video is [Junction with busy traffic](https://mixkit.co/free-stock-video/junction-with-busy-traffic-27705/) from Mixkit (Mixkit free licence). The road corners are measured by hand for this clip, so another camera needs its own.

The figures on the page come from this simulation, not from real roads.
`design.md` describes an earlier neon look; the art style was changed to a flat illustration.
