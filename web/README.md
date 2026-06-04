# Web Dashboard

React + Vite + TypeScript live tracking dashboard for the Rake GPS system.

## Tech Stack

- **React 18** + **Vite 5** + **TypeScript**
- **Tailwind CSS** — dark-themed UI
- **Leaflet** + **react-leaflet** — interactive map with zone overlays and rake markers
- **socket.io-client** — real-time position updates from the API
- **recharts** — TAT distribution histogram and idle-by-zone bar chart
- **axios** — REST API calls
- **date-fns** — relative timestamp formatting

## Setup

```bash
npm install          # from the web/ directory
# or from the monorepo root:
npm install --workspace web
```

## Run

```bash
npm run dev          # starts Vite dev server at http://localhost:5173
```

The API must be running at `http://localhost:5000` for live data.  
See the root [README](../README.md) for the full demo startup sequence.

## Layout

```
┌──────────────────────────── TopBar ─────────────────────────────────┐
│  🚂 Rake Live Tracking  ● Live     [● Live]  [⏮ Playback]           │
├──────────────────────────────────────────┬──────────────────────────┤
│                                          │  KPI Tiles (4×)          │
│              Leaflet Map                 │  ─────────────────────── │
│  (OSM tiles + zone polygons + markers)   │  Alerts Feed (scrollable) │
│                                          │                          │
├──────────────────────────────────────────┴──────────────────────────┤
│  [Rake Table]  [Analytics]                                           │
│  ── table or TAT/idle bar charts ─────────────────────────────────── │
└─────────────────────────────────────────────────────────────────────┘
```
