# Chess Coach

A browser-based chess analysis board. Play through positions, review Stockfish move grades, and get concise natural-language explanations from Gemini Flash.

Copyright (C) 2026 Chess Coach contributors.

## Features

- Legal chess moves, click or drag to move, move history, undo/redo, and board flip.
- Import games with PGN; copy the current position as FEN.
- Draw colored arrows and square marks for analysis.
- Live Stockfish evaluation, principal variation, best move, and configurable analysis depth.
- Move-by-move grades and game review with estimated accuracy.
- Gemini explanations grounded in the move, before/after positions, Stockfish grade, and engine analysis.
- Gemini API key stays in the local Node server environment; it is not sent to browser code.

## Requirements

- Node.js 20 or newer.
- A Gemini API key for natural-language explanations. The board and Stockfish analysis can run without one.
- Stockfish 19 Lite single-threaded worker files in `engine/` if they are not already present.

## Run locally

From the project directory:

```sh
npm start
```

Open [http://127.0.0.1:8001](http://127.0.0.1:8001). Use the Node server rather than opening `index.html` directly or serving it with Python; the `/api/` routes used by the Gemini coach are provided by `server.mjs`.

If port 8001 is occupied, choose another port:

```sh
PORT=8002 npm start
```

Then open `http://127.0.0.1:8002`.

## Configure Gemini

1. Copy `.env.example` to `.env` in the project root.
2. Set `GEMINI_API_KEY` in `.env` to your key.
3. Restart the server after changing `.env`.

The default model is `gemini-3.5-flash-lite`. Set `GEMINI_MODEL` in `.env` to override it. `.env` is ignored by git; never put the key in `script.js`, `.env.example`, or a committed file. The local server binds to `127.0.0.1` by default.

The app sends the current move, board positions, grade, and Stockfish analysis to the Gemini API to generate an explanation. Review Google’s Gemini API terms and privacy documentation before using it with sensitive game data.

## Using the board

- Select a piece and destination, or drag a piece to a legal square.
- Use Undo, Redo, New game, and Flip board in the toolbar. Press `F` to flip.
- Right-click a square to mark it; right-drag between squares to draw an arrow. Use `Shift` or `Alt` to change annotation color.
- Use Paste PGN to load a game. Select a move in the move list to jump to that position.
- Navigate move history with the arrow keys: Left/Right for previous/next move, Up/Down for the start/end of the line.
- Use the analysis-depth slider and Analyze button to change or rerun analysis.
- Toggle Live move feedback to show or hide the current move grade and explanation.

## Troubleshooting

- **Coach server unavailable:** Open the app at the Node server URL (`http://127.0.0.1:8001`) and run `npm start`. A Python static server and `file://` pages do not provide the Gemini API routes.
- **Gemini says it is not configured:** Confirm `GEMINI_API_KEY` is in the project-root `.env`, then restart `npm start`.
- **Gemini rejects the request:** Read the specific provider error shown in the move explanation. It may indicate an invalid key, unavailable model, or quota/billing restriction.
- **Stockfish does not load:** Confirm both files below exist and came from the same Stockfish.js release.

```text
engine/stockfish-19-lite-single.js
engine/stockfish-19-lite-single.wasm
```

## Project license

Original Chess Coach project code is licensed under **GNU GPL-3.0-only**; see [`LICENSE`](LICENSE). Third-party components and data retain their own licenses and are listed in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md). The root license does not relicense third-party assets.

## Credits

- [Stockfish.js](https://github.com/nmrugg/stockfish.js), Stockfish 19 Lite worker build. GPL-3.0; see the upstream project for source and license details.
- [chess.js](https://github.com/jhlywa/chess.js), loaded as an ES module from jsDelivr. MIT license.
- [Lichess chess-openings database](https://github.com/lichess-org/chess-openings), source of the opening-position data identified in `book.js`. CC0.
- [Noto chess-symbol font](https://github.com/googlefonts/noto-fonts), bundled in `assets/`. OFL-1.1; the license text is in `assets/FONT-LICENSE.txt`.
- Merida SVG chess pieces in `pieces/`, supplied as free assets by the project owner. The original source, creator, and a separate license were not included with the files; see the rights note in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
- Gemini Flash API by Google, used at runtime for move explanations. The API is a service dependency, not a bundled project component.
