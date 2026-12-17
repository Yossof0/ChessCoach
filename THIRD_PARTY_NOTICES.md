# Third-Party Notices

The project license applies to original Chess Coach code only. These components and data remain subject to their own terms.

| Component | Use in this project | License / notice |
| --- | --- | --- |
| [Stockfish.js](https://github.com/nmrugg/stockfish.js) / Stockfish 19 Lite | Bundled worker and WebAssembly engine in `engine/` | GPL-3.0, as identified in the worker header. The upstream project provides source and license information. Redistributing the engine requires complying with GPL source and notice requirements. |
| [chess.js](https://github.com/jhlywa/chess.js) | Imported from jsDelivr by `script.js` | MIT. The package is fetched at runtime and is not vendored in this repository. |
| [Lichess chess-openings database](https://github.com/lichess-org/chess-openings) | Opening-position data referenced by `book.js` | CC0, as identified in the source comment. |
| [Noto fonts](https://github.com/googlefonts/noto-fonts) | `assets/ChessSymbols.ttf` | SIL Open Font License 1.1. The accompanying license is `assets/FONT-LICENSE.txt`. |
| Merida SVG chess pieces | SVGs in `pieces/` | Supplied as free assets by the project owner. No source, creator, or license notice was provided with the files. They are not relicensed by the root GPL license; verify redistribution rights with the original source before publishing copies. |
| [Gemini API](https://ai.google.dev/gemini-api/docs) | Remote service called by `server.mjs` | Google service/API terms apply. No Gemini software is bundled here. Move positions and analysis are sent to the API when an explanation is requested. |

## Stockfish source and compliance

The bundled Stockfish.js worker identifies itself as GPLv3 and links to the [Stockfish.js repository](https://github.com/nmrugg/stockfish.js) and [official Stockfish source](https://github.com/official-stockfish/Stockfish). If distributing this project with the engine binaries, provide the corresponding source and preserve the engine's license and copyright notices as required by GPL-3.0.

## Asset rights note

“Free” does not identify a copyright license or establish permission to redistribute. The Merida piece files currently have no accompanying license or provenance information. The project owner should identify their original source and applicable terms, obtain permission, or replace them with a set whose redistribution license can be documented before publishing a redistributed copy of the project.