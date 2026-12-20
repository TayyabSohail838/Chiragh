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
| `yolo.js`, `model/` | Finds vehicles in a picture with our trained YOLOX-s model |
| `sim.js` | The crossing, the vehicles, the normal timer and the Green Signal rules |
| `compare.mjs` | Compares the normal timer with Green Signal |

## How the green time is chosen

1. Find the vehicles on each road and add up the space they use, in square metres.
2. Green = 3 seconds + 0.09 seconds for each square metre, never less than 7 or more than 55 seconds.
3. The next road is the one with the most need and the longest wait. A road that has waited 90 seconds goes first.
4. An ambulance goes before everyone. If the road empties, the green ends early.
5. If the camera stops, every road gets a normal 30 second timer.

## The camera model

YOLOX-s, trained by us on 3,491 photos (code in `training/`, full report in `training/report_s.json`). Vehicles found in test photos that it never saw:

| Test | Vehicle | Found | Correct when it says so |
| --- | --- | --- | --- |
| 427 photos from Karachi, Lahore and Rawalpindi | Cars | 68% | 74% |
| | Motorbikes | 50% | 82% |
| | Rickshaws | 32% | 74% |
| | Trucks | 31% | 35% |
| | Buses | 15% | 62% |
| 107 photos with ambulances, mostly not from Pakistan | Ambulances | 90% | 89% |
| 117 photos with carts, from many countries | Donkey and other animal carts | 93% | 89% |

The ready-made YOLOX-s is slightly better on cars (AP50 0.74, ours 0.72) and buses (0.31, ours 0.23). Ours is better on motorbikes (0.60, ready-made 0.47) and trucks (0.27, ready-made 0.24), and it knows rickshaws (0.38), which the ready-made one does not.

## Limits

- This is a simulation. It has never controlled a real traffic light.
- The traffic numbers are our own guess, not a count from a real road.
- The camera model still misses many vehicles, see the test below. It is weak on qingqis, bicycles and buses. It found none of the 9 donkey carts in the Pakistani test photos.
- Some training photos are free only for research and teaching. A product for sale needs its own photos.
- There is no walking time for people on foot yet.
- A real signal needs permission from the traffic authority and separate safety hardware.

## Other people's work used here

| Part | Licence |
| --- | --- |
| [YOLOX](https://github.com/Megvii-BaseDetection/YOLOX) | Apache 2.0 |
| [PK-Traffic-1280](https://www.kaggle.com/datasets/hammadmehdi12/pk-traffic-1280) photos, by Mehdi, Bhatti and Nisar, 2026 | Labels CC BY 4.0; some photos only for non-commercial research and teaching |
| [Pakistani vehicle photos](https://www.kaggle.com/datasets/abuzarkhaaan/vehicletest2) by abuzarkhaaan | See the Kaggle page |
| [Ambulance photos](https://www.kaggle.com/datasets/manpreetsingh04/ambulance) by manpreetsingh04 | CC BY-SA 4.0 |
| [Open Images](https://storage.googleapis.com/openimages/web/index.html) ambulances and carts | Labels CC BY 4.0, photos CC BY 2.0 |
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) | MIT |
| Road videos (`../landing/public`) from Pexels: [Lahore crossing](https://www.pexels.com/video/lahore-roads-traffic-17814089/) and [Lahore queue](https://www.pexels.com/video/lahore-roads-traffic-17814090/) by wallpapershub, [Islamabad](https://www.pexels.com/video/traffic-on-a-divided-highway-in-islamabad-pakistan-13636943/) by zero51pk, [Karachi](https://www.pexels.com/video/busy-karachi-road-with-motorcyclists-and-traffic-35549732/) by Abdul Wali Khan, [rain](https://www.pexels.com/video/traffic-on-intersection-during-rain-13253320/) by arshanistaan, [night](https://www.pexels.com/video/nighttime-urban-traffic-scene-with-billboards-40318756/) by drmkhawarnazir | Pexels licence. Used only to show the demo, never for training |
