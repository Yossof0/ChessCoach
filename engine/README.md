# Stockfish engine files

The Stockfish JavaScript and WebAssembly binaries are not stored in this repository. Download them locally before running engine analysis.

1. Open the [Stockfish.js releases](https://github.com/nmrugg/stockfish.js/releases).
2. Choose a release and download its single-threaded Lite files:
   - `stockfish-19-lite-single.js`
   - `stockfish-19-lite-single.wasm`
3. Keep both files from the same release and place them directly in this `engine/` directory, using those exact filenames.
4. Start Chess Coach with `npm start`.

The app loads the worker from `./engine/stockfish-19-lite-single.js`; the worker then loads its matching WASM file. If either file is missing, board play still works, but Stockfish analysis and move grading will not.

Stockfish.js and Stockfish are GPL-3.0. See the [third-party notices](../THIRD_PARTY_NOTICES.md) for attribution and redistribution notes.