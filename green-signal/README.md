# Green Signal

Traffic lights that look at the road before they change. Built for mixed traffic in Pakistan. 

## Run it

This folder is the backend. The website is in [`../landing`](../landing).

You need [Node.js](https://nodejs.org) 20 or newer. Nothing else to install.

```
npm start
```

| Command | What it does |
| --- | --- |
| `npm start` | Starts the backend on port 4200 |
| `npm test` | Runs the tests |
| `npm run compare` | Runs 10 simulated hours for each time of day and saves `results.json` |

## What is inside

| File | Job |
| --- | --- |
| `api.mjs` | Takes pictures from the dashboard and answers with vehicles and lights |
| `junction.mjs` | Which road is green, for the live dashboard |
| `yolo.js`, `model/` | Finds vehicles in a picture with YOLOX-tiny |
| `sim.js` | The crossing, the vehicles, the normal timer and the Green Signal rules |
| `compare.mjs` | Compares the normal timer with Green Signal |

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
| Sample traffic video (`../landing/public`) by [Mixkit](https://mixkit.co) | Mixkit free licence |
