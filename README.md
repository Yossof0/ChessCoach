<div align="center">

# ♞ Chess Coach

**See the position. Understand the move.**

A local-first chess analysis board combining Stockfish move review with Gemini-powered explanations.

![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-43853d?style=flat-square&logo=node.js&logoColor=white)
![Stockfish 19](https://img.shields.io/badge/Engine-Stockfish%2019-222?style=flat-square)
![Gemini Flash](https://img.shields.io/badge/Coach-Gemini%20Flash-4285F4?style=flat-square)
![GPL-3.0-only](https://img.shields.io/badge/Code-GPL--3.0--only-blue?style=flat-square)

[Get started](#get-started) · [Features](#features) · [Controls](#controls) · [Troubleshooting](#troubleshooting)

</div>

## Overview

Chess Coach is a browser-based board for playing through positions and reviewing games. Stockfish supplies evaluations, candidate lines, and move grades; Gemini turns the position and engine analysis into a short, plain-language explanation.

## Features

- **Board analysis:** legal moves, live evaluation, principal variation, best move, and adjustable engine depth.
- **Move review:** move grades, expected accuracy, and a game-review summary.
- **AI explanations:** position-aware coaching text generated from the move, board state, grade, and Stockfish analysis.
- **Game tools:** import PGN, copy FEN, undo and redo, and navigate the move list.
- **Board annotations:** mark squares and draw arrows in multiple colors.
- **Local-first setup:** the board and Stockfish run locally; the Gemini key stays on the local server.

## Get started

### Requirements

- Node.js 20 or newer.
- A Gemini API key for move explanations. Board play and Stockfish analysis do not require a key.
- The Stockfish worker and WebAssembly files downloaded into `engine/`; see [`engine/README.md`](engine/README.md).

### Run the app

```sh
npm start
```

Open **http://127.0.0.1:8001**.

### Configure Gemini

Copy `.env.example` to `.env` in the project root and add your API key:

```dotenv
GEMINI_API_KEY=your_key_here
```

Restart the server after changing `.env`. The default model is `gemini-3.5-flash-lite`; set `GEMINI_MODEL` in `.env` to use another supported model.

> [!IMPORTANT]
> Keep `.env` private. Never put your API key in browser code or commit it to source control. `.env` is ignored by git.

> [!NOTE]
> Run the app with `npm start`, not by opening `index.html` directly or using a static server such as Python's `http.server`. The Node server provides the `/api/` routes used by Gemini.

If the default port is busy, choose another one:

```sh
PORT=8002 npm start
```

Then open **http://127.0.0.1:8002**.

## Controls

| Action | How |
| --- | --- |
| Move a piece | Click a piece, then a legal destination; or drag it |
| Undo / redo | Use the board toolbar |
| Flip the board | Press `F` or use the flip button |
| Navigate the line | Left/Right for previous/next; Up/Down for start/end |
| Draw an arrow | Right-drag between squares |
| Mark a square | Right-click it |
| Change annotation color | Hold `Shift` or `Alt` while marking |
| Load a game | Choose **Paste PGN** |
| Copy the position | Choose **Copy FEN** |
| Adjust analysis | Change the depth slider, then choose **Analyze** |

## Troubleshooting

| Symptom | Check |
| --- | --- |
| “Coach server unavailable” | Use the Node app URL and confirm `npm start` is running. Static servers do not implement the coach API. |
| Gemini is not configured | Check that `GEMINI_API_KEY` is in the project-root `.env`, then restart the server. |
| Gemini returns an API error | Check the message in the feedback panel for key, model availability, or quota details. |
| Stockfish does not start | Download both files described in [`engine/README.md`](engine/README.md). They must be from the same release and use the exact expected filenames. |

```text
engine/stockfish-19-lite-single.js
engine/stockfish-19-lite-single.wasm
```

## Project notes

Chess Coach uses [Stockfish.js](https://github.com/nmrugg/stockfish.js), [chess.js](https://github.com/jhlywa/chess.js), Lichess opening data, and a Noto chess-symbol font. Their terms and attribution are documented in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The root [LICENSE](LICENSE) applies to original project code; third-party assets retain their own terms.

Gemini receives the move, before/after positions, grade, and Stockfish analysis when an explanation is requested. Avoid sending positions or game data you consider sensitive. Explanations are plain text; text-to-speech is not implemented yet.