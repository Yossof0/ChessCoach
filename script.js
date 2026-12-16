import { Chess } from "https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const boardEl = document.querySelector("#board");
const $ = (id) => document.getElementById(id);
const game = new Chess();
let history = [game.fen()];
let moveHistory = [];
let cursor = 0;
let historyStartFen = START_FEN;
let selected = null;
let legalTargets = [];
let annotations = [];
let flipped = false;
let lastMove = null;
let engine = null;
let engineReady = false;
let engineBusy = false;
let currentBest = null;
let currentEval = 0;
let currentDepth = 0;
let searchToken = 0;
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
const files = "abcdefgh";
const squareName = (row,col) => files[col] + (8-row);
const coords = (sq) => ({row:8-Number(sq[1]),col:files.indexOf(sq[0])});
const showToast = (message) => {
  $("toast").textContent = message;
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>$("toast").classList.remove("show"),1800);
};

function renderBoard() {
  boardEl.innerHTML = "";
  boardEl.closest(".board-column")?.classList.toggle("orientation-flipped",flipped);
  const displayRows = Array.from({length:8},(_,i)=>flipped?7-i:i);
  const displayCols = Array.from({length:8},(_,i)=>flipped?7-i:i);
  const legalMoves = selected ? game.moves({square:selected, verbose:true}) : [];
  legalTargets = legalMoves.map(m=>m.to);

  for (const row of displayRows) for (const col of displayCols) {
    const sq = squareName(row,col);
    const piece = game.get(sq);
    const el = document.createElement("button");
    el.type = "button";
    el.className = `square ${(row+col)%2===0?"light":"dark"}`;
    el.dataset.square = sq;
    el.setAttribute("role","gridcell");
    el.setAttribute("aria-label",`${sq}${piece?` ${piece.color==="w"?"white":"black"} ${piece.type}`:""}`);
    if (selected===sq) el.classList.add("selected");
    if (lastMove && (lastMove.from===sq || lastMove.to===sq)) el.classList.add("last");
    if (legalTargets.includes(sq)) el.classList.add(game.get(sq)?"capture":"legal");
    if ((flipped?row===0:row===7)) { el.classList.add("coord-file"); el.dataset.file=sq[0]; }
    if ((flipped?col===7:col===0)) { el.classList.add("coord-rank"); el.dataset.rank=sq[1]; }
    if (piece) {
      const image = document.createElement("img");
      image.className = `piece ${piece.color==="w"?"white-piece":"black-piece"}`;
      image.src = `./pieces/${piece.color}${piece.type.toUpperCase()}.svg`;
      image.alt = `${piece.color==="w"?"White":"Black"} ${piece.type}`;
      image.draggable = false;
      el.appendChild(image);
    }
    el.addEventListener("click",onSquareClick);
    el.addEventListener("pointerdown",onPointerDown);
    boardEl.appendChild(el);
  }
  drawAnnotations();
  updateMoveList();
  $("undoBtn").disabled = cursor===0;
  $("redoBtn").disabled = cursor>=history.length-1;
}

function onSquareClick(e) {
  if (suppressNextClick) { suppressNextClick=false; return; }
  const sq=e.currentTarget.dataset.square;
  if (annotations.length) { annotations=[]; }
  const piece=game.get(sq);
  if(selected && legalTargets.includes(sq)) { makeMove(selected,sq); return; }
  if(selected===sq) selected=null;
  else if(piece && piece.color===game.turn()) selected=sq;
  else selected=null;
  renderBoard();
}

function highlightLegalMoves(sq) {
  selected=sq;
  legalTargets=game.moves({square:sq,verbose:true}).map(move=>move.to);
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
  if(rightStart && rightPointerId===e.pointerId) {
    const to=squareAtPoint(e.clientX,e.clientY);
    activeAnnotation=to?{from:rightStart,to,type:to===rightStart?"square":"arrow",color:rightColor,preview:true}:null;
    drawAnnotationPreview();
  }
  if(dragFrom && dragPointerId===e.pointerId && dragGhost) {
    if(Math.hypot(e.clientX-dragStartX,e.clientY-dragStartY)>5) {
      dragSource?.classList.add("drag-source-hidden");
      dragMoved=true;
    }
    dragGhost.style.left=`${e.clientX-dragGhost.getBoundingClientRect().width/2}px`;
    dragGhost.style.top=`${e.clientY-dragGhost.getBoundingClientRect().height/2}px`;
  }
});
document.addEventListener("pointerup",e=>{
  if(rightStart && rightPointerId===e.pointerId) {
    const from=rightStart,to=squareAtPoint(e.clientX,e.clientY);
    const type=to===from?"square":"arrow";
    if(to) {
      const existing=annotations.findIndex(a=>a.type===type&&a.from===from&&a.to===to&&a.color===rightColor);
      if(existing>=0)annotations.splice(existing,1);
      else {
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
    rightStart=null;rightPointerId=null;rightColor=null;activeAnnotation=null;
    drawAnnotations();
  }
  if(dragFrom && dragPointerId===e.pointerId) {
    const from=dragFrom,target=document.elementFromPoint(e.clientX,e.clientY)?.closest(".square"),to=target?.dataset.square,moved=dragMoved,wasSelected=dragWasSelected;
    clearPieceDrag();
    if(moved) {
      suppressNextClick=true;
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
  const fromEl=boardEl.querySelector(`[data-square="${from}"]`),toEl=boardEl.querySelector(`[data-square="${to}"]`),img=toEl?.querySelector(".piece");
  if(!fromEl||!toEl||!img?.animate)return;
  const a=fromEl.getBoundingClientRect(),b=toEl.getBoundingClientRect();
  const dx=a.left+a.width/2-(b.left+b.width/2),dy=a.top+a.height/2-(b.top+b.height/2);
  img.animate([{transform:`translate(${dx}px,${dy}px) scale(.94)`},{transform:"translate(0,0) scale(1)"}],{duration:190,easing:"cubic-bezier(.2,.8,.2,1)"});
}

function makeMove(from,to,promotion="q") {
  try {
    const move = game.move({from,to,promotion});
    if (!move) return;
    history = history.slice(0,cursor+1);
    moveHistory = moveHistory.slice(0,cursor);
    history.push(game.fen());
    moveHistory.push(move.san);
    cursor++;
    lastMove={from:move.from,to:move.to};
    selected=null;
    annotations=[];
    renderBoard();
    animatePieceMove(move.from,move.to);
    requestAnalysis();
  } catch { showToast("That move isn't legal."); }
}
function restoreAt(index) {
  annotations=[];
  selected=null;
  cursor=Math.max(0,Math.min(index,history.length-1));
  game.load(historyStartFen);
  for (const san of moveHistory.slice(0,cursor)) {
    try { game.move(san); } catch (err) { console.error("Could not replay move:",san,err); }
  }
  selected=null;
  const verbose=game.history({verbose:true});
  const last=verbose.at(-1);
  lastMove=last?{from:last.from,to:last.to}:null;
  renderBoard();
  requestAnalysis();
}
function toggleBoardOrientation() {
  flipped=!flipped;
  renderBoard();
}
function importPgn(text) {
  const imported=new Chess();
  try {
    imported.loadPgn(text);
    const importedMoves=imported.history({verbose:true});
    const startFen=imported.header().FEN||START_FEN;
    const replay=new Chess(startFen),nextHistory=[replay.fen()],nextMoveHistory=[];
    for(const move of importedMoves) {
      const applied=replay.move({from:move.from,to:move.to,promotion:move.promotion});
      if(!applied)throw new Error("Invalid PGN move");
      nextHistory.push(replay.fen());
      nextMoveHistory.push(applied.san);
    }
    historyStartFen=startFen;
    game.load(startFen);
    for(const san of nextMoveHistory)game.move(san);
    history=nextHistory;
    moveHistory=nextMoveHistory;
    cursor=moveHistory.length;
    lastMove=importedMoves.length?{from:importedMoves.at(-1).from,to:importedMoves.at(-1).to}:null;
    selected=null;
    annotations=[];
    $("pgnError").textContent="";
    $("pgnDialog").close();
    renderBoard();
    requestAnalysis();
    return true;
  } catch {
    $("pgnError").textContent="Couldn't read that PGN. Check the game text and try again.";
    return false;
  }
}
function navigateHistory(key) {
  if (key==="ArrowLeft") restoreAt(Math.max(cursor-1,0)); // previous move
  else if (key==="ArrowRight") restoreAt(Math.min(cursor+1,history.length-1)); // next move
  else if (key==="ArrowUp") restoreAt(0); // start of current branch
  else if (key==="ArrowDown") restoreAt(history.length-1); // end of current branch
}
document.addEventListener("keydown",e=>{
  const tag=e.target?.tagName?.toLowerCase();
  if (tag==="input" || tag==="textarea" || tag==="select" || e.target?.isContentEditable) return;
  if(e.key.toLowerCase()==="f") {
    e.preventDefault();
    toggleBoardOrientation();
    return;
  }
  if (!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key)) return;
  e.preventDefault();
  navigateHistory(e.key);
});

function updateMoveList() {
  const moves=moveHistory;
  $("moveCount").textContent=`${moves.length} ${moves.length===1?"move":"moves"}`;
  if (!moves.length) {$("moveList").innerHTML='<p class="empty-state">Make a move to start your analysis.</p>';return;}
  const wrap=document.createElement("div");
  for(let i=0;i<moves.length;i+=2){
    const row=document.createElement("div");row.className="move-pair";
    const n=document.createElement("span");n.className="move-number";n.textContent=`${i/2+1}.`;
    const w=document.createElement("span");w.className="move-cell";w.textContent=moves[i];w.title="Jump to this move";
    w.addEventListener("click",()=>restoreAt(i+1));
    const b=document.createElement("span");b.className="move-cell";b.textContent=moves[i+1]||"";
    if(moves[i+1])b.addEventListener("click",()=>restoreAt(i+2));
    row.append(n,w,b);wrap.appendChild(row);
  }
  $("moveList").replaceChildren(wrap);
  const activeIndex=cursor-1;
  const cells=wrap.querySelectorAll(".move-cell");
  cells.forEach((cell,i)=>cell.classList.toggle("current",i===activeIndex));
  const active=wrap.querySelector(".move-cell.current");
  active?.scrollIntoView({block:"nearest",inline:"nearest"});
}

function drawAnnotations() {
  boardEl.querySelector(".annotation-layer")?.remove();
  const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");
  svg.setAttribute("class","annotation-layer");svg.setAttribute("viewBox","0 0 800 800");svg.setAttribute("preserveAspectRatio","none");
  annotations.forEach(annotation=>drawAnnotationShape(svg,annotation,false));
  if(activeAnnotation)drawAnnotationShape(svg,activeAnnotation,true);
  boardEl.appendChild(svg);
}
function drawAnnotationPreview() {
  const svg=boardEl.querySelector(".annotation-layer");
  if(!svg)return;
  svg.querySelector(".annotation-preview")?.remove();
  if(activeAnnotation)drawAnnotationShape(svg,activeAnnotation,true);
}
function drawAnnotationShape(svg,annotation,isPreview) {
  const ns="http://www.w3.org/2000/svg";
  const center=square=>{
    let {row,col}=coords(square);
    if(flipped){row=7-row;col=7-col;}
    return{x:col*100+50,y:row*100+50};
  };
  const group=document.createElementNS(ns,"g");
  group.setAttribute("class",isPreview?"annotation-mark annotation-preview":"annotation-mark");
  group.setAttribute("opacity",isPreview?".52":".8");
  if(annotation.id)group.dataset.annotationId=annotation.id;
  if(annotation.type==="square") {
    const point=center(annotation.from),ring=document.createElementNS(ns,"circle");
    ring.setAttribute("cx",point.x);ring.setAttribute("cy",point.y);ring.setAttribute("r","46");
    ring.setAttribute("fill","none");ring.setAttribute("stroke",annotation.color);ring.setAttribute("stroke-width","6");
    group.appendChild(ring);
  } else {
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
  const rect=boardEl.getBoundingClientRect();
  if(clientX<rect.left||clientX>=rect.right||clientY<rect.top||clientY>=rect.bottom)return null;
  const displayCol=Math.floor((clientX-rect.left)/rect.width*8);
  const displayRow=Math.floor((clientY-rect.top)/rect.height*8);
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
      if(line.startsWith("info ") && line.includes(" score ")) parseEngineInfo(line);
      if(line.startsWith("bestmove ")) {
        engineBusy=false;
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
  searchToken++;
  engine.postMessage("stop");
  engine.postMessage("ucinewgame");
  engine.postMessage(`position fen ${game.fen()}`);
  engineBusy=true;currentBest=null;currentDepth=0;
  $("bestMove").textContent="Thinking…";$("playBestBtn").disabled=true;
  $("depthLabel").textContent="Depth —";
  engine.postMessage(`go depth ${$("depthRange").value}`);
}
function parseEngineInfo(line) {
  const depth=Number(line.match(/\bdepth (\d+)/)?.[1]||0);
  const cp=line.match(/\bscore cp (-?\d+)/);
  const mate=line.match(/\bscore mate (-?\d+)/);
  const pv=line.match(/\bpv (.+)$/)?.[1];
  if(depth<currentDepth)return;
  currentDepth=depth;
  let score=cp?Number(cp[1])/100:mate?(Number(mate[1])>0?99:-99):0;
  if(game.turn()==="b")score=-score;
  currentEval=score;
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
$("resetBtn").addEventListener("click",()=>{game.reset();historyStartFen=START_FEN;history=[game.fen()];moveHistory=[];cursor=0;lastMove=null;annotations=[];selected=null;renderBoard();requestAnalysis();});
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
$("movesTab").addEventListener("click",()=>$("moveList").scrollIntoView({behavior:"smooth",block:"center"}));

renderBoard();
initEngine();
