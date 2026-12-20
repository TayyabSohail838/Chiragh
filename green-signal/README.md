# Green Signal

Traffic lights that look at the road before they change. Built for mixed traffic in Pakistan. 

## Run it

You need [Node.js](https://nodejs.org) 20 or newer. Nothing else to install.

```
npm start
```

Open http://localhost:4200 in Chrome or Edge. It works without internet.

| Command | What it does |
| --- | --- |
| `npm start` | Starts the demo |
| `npm test` | Runs the tests |
| `npm run compare` | Runs 10 simulated hours for each time of day and saves `web/results.json` |

## What is inside

| File | Job |
| --- | --- |
| `web/sim.js` | The crossing, the vehicles, the normal timer and the Green Signal rules |
| `web/detect.worker.js` | Finds vehicles in a picture with YOLOX-tiny |
| `web/app.js` | The screen and the buttons |
| `compare.mjs` | The comparison behind the chart |

## How the green time is chosen

1. Find the vehicles on each road and add up the space they use, in square metres.
2. Green = 3 seconds + 0.09 seconds for each square metre, never less than 7 or more than 55 seconds.
3. The next road is the one with the most need and the longest wait. A road that has waited 90 seconds goes first.
4. An ambulance goes before everyone. If the road empties, the green ends early.
5. If the camera stops, every road gets a normal 30 second timer.

## Limits

- This is a simulation. It has never controlled a real traffic light.
- The traffic numbers are our own guess, not a count from a real road.
- The ready-made YOLO model knows cars, motorbikes, buses and trucks. It does not know rickshaws, donkey carts or ambulances yet.
- There is no walking time for people on foot yet.
- A real signal needs permission from the traffic authority and separate safety hardware.

## Other people's work used here

| Part | Licence |
| --- | --- |
| [YOLOX](https://github.com/Megvii-BaseDetection/YOLOX) tiny model | Apache 2.0 |
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) | MIT |
| Overpass and Noto Nastaliq Urdu fonts | SIL Open Font License, see `web/fonts` |
| Traffic video by [Mixkit](https://mixkit.co) | Mixkit free licence |
