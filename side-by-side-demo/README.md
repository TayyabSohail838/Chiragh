# Side-by-side demo

The simulation described in the proposal. Two copies of the same crossing get the same vehicles: one uses a normal timer, the other uses Green Signal. You can change the time of day and the weather, send an ambulance, or break the camera. Below it, our trained model finds vehicles in real Pakistani road videos.

You need [Node.js](https://nodejs.org) 20 or newer. Nothing else to install.

```
npm start
```

Then open http://localhost:4250. On Windows you can double-click `start-demo.bat`.

It runs fully in the browser, so it can also go online as a static site (on Vercel, set Root Directory to `side-by-side-demo`).

The live dashboard for four roads is in [`../landing`](../landing). Model results, limits and credits are in [`../green-signal`](../green-signal).
