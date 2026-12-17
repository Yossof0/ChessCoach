// Note 1: chess.js owns the rules so every move, import, and replay uses one legal-move implementation.
import { Chess } from "https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm";
// Note 2: opening positions are stored as compact hashes to keep opening recognition data separate.
import { BOOK_POSITIONS, bookHash } from "./book.js";

// Note 3: FEN records the complete starting position, including turn and castling rights.
const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
// Note 4: Cache important DOM nodes once instead of searching the document on every render.
const boardEl = document.querySelector("#board");
const $ = (id) => document.getElementById(id);
// Note 5: This Chess instance is the live position; history stores snapshots for navigation.
const game = new Chess();
// Note 6: Each history entry is a FEN, while moveHistory stores the matching SAN move text.
let history = [game.fen()];
let moveHistory = [];
// Note 7: cursor points to a position, so cursor zero is the starting board before any moves.
let cursor = 0;
let historyStartFen = START_FEN;
let selected = null;
let legalTargets = [];
let annotations = [];
let flipped = false;
let lastMove = null;
let engine = null;
let engineReady = false;
let pendingSearches = 0;
let notationEngine = null;
let notationEngineReady = false;
let notationQueue = [];
let notationCurrent = null;
let notationGeneration = 0;
let notationGrades = [];
// Note 8: Cache generated prose by position and grade so revisiting a move does not call Gemini again.
const explanationCache=new Map();
let coachStatusPromise=null;
let currentBest = null;
let currentDepth = 0;
let dragFrom = null;
let dragPointerId = null;
let dragGhost = null;
let dragSource = null;
let dragMoved = false;
let dragWasSelected = false;
let dragStartX = 0;
let dragStartY = 0;
let suppressNextClick = false;
let rightStart = null;
let rightPointerId = null;
let rightColor = null;
let activeAnnotation = null;
let annotationSequence = 0;
let toastTimer;

const pieceChars = { w:{k:"♔",q:"♕",r:"♖",b:"♗",n:"♘",p:"♙"}, b:{k:"♚",q:"♛",r:"♜",b:"♝",n:"♞",p:"♟"} };
const badgeInfo={
  book:{symbol:"▤",label:"Book move"},
  forced:{symbol:"→",label:"Forced move"},brilliant:{symbol:"!!",label:"Brilliant move"},great:{symbol:"!",label:"Great move"},
  best:{symbol:"★",label:"Best move"},excellent:{symbol:"👍",label:"Excellent move"},tricky:{symbol:"!?",label:"Tricky move"},
  good:{symbol:"✓",label:"Good move"},inaccuracy:{symbol:"?!",label:"Inaccuracy"},missedWin:{symbol:"×",label:"Missed win"},
  mistake:{symbol:"?",label:"Mistake"},blunder:{symbol:"??",label:"Blunder"},pending:{symbol:"…",label:"Analysis pending"},unrated:{symbol:"—",label:"Not analyzed"}
};
const files = "abcdefgh";
// Note 9: Board rows count from the top, while chess ranks count from the bottom.
const squareName = (row,col) => files[col] + (8-row);
const coords = (sq) => ({row:8-Number(sq[1]),col:files.indexOf(sq[0])});
// Note 10: Toast feedback is centralized so transient messages share one timer and display behavior.
const showToast = (message) => {
  $("toast").textContent = message;
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>$("toast").classList.remove("show"),1800);
};

function renderBoard() {
  // Note 11: Rebuilding the grid keeps board appearance derived from game state, not stale DOM state.
  boardEl.innerHTML = "";
  // Note 12: Orientation is a presentation choice; it does not change the underlying chess position.
  boardEl.closest(".board-column")?.classList.toggle("orientation-flipped",flipped);
  // Note 13: These display orders let the same board model render from either player's perspective.
  const displayRows = Array.from({length:8},(_,i)=>flipped?7-i:i);
  const displayCols = Array.from({length:8},(_,i)=>flipped?7-i:i);
  // Note 14: Ask chess.js for legal moves so highlight dots never imply an illegal destination.
  const legalMoves = selected ? game.moves({square:selected, verbose:true}) : [];
  legalTargets = legalMoves.map(m=>m.to);

  // Note 15: Each row and column pair maps one model coordinate to one visible square button.
  for (const row of displayRows) for (const col of displayCols) {
    const sq = squareName(row,col);
    const piece = game.get(sq);
    // Note 16: Buttons provide built-in keyboard focus and activation for individual board squares.
    const el = document.createElement("button");
    el.type = "button";
    el.className = `square ${(row+col)%2===0?"light":"dark"}`;
    // Note 17: data-square gives event handlers a stable algebraic square name without parsing labels.
    el.dataset.square = sq;
    // Note 18: The label makes color and piece information available to assistive technology.
    el.setAttribute("role","gridcell");
    el.setAttribute("aria-label",`${sq}${piece?` ${piece.color==="w"?"white":"black"} ${piece.type}`:""}`);
    if (selected===sq) el.classList.add("selected");
    // Note 19: Mark both endpoints so the last move stays visible after the board is redrawn.
    if (lastMove && (lastMove.from===sq || lastMove.to===sq)) el.classList.add("last");
    // Note 20: Capture and quiet-move highlights are separate because they have different meanings.
    if (legalTargets.includes(sq)) el.classList.add(game.get(sq)?"capture":"legal");
    // Note 21: Coordinates are attached to edge squares only to avoid repeating labels across the grid.
    if ((flipped?row===0:row===7)) { el.classList.add("coord-file"); el.dataset.file=sq[0]; }
    if ((flipped?col===7:col===0)) { el.classList.add("coord-rank"); el.dataset.rank=sq[1]; }
    if (piece) {
      // Note 22: Piece images are children of square buttons, keeping their position tied to the grid.
      const image = document.createElement("img");
      image.className = `piece ${piece.color==="w"?"white-piece":"black-piece"}`;
      // Note 23: The asset naming convention combines side and uppercase piece letter.
      image.src = `./pieces/${piece.color}${piece.type.toUpperCase()}.svg`;
      // Note 24: Alternative text describes the piece without relying on the SVG's visual shape.
      image.alt = `${piece.color==="w"?"White":"Black"} ${piece.type}`;
      image.draggable = false;
      el.appendChild(image);
    }
    // Note 25: Click supports tap/click play; pointerdown enables the separate drag interaction.
    el.addEventListener("click",onSquareClick);
    el.addEventListener("pointerdown",onPointerDown);
    boardEl.appendChild(el);
  }
  drawAnnotations();
  // Note 26: Updating dependent panels here keeps board, move list, and review controls synchronized.
  updateMoveList();
  $("undoBtn").disabled = cursor===0;
  $("redoBtn").disabled = cursor>=history.length-1;
}

function onSquareClick(e) {
  // Note 27: A drag can also emit a click, so consume that synthetic follow-up exactly once.
  if (suppressNextClick) { suppressNextClick=false; return; }
  const sq=e.currentTarget.dataset.square;
  // Note 28: Board annotations are cleared by normal play so old analysis marks do not mislead.
  if (annotations.length) { annotations=[]; }
  const piece=game.get(sq);
  // Note 29: A selected piece moves only to a destination already confirmed as legal.
  if(selected && legalTargets.includes(sq)) { makeMove(selected,sq); return; }
  if(selected===sq) selected=null;
  else if(piece && piece.color===game.turn()) selected=sq;
  else selected=null;
  renderBoard();
}

function highlightLegalMoves(sq) {
  // Note 30: Selecting a source square computes legal targets before any visual hints are changed.
  selected=sq;
  legalTargets=game.moves({square:sq,verbose:true}).map(move=>move.to);
  // Note 31: A Set makes repeated target membership checks constant-time while updating all squares.
  const targets=new Set(legalTargets);
  for(const square of boardEl.querySelectorAll(".square")) {
    const target=square.dataset.square;
    const isTarget=targets.has(target);
    square.classList.toggle("selected",target===sq);
    square.classList.toggle("legal",isTarget&&!game.get(target));
    square.classList.toggle("capture",isTarget&&Boolean(game.get(target)));
  }
}

function onPointerDown(e) {
  if(e.button===0) {
    suppressNextClick=false;
    if(annotations.length) {
      annotations=[];
      drawAnnotations();
    }
  }
  if(e.button===2) {
    e.preventDefault();
    rightStart=e.currentTarget.dataset.square;
    rightPointerId=e.pointerId;
    rightColor=e.altKey?(e.shiftKey?"#e68f00":"#003088"):(e.shiftKey?"#882020":"#15781B");
    activeAnnotation={from:rightStart,to:rightStart,type:"square",color:rightColor,preview:true};
    drawAnnotationPreview();
    e.currentTarget.setPointerCapture(e.pointerId);
    return;
  }
  if(e.button!==0)return;
  const sq=e.currentTarget.dataset.square, piece=game.get(sq);
  if(!piece || piece.color!==game.turn())return;
  e.preventDefault();
  dragWasSelected=selected===sq;
  dragFrom=sq; dragPointerId=e.pointerId; dragMoved=false; dragStartX=e.clientX; dragStartY=e.clientY;
  document.body.classList.add("dragging-piece");
  const img=e.currentTarget.querySelector(".piece");
  if(img) {
    const r=img.getBoundingClientRect();
    dragSource=img;
    dragGhost=document.createElement("img");
    dragGhost.classList.add("drag-ghost");
    dragGhost.src=img.currentSrc||img.src;
    dragGhost.alt=img.alt;
    dragGhost.draggable=false;
    Object.assign(dragGhost.style,{position:"fixed",left:`${r.left}px`,top:`${r.top}px`,width:`${r.width}px`,height:`${r.height}px`,zIndex:"99999",pointerEvents:"none",margin:"0",padding:"0",objectFit:"contain",transform:"none"});
    document.body.appendChild(dragGhost);
  }
  highlightLegalMoves(sq);
  e.currentTarget.setPointerCapture(e.pointerId);
}
document.addEventListener("pointermove",e=>{
  // Note 32: Pointer IDs prevent one finger or mouse from updating another active gesture.
  if(rightStart && rightPointerId===e.pointerId) {
    const to=squareAtPoint(e.clientX,e.clientY);
    // Note 33: Preview marks are temporary; the final annotation is committed on pointerup.
    activeAnnotation=to?{from:rightStart,to,type:to===rightStart?"square":"arrow",color:rightColor,preview:true}:null;
    drawAnnotationPreview();
  }
  // Note 34: A small movement threshold distinguishes a drag from an ordinary click.
  if(dragFrom && dragPointerId===e.pointerId && dragGhost) {
    if(Math.hypot(e.clientX-dragStartX,e.clientY-dragStartY)>5) {
      // Note 35: Hiding the source avoids showing two copies while the ghost follows the pointer.
      dragSource?.classList.add("drag-source-hidden");
      dragMoved=true;
    }
    // Note 36: Center the ghost under the pointer using its current rendered size.
    dragGhost.style.left=`${e.clientX-dragGhost.getBoundingClientRect().width/2}px`;
    dragGhost.style.top=`${e.clientY-dragGhost.getBoundingClientRect().height/2}px`;
  }
});
document.addEventListener("pointerup",e=>{
  // Note 37: Right-button completion toggles a stored mark, while pointermove only previews it.
  if(rightStart && rightPointerId===e.pointerId) {
    const from=rightStart,to=squareAtPoint(e.clientX,e.clientY);
    const type=to===from?"square":"arrow";
    // Note 38: Repeating an identical mark removes it, making annotations easy to toggle off.
    if(to) {
      const existing=annotations.findIndex(a=>a.type===type&&a.from===from&&a.to===to&&a.color===rightColor);
      if(existing>=0)annotations.splice(existing,1);
      else {
        // Note 39: A stable ID lets the drawing layer animate the specific new annotation.
        const annotation={id:++annotationSequence,from,to,type,color:rightColor};
        annotations.push(annotation);
        drawAnnotations();
        requestAnimationFrame(()=>{
          const mark=boardEl.querySelector(`[data-annotation-id="${annotation.id}"]`);
          mark?.classList.add("annotation-enter");
          setTimeout(()=>mark?.classList.remove("annotation-enter"),180);
        });
      }
    }
    // Note 40: Clear gesture state after either a successful mark or a drop outside the board.
    rightStart=null;rightPointerId=null;rightColor=null;activeAnnotation=null;
    drawAnnotations();
  }
  // Note 41: Drag completion validates against current legal moves before changing the game.
  if(dragFrom && dragPointerId===e.pointerId) {
    const from=dragFrom,target=document.elementFromPoint(e.clientX,e.clientY)?.closest(".square"),to=target?.dataset.square,moved=dragMoved,wasSelected=dragWasSelected;
    clearPieceDrag();
    if(moved) {
      suppressNextClick=true;
      // Note 42: A legal drop commits a move; dropping on a friendly piece changes selection instead.
      if(to && to!==from && game.moves({square:from,verbose:true}).some(m=>m.to===to))makeMove(from,to);
      else if(to && game.get(to)?.color===game.turn()){selected=to;renderBoard();}
      else renderBoard();
    } else {
      suppressNextClick=true;
      selected=wasSelected?null:from;
      renderBoard();
    }
  }
});
function clearPieceDrag() {
  // Note 43: One cleanup path handles successful drops and pointer cancellation alike.
  dragSource?.classList.remove("drag-source-hidden");
  dragGhost?.remove();
  dragSource=null;dragGhost=null;dragFrom=null;dragPointerId=null;dragMoved=false;dragWasSelected=false;
  document.body.classList.remove("dragging-piece");
}
document.addEventListener("pointercancel",clearPieceDrag);
document.addEventListener("pointercancel",e=>{
  if(rightPointerId!==e.pointerId)return;
  rightStart=null;rightPointerId=null;rightColor=null;activeAnnotation=null;
  drawAnnotations();
});
boardEl.addEventListener("contextmenu",e=>e.preventDefault());

function animatePieceMove(from,to) {
  // Note 44: Animate only when both squares and the destination image still exist in the DOM.
  const fromEl=boardEl.querySelector(`[data-square="${from}"]`),toEl=boardEl.querySelector(`[data-square="${to}"]`),img=toEl?.querySelector(".piece");
  if(!fromEl||!toEl||!img?.animate)return;
  // Note 45: The displacement is measured between square centers so the transform starts at the source.
  const a=fromEl.getBoundingClientRect(),b=toEl.getBoundingClientRect();
  const dx=a.left+a.width/2-(b.left+b.width/2),dy=a.top+a.height/2-(b.top+b.height/2);
  img.animate([{transform:`translate(${dx}px,${dy}px) scale(.94)`},{transform:"translate(0,0) scale(1)"}],{duration:190,easing:"cubic-bezier(.2,.8,.2,1)"});
}

function makeMove(from,to,promotion="q") {
  try {
    // Note 46: chess.js is the authority for legality and returns normalized SAN for display.
    const move = game.move({from,to,promotion});
    if (!move) return;
    const preservedMoveCount=cursor;
    // Note 47: Discard any future branch before appending a move after the user rewound history.
    history = history.slice(0,cursor+1);
    moveHistory = moveHistory.slice(0,cursor);
    // Note 48: Store the new position and its move at matching indexes for later replay and review.
    history.push(game.fen());
    moveHistory.push(move.san);
    notationGrades=notationGrades.slice(0,cursor);
    // Note 49: The cursor advances only after the new move and position are both recorded.
    cursor++;
    lastMove={from:move.from,to:move.to};
    selected=null;
    annotations=[];
    renderBoard();
    animatePieceMove(move.from,move.to);
    // Note 50: Engine analysis and move grading are asynchronous follow-up tasks.
    requestAnalysis();
    scheduleMoveGrading(preservedMoveCount);
  } catch { showToast("That move isn't legal."); }
}
function restoreAt(index) {
  // Note 51: Navigation clears visual annotations because they belong to the previous position.
  annotations=[];
  selected=null;
  // Note 52: Clamp indexes so keyboard input or a review click cannot select outside stored history.
  cursor=Math.max(0,Math.min(index,history.length-1));
  // Note 53: Rebuild the rules engine from the saved initial FEN, then replay to the target position.
  game.load(historyStartFen);
  for (const san of moveHistory.slice(0,cursor)) {
    try { game.move(san); } catch (err) { console.error("Could not replay move:",san,err); }
  }
  selected=null;
  // Note 54: The last-move highlight is derived from replayed chess history rather than cached UI state.
  const verbose=game.history({verbose:true});
  const last=verbose.at(-1);
  lastMove=last?{from:last.from,to:last.to}:null;
  renderBoard();
  requestAnalysis();
}
function toggleBoardOrientation() {
  // Note 55: Flipping changes only display order; the FEN, side to move, and move history stay intact.
  flipped=!flipped;
  renderBoard();
}
function importPgn(text) {
  // Note 56: Parse into a temporary game first so invalid PGN cannot partially overwrite the live game.
  const imported=new Chess();
  try {
    imported.loadPgn(text);
    const importedMoves=imported.history({verbose:true});
    // Note 57: PGN can specify a custom starting position; otherwise use the standard chess start.
    const startFen=imported.header().FEN||START_FEN;
    const replay=new Chess(startFen),nextHistory=[replay.fen()],nextMoveHistory=[];
    // Note 58: Replay normalized moves to build the same FEN/SAN history used by interactive play.
    for(const move of importedMoves) {
      const applied=replay.move({from:move.from,to:move.to,promotion:move.promotion});
      if(!applied)throw new Error("Invalid PGN move");
      nextHistory.push(replay.fen());
      nextMoveHistory.push(applied.san);
    }
    // Note 59: Commit the parsed game only after the temporary replay succeeds completely.
    historyStartFen=startFen;
    game.load(startFen);
    for(const san of nextMoveHistory)game.move(san);
    history=nextHistory;
    moveHistory=nextMoveHistory;
    notationGrades=[];
    cursor=moveHistory.length;
    lastMove=importedMoves.length?{from:importedMoves.at(-1).from,to:importedMoves.at(-1).to}:null;
    selected=null;
    annotations=[];
    // Note 60: Refresh the UI only after all imported state has been committed together.
    $("pgnError").textContent="";
    $("pgnDialog").close();
    renderBoard();
    requestAnalysis();
    scheduleMoveGrading();
    return true;
  } catch {
    // Note 61: A user-friendly parse error avoids exposing parser internals in the dialog.
    $("pgnError").textContent="Couldn't read that PGN. Check the game text and try again.";
    return false;
  }
}
function navigateHistory(key) {
  // Note 62: Keyboard navigation maps arrows to bounded positions in the saved line.
  if (key==="ArrowLeft") restoreAt(Math.max(cursor-1,0)); // previous move
  else if (key==="ArrowRight") restoreAt(Math.min(cursor+1,history.length-1)); // next move
  else if (key==="ArrowUp") restoreAt(0); // start of current branch
  else if (key==="ArrowDown") restoreAt(history.length-1); // end of current branch
}
document.addEventListener("keydown",e=>{
  // Note 63: Do not steal keys while the user is typing into a form or editable element.
  const tag=e.target?.tagName?.toLowerCase();
  if (tag==="input" || tag==="textarea" || tag==="select" || e.target?.isContentEditable) return;
  if(e.key.toLowerCase()==="f") {
    // Note 64: Prevent the browser's default action before using F as an app shortcut.
    e.preventDefault();
    toggleBoardOrientation();
    return;
  }
  if (!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key)) return;
  // Note 65: Prevent page scrolling only for keys that this chessboard deliberately handles.
  e.preventDefault();
  navigateHistory(e.key);
});

function updateMoveList() {
  // Note 66: Refresh related feedback widgets before building the visible move notation.
  renderCurrentMoveBadge();
  updateReviewButton();
  const moves=moveHistory;
  $("moveCount").textContent=`${moves.length} ${moves.length===1?"move":"moves"}`;
  // Note 67: An explicit empty state is clearer than leaving a blank move panel.
  if (!moves.length) {$("moveList").innerHTML='<p class="empty-state">Make a move to start your analysis.</p>';return;}
  // Note 68: Build a detached wrapper and replace the old list once, reducing partial UI updates.
  const wrap=document.createElement("div");
  const createMoveCell=(san,index)=>{
    // Note 69: Grades may still be pending, so every move cell has a safe fallback label.
    const grade=notationGrades[index]||{type:"pending"},badge=badgeInfo[grade.type]||badgeInfo.unrated;
    const cell=document.createElement("span");cell.className="move-cell";cell.title=`${badge.label}${grade.loss===undefined?"":` · ${(grade.loss*100).toFixed(1)}% expected-points loss`}`;
    // Note 70: SAN is plain text; textContent keeps notation from being interpreted as markup.
    const notation=document.createElement("span");notation.className="move-san";notation.textContent=san;
    // Note 71: SVG markup is generated only by the local fixed glyph table, not by PGN input.
    const marker=document.createElement("span");marker.className=`move-badge grade-${grade.type}`;marker.innerHTML=badgeSvg(grade.type);marker.setAttribute("aria-label",badge.label);
    if(feedbackVisible())cell.append(notation,marker);else{cell.append(notation);cell.removeAttribute("title");}cell.addEventListener("click",()=>restoreAt(index+1));
    return cell;
  };
  // Note 72: Two plies share one row, matching the familiar white/black move-list layout.
  for(let i=0;i<moves.length;i+=2){
    const row=document.createElement("div");row.className="move-pair";
    const n=document.createElement("span");n.className="move-number";n.textContent=`${i/2+1}.`;
    // Note 73: Use the move's array index as the navigation target, not its displayed text.
    const w=createMoveCell(moves[i],i);
    const b=moves[i+1]?createMoveCell(moves[i+1],i+1):document.createElement("span");
    if(!moves[i+1])b.className="move-cell";
    row.append(n,w,b);wrap.appendChild(row);
  }
  // Note 74: replaceChildren swaps the completed list without parsing a large HTML string.
  $("moveList").replaceChildren(wrap);
  const activeIndex=cursor-1;
  const cells=wrap.querySelectorAll(".move-cell");
  cells.forEach((cell,i)=>cell.classList.toggle("current",i===activeIndex));
  const active=wrap.querySelector(".move-cell.current");
  active?.scrollIntoView({block:"nearest",inline:"nearest"});
}

function renderCurrentMoveBadge() {
  // Note 75: Remove the old badge first so repeated renders never stack duplicate overlays.
  boardEl.querySelector(".piece-notation-badge")?.remove();
  renderLiveFeedback();
  if(!feedbackVisible())return;
  if(cursor===0||!lastMove)return;
  const grade=notationGrades[cursor-1]||{type:"pending"};
  const info=badgeInfo[grade.type]||badgeInfo.unrated;
  const destination=boardEl.querySelector(`[data-square="${lastMove.to}"]`);
  // Note 76: A captured piece leaves no image at the destination, so there is nowhere to anchor a badge.
  if(!destination?.querySelector(".piece"))return;
  const badge=document.createElement("span");
  badge.className=`piece-notation-badge grade-${grade.type}`;
  badge.innerHTML=badgeSvg(grade.type);
  badge.title=info.label;
  badge.setAttribute("role","img");
  // Note 77: The accessible name communicates grade to users who cannot see the SVG symbol.
  badge.setAttribute("aria-label",info.label);
  destination.appendChild(badge);
}

const PIECE_VALUES={p:1,n:3,b:3,r:5,q:9,k:0};

// Note 78: Strip trailing annotation symbols so equivalent SAN forms can be compared consistently.
function normalizedSan(san) { return san.replace(/[+#?!]+$/g,""); }
// Note 79: A position remains in the opening book only while every preceding position matches.
function isBookMove(index) {
  for(let i=0;i<=index;i++)if(!BOOK_POSITIONS.has(bookHash(history[i+1])))return false;
  return true;
}
// Note 80: A forced move has no legal alternative in the position before that move.
function isForcedMove(index) {
  return new Chess(history[index]).moves().length===1;
}
const GRADE_T={good:0.07,inaccuracy:0.13,mistake:0.30,miss:0.12}; // expected-points loss limits for each label
const EP_SLOPE=0.4; // label curve; lower = more forgiving (1.6 was far too harsh)
// Note 81: Convert centipawns to a smooth win-probability-like value before applying grade thresholds.
function expectedPoints(scoreCp) {
  const pawns=scoreCp/100;
  return 1/(1+Math.exp(-EP_SLOPE*pawns));
}
function isSacrifice(move,afterFen,opponentBestUci) {
  // Note 82: A sacrifice is checked against the opponent's best reply, not guessed from material alone.
  if(!move||move.piece==="k"||!move.to)return false;
  if(!opponentBestUci||opponentBestUci.slice(2,4)!==move.to)return false;
  // Note 83: Simulate the capture and recaptures on fresh boards to avoid mutating shared game state.
  const after=new Chess(afterFen);
  let capture;
  try { capture=after.move({from:opponentBestUci.slice(0,2),to:opponentBestUci.slice(2,4),promotion:opponentBestUci[4]||"q"}); }
  catch { return false; }
  if(!capture?.captured||capture.captured!==move.piece)return false;
  const response=new Chess(afterFen);
  response.move({from:capture.from,to:capture.to,promotion:capture.promotion});
  const recaptures=response.moves({verbose:true}).filter(candidate=>candidate.to===capture.to&&candidate.captured);
  const recapturedValue=recaptures.reduce((best,candidate)=>Math.max(best,PIECE_VALUES[candidate.captured]||0),0);
  const netMaterialLoss=(PIECE_VALUES[move.piece]||0)-(PIECE_VALUES[move.captured]||0)-recapturedValue;
  return netMaterialLoss>0.5;
}
function isRetreat(move) {
  if(!move||move.piece==="p")return false;
  return move.color==="w"?Number(move.to[1])<Number(move.from[1]):Number(move.to[1])>Number(move.from[1]);
}
function uciToSanFromFen(uci,fen) {
  // Note 84: UCI coordinates need a position to become human-readable SAN notation.
  if(!uci||uci.length<4)return "";
  try {
    const position=new Chess(fen);
    return position.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]||"q"})?.san||"";
  } catch { return ""; }
}
function classifyMove({index,move,bestUci,afterBestUci,beforeCp,afterCp,beforeMate,afterMate,secondCp,afterFen}) {
  // Note 85: Grade the change in expected points, so the same centipawn swing is not treated identically everywhere.
  const loss=Math.max(0,expectedPoints(beforeCp)-expectedPoints(afterCp));
  const isBest=bestUci===`${move.from}${move.to}${move.promotion||""}`;
  // Note 86: MultiPV supplies a runner-up line, helping distinguish a uniquely necessary best move.
  const onlyMove=secondCp!==null&&expectedPoints(beforeCp)-expectedPoints(secondCp)>=0.15;
  const flippedState=(beforeCp<=-50&&afterCp>=-25)||(beforeCp>=-25&&beforeCp<=25&&afterCp>=50);
  // Note 87: Tactical labels combine engine evaluation with board facts and the previous move's grade.
  const sacrifice=isSacrifice(move,afterFen,afterBestUci);
  const boardAfter=new Chess(afterFen);
  const trickyThreat=sacrifice||(boardAfter.isCheck()&&boardAfter.moves().length<=2);
  const previousWasBad=index>0&&["inaccuracy","mistake","missedWin","blunder"].includes(notationGrades[index-1]?.type);
  const isMiss=loss>0.02&&((previousWasBad&&loss>=GRADE_T.miss)||(beforeCp>=10000&&afterCp<10000));
  const inBookChain=index<16&&notationGrades[index-1]?.type==="book";
  // Note 88: Ordered conditions give exceptional labels priority over broader loss thresholds.
  let type="good";
  if(loss<=0.02&&sacrifice&&afterCp>=-100&&beforeCp<500)type="brilliant";
  else if(isBest&&(flippedState||onlyMove))type="great";
  else if(isBest)type="best";
  else if(loss<=0.02)type="excellent";
  else if(isMiss)type="missedWin";
  else if(loss>0.02&&loss<=0.10&&!move.captured&&!isRetreat(move)&&trickyThreat)type="tricky";
  else if(loss<=GRADE_T.good)type="good";
  else if(loss<=GRADE_T.inaccuracy)type="inaccuracy";
  else if(loss<=GRADE_T.mistake)type="mistake";
  else type="blunder";
  // Note 89: Keep following-theory labels only for accurate moves in an established book sequence.
  if(inBookChain&&loss<=0.02&&["best","excellent","great"].includes(type))type="book"; // still following theory
  // Note 90: Return raw analysis alongside the label so review and explanation views share one result.
  return {type,loss,scoreCp:afterCp,beforeCp,beforeMate,afterMate,bestMove:uciToSanFromFen(bestUci,history[index])};
}
function scheduleMoveGrading(preserveCount=0) {
  // Note 91: A generation number invalidates late worker replies from an older board history.
  reviewMode=false;
  const generation=++notationGeneration;
  const activeCanBePreserved=notationCurrent&&notationCurrent.item.index<preserveCount;
  if(activeCanBePreserved)notationCurrent.item.generation=generation;
  else if(notationCurrent)notationEngine?.postMessage("stop");
  // Note 92: Keep work for unchanged earlier moves and discard jobs from the abandoned future branch.
  const preservedQueue=notationQueue.filter(item=>item.index<preserveCount).map(item=>({...item,generation}));
  const queuedIndexes=new Set(preservedQueue.map(item=>item.index));
  // Note 93: Book and forced labels need no search; only pending moves enter the analysis queue.
  notationGrades=moveHistory.map((_,index)=>{
    if(index<preserveCount&&notationGrades[index])return notationGrades[index];
    return isForcedMove(index)?{type:"forced"}:isBookMove(index)?{type:"book"}:{type:"pending"};
  });
  notationQueue=preservedQueue;
  if(activeCanBePreserved)queuedIndexes.add(notationCurrent.item.index);
  // Note 94: Each queued job captures its own FEN pair so later board changes cannot alter its input.
  for(let index=0;index<moveHistory.length;index++) {
    if(notationGrades[index].type!=="pending"||queuedIndexes.has(index))continue;
    const before=new Chess(history[index]);
    const move=before.move(moveHistory[index]);
    if(!move)continue;
    notationQueue.push({generation,index,move,beforeFen:history[index],afterFen:history[index+1],depth:Number($("depthRange").value)});
  }
  updateMoveList();
  processNextNotationJob();
}
function initNotationEngine() {
  try {
    // Note 95: A Web Worker runs Stockfish away from the UI thread so search does not freeze board input.
    notationEngine=new Worker("./engine/stockfish-19-lite-single.js");
    notationEngine.onmessage=event=>{
      const line=typeof event.data==="string"?event.data:String(event.data);
      if(line==="uciok") {
        // Note 96: UCI setup requests two candidate lines before searches begin.
        notationEngine.postMessage("setoption name MultiPV value 2");
        notationEngine.postMessage("isready");
      } else if(line==="readyok") {
        notationEngineReady=true;
        processNextNotationJob();
      } else if(line.startsWith("info ")&&notationCurrent) {
        // Note 97: Stockfish streams intermediate scores; only scores at the requested depth are retained.
        const depth=Number(line.match(/\bdepth (\d+)/)?.[1]||0);
        const multipv=Number(line.match(/\bmultipv (\d+)/)?.[1]||1);
        if(depth<notationCurrent.item.depth||line.includes(" lowerbound")||line.includes(" upperbound"))return;
        // Note 98: Centipawns and mate distances use different fields and need separate representations.
        const cp=line.match(/\bscore cp (-?\d+)/);
        const mate=line.match(/\bscore mate (-?\d+)/);
        if(cp) {
          notationCurrent.scores[multipv]=Number(cp[1]);
          delete notationCurrent.mates[multipv];
        } else if(mate) {
          notationCurrent.mates[multipv]=Number(mate[1]);
          notationCurrent.scores[multipv]=Number(mate[1])>0?10000:-10000;
        }
        // Note 99: The principal variation is UCI, then converted to SAN after the search completes.
        const pv=line.match(/\bpv ([a-h][1-8][a-h][1-8][qrbn]?)/);
        if(pv)notationCurrent.pvUci[multipv]=pv[1];
      } else if(line.startsWith("bestmove ")&&notationCurrent) {
        // Note 100: Ignore results for a generation that no longer describes the current move list.
        if(notationCurrent.item.generation!==notationGeneration) {
          notationCurrent=null;
          processNextNotationJob();
          return;
        }
        if(notationCurrent.phase==="before") {
          // Note 101: First search the position before the played move to learn its best alternative.
          notationCurrent.bestUci=line.split(/\s+/)[1];
          notationCurrent.beforeCp=notationCurrent.scores[1]??0;
          notationCurrent.beforeMate=notationCurrent.mates[1]??null;
          notationCurrent.secondCp=notationCurrent.scores[2]??null;
          startNotationPosition(notationCurrent.item.afterFen,"after");
        } else {
          // Note 102: The second search evaluates the resulting position from the opponent's perspective.
          const item=notationCurrent.item;
          const afterCp=new Chess(item.afterFen).isCheckmate()?10000:-(notationCurrent.scores[1]??0);
          const afterMate=notationCurrent.mates[1]===undefined?null:-notationCurrent.mates[1];
          notationCurrent.afterBestUci=notationCurrent.pvUci[1];
          if(item.generation===notationGeneration) {
            // Note 103: Publish a grade only after both before/after searches belong to the active history.
            notationGrades[item.index]=classifyMove({index:item.index,move:item.move,bestUci:notationCurrent.bestUci,afterBestUci:notationCurrent.afterBestUci,beforeCp:notationCurrent.beforeCp,afterCp,beforeMate:notationCurrent.beforeMate,afterMate,secondCp:notationCurrent.secondCp,afterFen:item.afterFen});
            updateMoveList();
          }
          notationCurrent=null;
          processNextNotationJob();
        }
      }
    };
    notationEngine.onerror=()=>{
      // Note 104: Mark outstanding work unavailable so the review UI does not wait forever.
      notationEngineReady=false;
      notationGrades=notationGrades.map(grade=>grade.type==="pending"?{type:"unrated"}:grade);
      notationCurrent=null;notationQueue=[];updateMoveList();
    };
    notationEngine.postMessage("uci");
  } catch {
    notationGrades=notationGrades.map(grade=>grade.type==="pending"?{type:"unrated"}:grade);
    updateMoveList();
  }
}
function processNextNotationJob() {
  // Note 105: This serial queue keeps one search active on the single-thread engine worker.
  if(!notationEngineReady||notationCurrent)return;
  while(notationQueue.length&&notationQueue[0].generation!==notationGeneration)notationQueue.shift();
  const item=notationQueue.shift();
  if(!item)return;
  notationCurrent={item,phase:"before",scores:{},mates:{},pvUci:{}};
  startNotationPosition(item.beforeFen,"before");
}
function startNotationPosition(fen,phase) {
  // Note 106: Reset per-search buffers so scores from one position cannot leak into the next.
  notationCurrent.phase=phase;
  notationCurrent.scores={};
  notationCurrent.mates={};
  notationCurrent.pvUci={};
  notationEngine.postMessage(`position fen ${fen}`);
  notationEngine.postMessage(`go depth ${notationCurrent.item.depth}`);
}

function drawAnnotations() {
  // Note 107: Replace the overlay as a whole so removed arrows cannot remain visible accidentally.
  boardEl.querySelector(".annotation-layer")?.remove();
  const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");
  svg.setAttribute("class","annotation-layer");svg.setAttribute("viewBox","0 0 800 800");svg.setAttribute("preserveAspectRatio","none");
  annotations.forEach(annotation=>drawAnnotationShape(svg,annotation,false));
  if(activeAnnotation)drawAnnotationShape(svg,activeAnnotation,true);
  boardEl.appendChild(svg);
}
function drawAnnotationPreview() {
  // Note 108: Keep one temporary preview node, separate from the committed annotation list.
  const svg=boardEl.querySelector(".annotation-layer");
  if(!svg)return;
  svg.querySelector(".annotation-preview")?.remove();
  if(activeAnnotation)drawAnnotationShape(svg,activeAnnotation,true);
}
function drawAnnotationShape(svg,annotation,isPreview) {
  // Note 109: SVG coordinates use an 800-unit viewBox, independent of the board's pixel dimensions.
  const ns="http://www.w3.org/2000/svg";
  const center=square=>{
    // Note 110: Convert chess coordinates into the currently displayed orientation's SVG grid.
    let {row,col}=coords(square);
    if(flipped){row=7-row;col=7-col;}
    return{x:col*100+50,y:row*100+50};
  };
  const group=document.createElementNS(ns,"g");
  group.setAttribute("class",isPreview?"annotation-mark annotation-preview":"annotation-mark");
  group.setAttribute("opacity",isPreview?".52":".8");
  if(annotation.id)group.dataset.annotationId=annotation.id;
  if(annotation.type==="square") {
    // Note 111: Circles encode square highlights; arrows use a shaft and a separately positioned arrowhead.
    const point=center(annotation.from),ring=document.createElementNS(ns,"circle");
    ring.setAttribute("cx",point.x);ring.setAttribute("cy",point.y);ring.setAttribute("r","46");
    ring.setAttribute("fill","none");ring.setAttribute("stroke",annotation.color);ring.setAttribute("stroke-width","6");
    group.appendChild(ring);
  } else {
    // Note 112: Unit and perpendicular vectors keep arrow geometry correct for any drag direction.
    const start=center(annotation.from),end=center(annotation.to);
    const dx=end.x-start.x,dy=end.y-start.y,length=Math.hypot(dx,dy);
    if(!length)return;
    const ux=dx/length,uy=dy/length,px=-uy,py=ux;
    const shaftStartX=start.x+ux*18,shaftStartY=start.y+uy*18;
    const tipX=end.x-ux*25,tipY=end.y-uy*25;
    const baseX=tipX-ux*31,baseY=tipY-uy*31;
    const shaft=document.createElementNS(ns,"line");
    shaft.setAttribute("x1",shaftStartX);shaft.setAttribute("y1",shaftStartY);
    shaft.setAttribute("x2",baseX);shaft.setAttribute("y2",baseY);
    shaft.setAttribute("stroke",annotation.color);shaft.setAttribute("stroke-width","17");shaft.setAttribute("stroke-linecap","round");
    const head=document.createElementNS(ns,"polygon");
    head.setAttribute("points",`${tipX},${tipY} ${baseX+px*23},${baseY+py*23} ${baseX-px*23},${baseY-py*23}`);
    head.setAttribute("fill",annotation.color);
    group.append(shaft,head);
  }
  svg.appendChild(group);
}
function squareAtPoint(clientX,clientY) {
  // Note 113: Reject pointer positions outside the board before converting pixels into board cells.
  const rect=boardEl.getBoundingClientRect();
  if(clientX<rect.left||clientX>=rect.right||clientY<rect.top||clientY>=rect.bottom)return null;
  const displayCol=Math.floor((clientX-rect.left)/rect.width*8);
  const displayRow=Math.floor((clientY-rect.top)/rect.height*8);
  // Note 114: Convert the displayed cell back to model coordinates when the board is flipped.
  const row=flipped?7-displayRow:displayRow;
  const col=flipped?7-displayCol:displayCol;
  return squareName(row,col);
}
function initEngine() {
  try {
    engine = new Worker("./engine/stockfish-19-lite-single.js");
    engine.onmessage = (event) => {
      const line=typeof event.data==="string"?event.data:String(event.data);
      if(line==="uciok"){engine.postMessage("isready");}
      if(line==="readyok"){engineReady=true;$("engineStatus").textContent="Stockfish ready";$("engineDot").parentElement.classList.add("ready");requestAnalysis();}
      if(line.startsWith("info ") && line.includes(" score ")) { if(pendingSearches<=1) parseEngineInfo(line); }
      if(line.startsWith("bestmove ")) {
        pendingSearches=Math.max(0,pendingSearches-1);
        if(pendingSearches>0)return; // stale result from a stopped search
        const best=line.split(/\s+/)[1];
        currentBest=best && best!=="(none)"?best:null;
        $("bestMove").textContent=currentBest?uciToSan(currentBest):"—";
        $("playBestBtn").disabled=!currentBest;
      }
    };
    engine.onerror=()=>{$("engineStatus").textContent="Engine failed to load";showToast("Couldn't load Stockfish. Check the engine files.");};
    engine.postMessage("uci");
  } catch(e) {$("engineStatus").textContent="Engine unavailable";console.error(e);}
}
function requestAnalysis() {
  if(!engineReady||!engine)return;
  if(pendingSearches>0)engine.postMessage("stop");
  engine.postMessage(`position fen ${game.fen()}`);
  pendingSearches++;
  currentBest=null;currentDepth=0;
  $("bestMove").textContent="Thinking…";$("playBestBtn").disabled=true;
  $("depthLabel").textContent="Depth —";
  engine.postMessage(`go depth ${$("depthRange").value}`);
}
function parseEngineInfo(line) {
  if(line.includes(" lowerbound")||line.includes(" upperbound"))return;
  const depth=Number(line.match(/\bdepth (\d+)/)?.[1]||0);
  const cp=line.match(/\bscore cp (-?\d+)/);
  const mate=line.match(/\bscore mate (-?\d+)/);
  const pv=line.match(/\bpv (.+)$/)?.[1];
  if(depth<currentDepth)return;
  currentDepth=depth;
  let score=cp?Number(cp[1])/100:mate?(Number(mate[1])>0?99:-99):0;
  if(game.turn()==="b")score=-score;
  $("depthLabel").textContent=`Depth ${depth}`;
  $("bigEval").textContent=mate?`M${Math.abs(Number(mate[1]))}`:`${score>=0?"+":""}${score.toFixed(2)}`;
  $("evalCaption").textContent=mate?"Forced mate detected":score>1?"White is better":score< -1?"Black is better":"The position is approximately equal";
  const whitePercent=50+Math.max(-45,Math.min(45,score*8));
  $("evalFill").style.height=`${whitePercent}%`;
  $("evalText").textContent=mate?"M":`${Math.abs(score).toFixed(1)}`;
  if(pv)$("pvLine").textContent=uciLineToSan(pv.split(" ").slice(0,8));
}
function uciToSan(uci) {
  if(!uci||uci.length<4)return "—";
  const clone=new Chess(game.fen());
  try{return clone.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]||"q"})?.san||uci;}catch{return uci;}
}
function uciLineToSan(list) {
  const clone=new Chess(game.fen());const out=[];
  for(const u of list){if(u.length<4)break;try{const m=clone.move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]||"q"});if(!m)break;out.push(m.san);}catch{break;}}
  return out.join(" · ")||"Principal variation will appear here.";
}

$("undoBtn").addEventListener("click",()=>{if(cursor>0)restoreAt(cursor-1);});
$("redoBtn").addEventListener("click",()=>{if(cursor<history.length-1)restoreAt(cursor+1);});
$("resetBtn").addEventListener("click",()=>{game.reset();historyStartFen=START_FEN;history=[game.fen()];moveHistory=[];notationGrades=[];cursor=0;lastMove=null;annotations=[];selected=null;renderBoard();requestAnalysis();scheduleMoveGrading();});
$("flipBtn").addEventListener("click",toggleBoardOrientation);
$("pastePgnBtn").addEventListener("click",()=>{$("pgnError").textContent="";$("pgnDialog").showModal();$("pgnInput").focus();});
$("pgnCancelBtn").addEventListener("click",()=>$("pgnDialog").close());
$("pgnForm").addEventListener("submit",e=>{e.preventDefault();importPgn($("pgnInput").value.trim());});
$("clearMarksBtn").addEventListener("click",()=>{annotations=[];renderBoard();});
$("copyFenBtn").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(game.fen());showToast("FEN copied.");}catch{showToast("Clipboard access unavailable.");}});
$("depthRange").addEventListener("input",e=>$("depthValue").textContent=e.target.value);
$("analyzeBtn").addEventListener("click",requestAnalysis);
$("playBestBtn").addEventListener("click",()=>{
  if(!currentBest)return;
  const u=currentBest;
  makeMove(u.slice(0,2),u.slice(2,4),u[4]||"q");
});

// ---------- Custom SVG badges (chess.com-style) ----------
const GRADE_COLORS={book:"#b68b73",brilliant:"#31a88d",great:"#7898b7",best:"#82a84e",excellent:"#83ad54",tricky:"#7658b4",good:"#789552",inaccuracy:"#d7ad45",missedWin:"#df8f62",mistake:"#df8f62",blunder:"#db5b57",forced:"#8a93a0",pending:"#65758a",unrated:"#65758a"};
const glyphExcl=x=>`<g transform="translate(${x} 0)"><rect x="-1.4" y="-7.4" width="2.8" height="8.6" rx="1.4"/><circle cy="5.3" r="1.6"/></g>`;
const glyphQues=x=>`<g transform="translate(${x} 0)"><path d="M-3.2 -3.8a3.2 3.2 0 1 1 4.7 2.8c-1.3.8-1.5 1.5-1.5 2.9" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><circle cy="5.3" r="1.6"/></g>`;
const glyphPair=(a,b)=>`<g transform="scale(.82)">${a(-5.3)}${b(5.3)}</g>`;
const stroked=d=>`<path d="${d}" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`;
const BADGE_GLYPHS={
  brilliant:()=>glyphPair(glyphExcl,glyphExcl),
  great:()=>glyphExcl(0),
  tricky:()=>glyphPair(glyphExcl,glyphQues),
  inaccuracy:()=>glyphPair(glyphQues,glyphExcl),
  mistake:()=>glyphQues(0),
  blunder:()=>glyphPair(glyphQues,glyphQues),
  best:()=>`<path d="M0 -7.6L2.2 -2.5L7.8 -2.3L3.4 1.2L4.9 6.7L0 3.6L-4.9 6.7L-3.4 1.2L-7.8 -2.3L-2.2 -2.5Z" stroke="#fff" stroke-width="1" stroke-linejoin="round"/>`,
  excellent:()=>`<g transform="translate(-.6 0)"><rect x="-6.5" y="-.9" width="3.1" height="7.4" rx=".8"/><path d="M-2.6 6.5V-.6L.2 -6.4C1.9 -6.6 3 -5.3 2.5 -3.6L1.9 -1.4H5.9C7.2 -1.4 8 -.3 7.7 1L6.5 5.3C6.3 6 5.6 6.5 4.8 6.5Z"/></g>`,
  good:()=>stroked("M-5.2 .4L-1.7 4L5.3 -4"),
  missedWin:()=>stroked("M-4.4 -4.4L4.4 4.4M4.4 -4.4L-4.4 4.4"),
  forced:()=>stroked("M-5.5 0H4.8M.2 -4.8L5 0L.2 4.8"),
  book:c=>`<path d="M0 -4.2C-2.2 -5.8 -5 -5.8 -7.2 -4.8V4.8C-5 3.8 -2.2 3.8 0 5.4ZM0 -4.2C2.2 -5.8 5 -5.8 7.2 -4.8V4.8C5 3.8 2.2 3.8 0 5.4Z" stroke="${c}" stroke-width=".9" stroke-linejoin="round"/>`,
  pending:()=>`<circle cx="-5" r="1.7"/><circle r="1.7"/><circle cx="5" r="1.7"/>`,
  unrated:()=>`<rect x="-5" y="-1.3" width="10" height="2.6" rx="1.3"/>`
};
function badgeSvg(type) {
  const t=BADGE_GLYPHS[type]?type:"unrated",color=GRADE_COLORS[t];
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="${color}"/><g transform="translate(12 12)" fill="#fff">${BADGE_GLYPHS[t](color)}</g></svg>`;
}

// ---------- Game review ----------
const REVIEW_ROWS=["brilliant","great","tricky","book","best","excellent","good","inaccuracy","mistake","missedWin","blunder"];
const REVIEW_LABELS={brilliant:"Brilliant",great:"Great",tricky:"Tricky",book:"Book",best:"Best",excellent:"Excellent",good:"Good",inaccuracy:"Inaccuracy",mistake:"Mistake",missedWin:"Miss",blunder:"Blunder",forced:"Forced"};
// accuracy % -> approximate rating (an estimate, not an official formula)
const RATING_ANCHORS=[[0,100],[30,250],[45,450],[55,700],[65,900],[75,1400],[82,1800],[88,2200],[93,2600],[97,3000],[100,3200]];
const firstMoverParity=()=>historyStartFen.split(" ")[1]==="b"?1:0;
const sideOf=index=>(index+firstMoverParity())%2; // 0 = white, 1 = black
const ACC_SLOPE=0.8; // accuracy uses its own, steeper curve than the move labels
function moveAccuracy(grade) {
  if(grade.type==="book")return 100;
  const ep=cp=>1/(1+Math.exp(-ACC_SLOPE*cp/100));
  const loss=Math.max(0,ep(grade.beforeCp??grade.scoreCp)-ep(grade.scoreCp));
  return Math.max(0,Math.min(100,103.1668*Math.exp(-0.04354*loss*100)-3.1669));
}
function gameAccuracy(list) {
  if(!list.length)return null;
  const mean=list.reduce((a,b)=>a+b,0)/list.length;
  const harmonic=list.length/list.reduce((a,b)=>a+1/Math.max(b,1),0);
  return (mean+harmonic)/2;
}
function ratingFromAccuracy(acc) {
  for(let k=1;k<RATING_ANCHORS.length;k++) {
    if(acc<=RATING_ANCHORS[k][0]) {
      const [x0,y0]=RATING_ANCHORS[k-1],[x1,y1]=RATING_ANCHORS[k];
      return Math.round((y0+(y1-y0)*(acc-x0)/(x1-x0))/50)*50;
    }
  }
  return 3200;
}
// ---------- Live move feedback ----------
let reviewMode=false,wasAnalyzing=false,liveFeedbackOn=true;
try{liveFeedbackOn=localStorage.getItem("cc.liveFeedback")!=="off";}catch{}
const feedbackVisible=()=>liveFeedbackOn||reviewMode;
function renderLiveFeedback() {
  const el=$("liveFeedback");
  if(!el)return;
  const show=Boolean(feedbackVisible()&&cursor>0&&lastMove);
  el.classList.toggle("show",show);
  if(!show){
    $("lfBadge").replaceChildren();
    $("lfMove").textContent="";
    $("lfGrade").textContent="";
    $("gradeExplanation").textContent="";
    el.dataset.key="";
    return;
  }
  const index=cursor-1,g=notationGrades[index]||{type:"pending"},key=`${index}|${g.type}`;
  if(el.dataset.key===key)return;
  el.dataset.key=key;
  const label=g.type==="pending"?"Analyzing…":(REVIEW_LABELS[g.type]||"");
  el.style.setProperty("--c",GRADE_COLORS[g.type]||"#65758a");
  $("lfBadge").innerHTML=badgeSvg(g.type);
  $("lfMove").textContent=moveHistory[index];
  $("lfGrade").textContent=label;
  if(g.type==="pending") {
    $("gradeExplanation").textContent="Waiting for Stockfish to finish grading this move…";
    return;
  }
  requestMoveExplanation(index,g,key);
}
function getCoachStatus() {
  if(!coachStatusPromise)coachStatusPromise=fetch("/api/status").then(response=>response.ok?response.json():Promise.reject(new Error("Coach server unavailable.")));
  return coachStatusPromise;
}
async function requestMoveExplanation(index,grade,renderKey) {
  const beforeFen=history[index],afterFen=history[index+1],move=moveHistory[index];
  const cacheKey=[beforeFen,afterFen,move,grade.type,grade.bestMove||"",grade.beforeMate??"",grade.afterMate??""].join("|");
  if(explanationCache.has(cacheKey)) {
    $("gradeExplanation").textContent=explanationCache.get(cacheKey);
    return;
  }
  const output=$("gradeExplanation");
  output.textContent="Generating a position-specific explanation…";
  const stillActive=()=>$("liveFeedback").dataset.key===renderKey;
  try {
    const status=await getCoachStatus();
    if(!stillActive())return;
    if(!status.configured) {
      output.textContent="Gemini is ready to connect. Add GEMINI_API_KEY to the project root .env file, then restart the server.";
      return;
    }
    const response=await fetch("/api/explain",{
      method:"POST",
      headers:{"content-type":"application/json"},
      body:JSON.stringify({
        beforeFen,afterFen,move,grade:grade.type,bestMove:grade.bestMove,
        beforeScore:grade.beforeCp,afterScore:grade.scoreCp,expectedPointsLoss:grade.loss,
        beforeMate:grade.beforeMate,afterMate:grade.afterMate
      })
    });
    const result=await response.json();
    if(!response.ok)throw new Error(result.error||"Gemini could not explain this move.");
    if(typeof result.text!=="string"||!result.text.trim())throw new Error("Gemini returned an empty explanation.");
    explanationCache.set(cacheKey,result.text.trim());
    if(stillActive())output.textContent=result.text.trim();
  } catch(error) {
    if(stillActive())output.textContent=error.message.includes("Failed to fetch")
      ?"Coach server unavailable. Start the app with npm start to enable Gemini explanations."
      :error.message;
  }
}
function updateReviewButton() {
  const btn=$("reviewBtn");
  if(!btn)return;
  const total=moveHistory.length,done=notationGrades.filter(g=>g&&g.type!=="pending").length;
  const analyzing=total>0&&done<total;
  btn.disabled=total===0||analyzing;
  btn.classList.toggle("analyzing",analyzing);
  btn.style.setProperty("--p",`${total?Math.round(done/total*100):0}%`);
  btn.querySelector("span").textContent=analyzing?`${done}/${total}`:"Review";
  btn.closest(".board-column")?.classList.toggle("is-analyzing",analyzing);
  $("gradeProgress")?.classList.toggle("show",analyzing);
  if($("gpFill"))$("gpFill").style.width=`${total?done/total*100:0}%`;
  if($("gpCount"))$("gpCount").textContent=`${done} / ${total} moves`;
  if(wasAnalyzing&&!analyzing&&total){btn.classList.add("ready-pop");setTimeout(()=>btn.classList.remove("ready-pop"),1000);}
  wasAnalyzing=analyzing;
}
function animateReview(root) {
  const els=[...root.querySelectorAll(".rv-count")];
  const fmt=(el,v)=>{el.textContent=v.toFixed(Number(el.dataset.dec)||0)+(el.dataset.suffix||"");};
  const finish=()=>els.forEach(el=>fmt(el,Number(el.dataset.to)));
  if(window.matchMedia("(prefers-reduced-motion: reduce)").matches){finish();return;}
  const start=performance.now()+250,DURATION=1100;
  const tick=now=>{
    const k=Math.max(0,Math.min(1,(now-start)/DURATION)),eased=1-Math.pow(1-k,3);
    els.forEach(el=>fmt(el,Number(el.dataset.to)*eased));
    if(k<1&&$("reviewDialog").open)requestAnimationFrame(tick);else finish();
  };
  requestAnimationFrame(tick);
}
function openReview() {
  reviewMode=true;
  updateMoveList();
  const side=[{counts:{},accs:[]},{counts:{},accs:[]}];
  moveHistory.forEach((_,i)=>{
    const g=notationGrades[i];
    if(!g||g.type==="pending"||g.type==="unrated"||g.type==="forced")return;
    const s=side[sideOf(i)];
    s.counts[g.type]=(s.counts[g.type]||0)+1;
    s.accs.push(moveAccuracy(g));
  });
  const acc=side.map(s=>gameAccuracy(s.accs));
  const rating=acc.map(a=>a===null?null:ratingFromAccuracy(a));
  const count=(to,dec=0,suffix="")=>to===null?"—":`<b class="rv-count" data-to="${to}" data-dec="${dec}" data-suffix="${suffix}">${(0).toFixed(dec)}${suffix}</b>`;
  const meter=(v,max)=>v===null?"":`<i class="rv-fill" style="--w:${Math.min(100,v/max*100).toFixed(1)}%"></i>`;
  const pillRow=(label,vals,dec,suffix,max,d)=>`<span style="--d:${d}">${label}</span><span class="rv-pill w" style="--d:${d}">${count(vals[0],dec,suffix)}${meter(vals[0],max)}</span><span></span><span class="rv-pill b" style="--d:${d}">${count(vals[1],dec,suffix)}${meter(vals[1],max)}</span>`;
  const countRows=REVIEW_ROWS.map((t,k)=>{
    const d=k+4,c=GRADE_COLORS[t];
    return `<span style="--d:${d}">${REVIEW_LABELS[t]}</span><span class="rv-num" style="--d:${d};color:${c}">${count(side[0].counts[t]||0)}</span><i class="rv-dot" style="--d:${d}">${badgeSvg(t)}</i><span class="rv-num" style="--d:${d};color:${c}">${count(side[1].counts[t]||0)}</span>`;
  }).join("");
  const offset=firstMoverParity(),startNumber=Number(historyStartFen.split(" ")[5])||1,rows=[];
  moveHistory.forEach((san,i)=>{
    const row=Math.floor((i+offset)/2);
    rows[row]=rows[row]||{n:startNumber+row,cells:["",""]};
    const g=notationGrades[i]||{type:"unrated"},info=badgeInfo[g.type]||badgeInfo.unrated;
    rows[row].cells[sideOf(i)]=`<button class="rv-cell" data-i="${i}" title="${info.label}"><i class="rv-dot">${badgeSvg(g.type)}</i>${san}<small>${REVIEW_LABELS[g.type]||""}</small></button>`;
  });
  const moveRows=rows.map((r,idx)=>`<div class="rv-pair" style="--d:${Math.min(idx,32)}"><span>${r.n}.</span>${r.cells[0]||"<span></span>"}${r.cells[1]||"<span></span>"}</div>`).join("");
  const unrated=notationGrades.some(g=>g?.type==="unrated");
  $("reviewBody").innerHTML=`
    <div class="rv-head"><div><span class="eyebrow">GAME REVIEW</span><h2>${moveHistory.length} moves analyzed</h2></div><button class="tool-button" data-close type="button">✕</button></div>
    <div class="rv-scroll">
      <div class="rv-grid">
        <span></span><span class="rv-tag">WHITE</span><span></span><span class="rv-tag">BLACK</span>
        ${pillRow("Accuracy",acc,1,"%",100,0)}
        <i class="rv-sep"></i>
        ${pillRow("Game rating",rating,0,"",3200,2)}
        <i class="rv-sep"></i>
        ${countRows}
      </div>
      <div class="rv-title">ALL MOVES</div>
      <div class="rv-moves">${moveRows}</div>
      <p class="rv-note">Game rating is an estimate from accuracy. Click a move to jump to it.${unrated?" Some moves could not be analyzed.":""}</p>
    </div>`;
  $("reviewDialog").showModal();
  animateReview($("reviewBody"));
}
const feedbackToggle=$("feedbackToggle");
if(feedbackToggle){
  feedbackToggle.checked=liveFeedbackOn;
  feedbackToggle.addEventListener("change",()=>{
    liveFeedbackOn=feedbackToggle.checked;reviewMode=false;
    try{localStorage.setItem("cc.liveFeedback",liveFeedbackOn?"on":"off");}catch{}
    updateMoveList();
  });
}
$("reviewBtn").addEventListener("click",openReview);
$("reviewDialog").addEventListener("click",e=>{
  const dialog=$("reviewDialog"),cell=e.target.closest(".rv-cell");
  if(cell){dialog.close();restoreAt(Number(cell.dataset.i)+1);}
  else if(e.target===dialog||e.target.closest("[data-close]"))dialog.close();
});

renderBoard();
initEngine();
initNotationEngine();
