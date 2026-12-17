import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT=resolve(fileURLToPath(new URL(".",import.meta.url)));
const MIME_TYPES={".css":"text/css; charset=utf-8",".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".json":"application/json; charset=utf-8",".mjs":"text/javascript; charset=utf-8",".svg":"image/svg+xml",".txt":"text/plain; charset=utf-8",".wasm":"application/wasm"};

async function loadLocalEnv() {
  try {
    const contents=await readFile(resolve(ROOT,".env"),"utf8");
    for(const line of contents.split(/\r?\n/)) {
      const match=line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if(!match||process.env[match[1]]!==undefined)continue;
      const value=match[2].replace(/^(["'])(.*)\1$/,"$2");
      process.env[match[1]]=value;
    }
  } catch(error) {
    if(error.code!=="ENOENT")throw error;
  }
}

await loadLocalEnv();
const PORT=Number(process.env.PORT)||8001;
const HOST=process.env.HOST||"127.0.0.1";
const MODEL=process.env.GEMINI_MODEL||"gemini-3.5-flash-lite";

function sendJson(response,status,payload) {
  response.writeHead(status,{"content-type":"application/json; charset=utf-8","cache-control":"no-store"});
  response.end(JSON.stringify(payload));
}

async function readJsonBody(request) {
  const chunks=[];
  let size=0;
  for await(const chunk of request) {
    size+=chunk.length;
    if(size>32_768)throw Object.assign(new Error("Request is too large."),{status:413});
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw Object.assign(new Error("Request body must be valid JSON."),{status:400}); }
}

function coachPrompt(data) {
  return [
    "Explain one chess move as a concise, accurate coach. The user wants concrete effects: threats, attacked and defended pieces, tactical motifs, escapes, and forced or missed mate.",
    "Use the supplied Stockfish grade and evaluations as evidence. The FENs are authoritative; reason from the actual board and legal moves.",
    "Do not claim a piece can be won merely because it is attacked. Count defenders and attackers, and mention if a king or another piece protects it.",
    "Only say mate is forced when Stockfish reports a forced mate or the resulting position is checkmate. A plausible mating threat is not the same as forced mate.",
    "If there is no notable tactic, explain the move's real positional effect in plain language. Avoid generic praise, invented plans, engine jargon, and numeric centipawn scores.",
    "Write one or two natural sentences suitable for text-to-speech. Return only the explanation, with no heading or markdown.",
    "Move analysis data:",
    JSON.stringify(data)
  ].join("\n");
}

async function explainWithGemini(data) {
  const key=process.env.GEMINI_API_KEY;
  if(!key)return {status:503,payload:{error:"Gemini is not configured. Add GEMINI_API_KEY to the project root .env file, then restart the server."}};

  let upstream;
  try {
    upstream=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`,{
      method:"POST",
      headers:{"content-type":"application/json","x-goog-api-key":key},
      body:JSON.stringify({
        systemInstruction:{parts:[{text:"You are a precise chess coach. Never claim a tactic that is not supported by the supplied position."}]},
        contents:[{role:"user",parts:[{text:coachPrompt(data)}]}],
        generationConfig:{temperature:0.25,maxOutputTokens:140}
      }),
      signal:AbortSignal.timeout(30_000)
    });
  } catch {
    return {status:502,payload:{error:"Could not reach Gemini. Check the connection and try again."}};
  }

  let result;
  try { result=await upstream.json(); }
  catch { return {status:502,payload:{error:"Gemini returned an unreadable response."}}; }
  if(!upstream.ok) {
    const code=String(result.error?.status||result.error?.code||upstream.status);
    const providerMessage=String(result.error?.message||"No provider message was returned.")
      .replaceAll(key,"[redacted]")
      .replace(/\s+/g," ")
      .slice(0,320);
    const detail=`Gemini ${code}: ${providerMessage}`;
    console.error(`[Gemini] ${upstream.status} ${code}: ${providerMessage}`);
    return {status:502,payload:{error:detail}};
  }
  const text=result.candidates?.[0]?.content?.parts?.map(part=>part.text||"").join(" ").trim();
  if(!text)return {status:502,payload:{error:"Gemini did not return an explanation."}};
  return {status:200,payload:{text}};
}

async function serveStatic(pathname,response) {
  let decoded;
  try { decoded=decodeURIComponent(pathname); }
  catch { response.writeHead(400).end("Bad request");return; }
  const relative=decoded==="/"?"index.html":decoded.replace(/^\/+/,"");
  const file=resolve(ROOT,relative);
  if((file!==ROOT&&!file.startsWith(`${ROOT}${sep}`))||relative.split(/[\\/]/).some(part=>part.startsWith("."))||relative==="server.mjs") {
    response.writeHead(404).end("Not found");return;
  }
  try {
    const body=await readFile(file);
    response.writeHead(200,{"content-type":MIME_TYPES[extname(file)]||"application/octet-stream","x-content-type-options":"nosniff"});
    response.end(body);
  } catch(error) {
    response.writeHead(error.code==="ENOENT"?404:500).end(error.code==="ENOENT"?"Not found":"Server error");
  }
}

const server=createServer(async(request,response)=>{
  const url=new URL(request.url,"http://localhost");
  if(url.pathname==="/api/status"&&request.method==="GET") {
    sendJson(response,200,{configured:Boolean(process.env.GEMINI_API_KEY),model:MODEL});
    return;
  }
  if(url.pathname==="/api/explain"&&request.method==="POST") {
    let data;
    try { data=await readJsonBody(request); }
    catch(error) { sendJson(response,error.status||400,{error:error.message});return; }
    if(!data||typeof data!=="object"||typeof data.beforeFen!=="string"||typeof data.afterFen!=="string"||typeof data.move!=="string"||typeof data.grade!=="string") {
      sendJson(response,400,{error:"Move, grade, and before/after positions are required."});return;
    }
    const result=await explainWithGemini({
      beforeFen:data.beforeFen.slice(0,200),
      afterFen:data.afterFen.slice(0,200),
      move:data.move.slice(0,24),
      grade:data.grade.slice(0,24),
      bestMove:typeof data.bestMove==="string"?data.bestMove.slice(0,24):null,
      beforeScore:Number.isFinite(data.beforeScore)?data.beforeScore:null,
      afterScore:Number.isFinite(data.afterScore)?data.afterScore:null,
      expectedPointsLoss:Number.isFinite(data.expectedPointsLoss)?data.expectedPointsLoss:null,
      beforeMate:Number.isFinite(data.beforeMate)?data.beforeMate:null,
      afterMate:Number.isFinite(data.afterMate)?data.afterMate:null
    });
    sendJson(response,result.status,result.payload);
    return;
  }
  if(request.method!=="GET"&&request.method!=="HEAD") {
    response.writeHead(405,{allow:"GET, HEAD"}).end("Method not allowed");return;
  }
  await serveStatic(url.pathname,response);
});

server.listen(PORT,HOST,()=>console.log(`Chess Coach running at http://${HOST}:${PORT}`));