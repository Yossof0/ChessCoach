# Chess Coach — starter

A lightweight vanilla HTML/CSS/JS chess analysis board with:
- Consistent locally bundled SVG chess pieces
- Legal chess moves and move history (chess.js)
- Click-to-move and drag-to-move
- Left-click the board to clear annotations
- Right-click a square to toggle a circle; right-drag between squares to toggle an arrow
- Annotation colors: green by default, Shift for red, Alt for blue, Shift + Alt for orange
- Flip board, undo/redo, reset, FEN copy
- Press `F` or use the flip button to swap board orientation and player rows
- Paste PGN to load a game with move-by-move undo and redo
- Engine-reviewed move badges: book, brilliant, great, best, excellent, tricky, good, inaccuracy, missed win, mistake, and blunder
- Stockfish 19 Lite single-threaded WebAssembly analysis in a Web Worker

## 1. Add Stockfish 19 Lite

Create the `engine/` folder and download these two files from the official Stockfish.js release assets:

- `stockfish-19-lite-single.js`
- `stockfish-19-lite-single.wasm`

Release page: https://github.com/nmrugg/stockfish.js/releases

Use the same release version for both files. The app expects them at:

```text
engine/stockfish-19-lite-single.js
engine/stockfish-19-lite-single.wasm
```

The single-threaded Lite build is approximately 1.7 MB and does not require cross-origin isolation headers. Stockfish is GPLv3; if you redistribute the engine, comply with its license and provide the corresponding source and notices.

## 2. Run locally

Because this uses JavaScript modules and a Web Worker, serve the folder over HTTP instead of opening `index.html` directly.

With Python:

```bash
python3 -m http.server 8000
```

Then visit http://localhost:8000.

Or use the VS Code Live Server extension.

## Notes

- `chess.js` is loaded as an ES module from jsDelivr.
- The engine is optional for board interaction; moves and annotations work even if the engine files have not been added.
- This is the first UI foundation. Move classification, natural-language explanations, and TTS are intentionally not included yet.


## Interaction update (v4)
- Smooth drag preview follows the pointer.
- Legal drops animate into place; click-to-move remains supported.
- Left-clicking the board clears drawn annotations.
- Arrowheads are drawn as explicit SVG triangles, avoiding browser marker rendering issues.


## Cursor and evaluation bar polish
- Board squares use the normal cursor; legal move destinations use a pointer cursor.
- During an active drag, the cursor changes to grabbing.
- Evaluation bar uses a dark black-advantage background with a white-advantage fill rising from the bottom, so negative scores correctly show more dark area.


## Visual refresh (v6)
- Replaced the hand-drawn SVG chess pieces with a bundled Noto Sans Symbols 2 chess glyph font for consistent Staunton-style white and black pieces.
- Restored the agreed green-and-light board palette (#92b799 / #ebebeb) and softer last-move highlights.
- The application panel and dark overall layout remain unchanged.
- Noto Sans Symbols 2 is distributed under the SIL Open Font License; see the font's upstream license for details.


## Piece set
The board uses the 12 Merida SVG chess-piece assets supplied for this project, stored locally in `pieces/` and loaded directly by the board renderer.


## v8 board interaction polish
- Uses the user-supplied Merida SVG piece set.
- Right-click square highlights are circular rings.
- Annotation arrows have thicker shafts and larger triangular tips.
- Drag ghost follows the pointer using a stable transform (no cumulative position drift); cursor is a pointer while dragging.
- Larger legal-move dots and subtle selection/arrival animations.


## v9 navigation and interaction
- Annotation rings now use a dark green; last-move highlights remain square.
- Arrow shafts are substantially thicker.
- Drag ghost is positioned directly under the pointer and uses the pointer cursor.
- Arrow-key navigation follows the requested mapping: Left = next move, Right = previous move, Up = start of line, Down = end of line.
- Move list shows the active move and scrolls it into view.


## v10 interaction corrections
- Left arrow = previous move; Right arrow = next move.
- Dragged piece clone is explicitly visible, displayed above the board, and follows the pointer.
- Clicking the selected piece again toggles legal-move hints off; clicking elsewhere clears selection unless making a legal move.
- Navigating move history clears annotations.

## Move notations
- A separate Stockfish worker compares each move with the best line at the selected analysis depth; badges show a pending mark until evaluated.
- Opening-book badges use the app's built-in set of common opening lines (through the first 14 plies); this is a curated prefix list, not a comprehensive external opening database.
- Brilliant requires a best-line capture of the moved piece that cannot be immediately recaptured for material equality; score fields are read from Stockfish's MultiPV output.
- Tricky and missed-win labels still use tactical and position heuristics in addition to the engine's expected-points loss estimate.
