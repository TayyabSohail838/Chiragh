# Green Signal

Traffic lights for Pakistan that look at the road before they change.

| Folder | What it is |
| --- | --- |
| [`landing/`](landing) | The website: landing page and live dashboard |
| [`green-signal/`](green-signal) | The backend that finds vehicles and picks the green light, plus the proposal and training code |
| [`side-by-side-demo/`](side-by-side-demo) | The simulation from the proposal: normal timer and Green Signal side by side |

To try it you need [Node.js](https://nodejs.org) 20 or newer. Start the two in separate terminals:

```
cd green-signal
npm start
```

```
cd landing
npm install
npm run dev
```

Then open http://localhost:4300.
