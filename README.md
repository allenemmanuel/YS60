# Yayasan Sabah 60 Tahun Draw (v2)

Lucky draw app for Yayasan Sabah 60 Tahun. A rebuild of the original `reference` app with the same data, so the existing Firebase database keeps working.

## Pages

| Page | What it does |
|---|---|
| `login.html` | Staff password (same as before) |
| `index.html` | Home menu |
| `draw.html` | Run the draw, slot animation, winners, history, CSV export |
| `prize-display.html` | Live 300-slot prize grid (replaces the old Prize Display and legacy display) |
| `prize-config.html` | Edit prize names and display sizes |
| `scanner.html` | 4 QR scanner inputs, duplicate blocking |
| `scanned-display.html` | Live list of scanned tickets, for projecting |
| `tracking.html` | Guests check their lucky number |

## Files you may want to edit

- `js/firebase-config.js`: Firebase project settings. The only place they live.
- `js/common.js`: shared helpers, constants (300 slots, counter ranges, default sizes).
- `data/default-prizes.js`: default prize names used by "Load Default Names".
- `css/common.css`: shared look and feel.
- `assets/`: sound effects.

## Run it

Open `index.html` in a browser, or host the folder on any static host (for example GitHub Pages). The pages need an internet connection for Firebase and the fonts.

## Data kept in Firebase (`drawResults`)

Same structure as the original app: `items`, `drawnItems`, `allResults`, `prizes`, `displaySettings`.
