# Green Signal landing page

A 3D city behind the page, drawn as a flat illustration, with traffic and signals simulated in your browser.

```
npm install
npm run dev     # http://localhost:4300
npm test        # simulation tests
```

| Folder | Holds |
| --- | --- |
| `sim/` | Traffic, signals and the ambulance, in plain TypeScript |
| `components/scene/` | The 3D city, camera and picking |
| `components/ui/`, `components/sections/` | Controls, info cards and page text |

The figures on the page come from this simulation, not from real roads. The demo request form is not connected to anything.
`design.md` describes an earlier neon look; the art style was changed to a flat illustration.
