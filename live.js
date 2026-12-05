(() => {
'use strict';
const $=id=>document.getElementById(id);
const times=[['11:00 AM','11:10 AM'],['11:45 AM','11:55 AM'],['12:30 PM','12:40 PM'],['1:15 PM','1:25 PM'],['2:00 PM','2:10 PM'],['2:45 PM','2:55 PM']];
let snapshot=null, busy=false, lastError=false;
let relayConfigured=false, relayBackoffUntil=0;
let activeConfig, savedAt = 0, queued = false;

function currentSource(data) {
 if (!activeConfig) return true;
 return activeConfig.enabled && activeConfig.url
  ? data.source === 'chess-caddy-published' && data.sourceUrl === activeConfig.url
  : data.source !== 'chess-caddy-published';
}
function savedSnapshot() {
 const record = window.GuideOffline.read('swiss');
 if (!record) return null;
 try {
  const data = validate(record.value);
  if (!currentSource(data) || !data.standings.every(p => typeof p?.name === 'string') ||
      !data.rounds.every(r => r.games.every(g => typeof g?.white === 'string'))) return null;
  if (data.source === 'chess-caddy-published' && !Number.isFinite(Date.parse(data.updatedAt))) return null;
  return record;
 } catch { return null; }
}
function newerThan(candidate, other) {
 return candidate && candidate.source === other.source && candidate.sourceUrl === other.sourceUrl &&
  Date.parse(candidate.updatedAt) > Date.parse(other.updatedAt);
}
function savedNotice() {
 if (!lastError) return '';
 if (!snapshot) return 'Tournament updates unavailable. Retrying…';
 const stamp = Date.parse(snapshot.updatedAt) || savedAt;
 return 'Saved copy · ' + window.GuideOffline.time(stamp) + ' · ' +
  (navigator.onLine === false ? 'Offline' : 'Checking for a newer publication');
}
function showLastCopy() {
 const stored = savedSnapshot();
 if (stored && (!snapshot || newerThan(stored.value, snapshot))) {
  snapshot = stored.value; savedAt = stored.savedAt;
 }
 lastError = true;
 render();
}
const status=()=> snapshot?.source==='chess-caddy-published' ? 'Synced '+new Date(snapshot.updatedAt).toLocaleString('en-US',{timeZone:'America/New_York'})+' ET.' : snapshot?.source==='chess-caddy' ? 'Latest Chess Caddy export loaded.' : snapshot?.updatedAt ? 'Published '+new Date(snapshot.updatedAt).toLocaleString('en-US',{timeZone:'America/New_York'})+' ET.' : 'Pairings have not been published yet.';
function updateEventViews() {
 const latest = snapshot?.rounds.at(-1);
 const usesRoomPlan = ['chess-caddy', 'chess-caddy-published'].includes(snapshot?.source);
 const games = latest ? (usesRoomPlan ? assignRooms(latest.games).games : latest.games.map(game => ({
  ...game, physicalBoard: game.board, room: publishedRoom(game)
 }))) : [];
 window.EventDay?.update(snapshot, latest, games, times, savedNotice());
}
function render(){
 updateEventViews();
 const rounds=snapshot?.rounds||[], standings=snapshot?.standings||[];
 $('live-status').dataset.transport=snapshot?.transport||'github';
 $('standing-status').dataset.transport=snapshot?.transport||'github';
 $('live-status').textContent=savedNotice() || (rounds.length?status():'Pairings have not been published yet.');
 $('standing-status').textContent=savedNotice() || (standings.length?status():'Standings have not been published yet.');
 $('round-control').hidden=!rounds.length;
 const select=$('round-select'), old=select.value, latest=String(rounds.at(-1)?.number??'');
 const followLatest=!old||old===select.dataset.latest;
 select.replaceChildren();
 for(const r of rounds){const o=document.createElement('option');o.value=String(r.number);o.textContent=r.label||'Round '+r.number;select.append(o)}
 select.value=followLatest?latest:rounds.some(r=>String(r.number)===old)?old:latest;select.dataset.latest=latest;
 renderPairings();
 renderStandings();
}
// Physical board layout. Chess Caddy board numbers are never changed.
const roomPlan=[
 {room:'Room 1',boards:[1,2,3,4,5,6],proctor:'Angelos Boules',id:'mx51m5h160mw',aliases:['Angelos Boules']},
 {room:'Room 2',boards:[7,8,9,10],proctor:'Othon Pagounes',id:'mx51m5h10ylh',aliases:['Othon Pagounes']},
 {room:'Room 3',boards:[11,12,13,14,15,16],proctor:'Mica Khalil',id:'mx51m5h101ue',aliases:['Mica Khalil','Michael Khalil']}
];
const matchName=s=>String(s||'').trim().replace(/\s+/g,' ').toLowerCase();
const reliefProctor = 'Philip Gaetano';

function publishedRoom(game) {
 return game.room || snapshot?.rooms?.[game.board] ||
  roomPlan.find(room => room.boards.includes(Number(game.board)))?.room;
}

function assignRooms(games) {
 const playing = games.filter(game => game.board != null).sort((a, b) => Number(a.board) - Number(b.board));
 const byes = games.filter(game => game.board == null);
 const seats = new Map(), coverage = new Map();
 const hasName = (game, name) => [game.white, game.black].some(player => matchName(player) === matchName(name));
 const matches = (game, room) => game.whiteId === room.id || game.blackId === room.id ||
  room.aliases.some(name => hasName(game, name));
 const firstSeat = room => ({physicalBoard: room.boards[0], room: room.room});
 let reliefRoom;

 for (const room of roomPlan) {
  const game = playing.find(game => matches(game, room));
  if (game && seats.has(game)) {
   // Two regular proctors share a game in the first one's room.
   reliefRoom = room;
  } else if (game) {
   seats.set(game, firstSeat(room));
   coverage.set(room, room.proctor);
  } else if (byes.some(bye => matches(bye, room))) {
   coverage.set(room, room.proctor + ' (bye)');
  }
 }

 if (reliefRoom) {
  const game = playing.find(game => hasName(game, reliefProctor));
  if (game) {
   // If Philip faces the third proctor, both must move together.
   const opponentRoom = roomPlan.find(room => matches(game, room));
   if (opponentRoom) coverage.delete(opponentRoom);
   seats.set(game, firstSeat(reliefRoom));
  }
  coverage.set(reliefRoom, reliefProctor);
 }

 const occupied = new Set([...seats.values()].map(seat => seat.physicalBoard));
 const available = roomPlan.flatMap(room => room.boards.filter(board => !occupied.has(board))
  .map(physicalBoard => ({physicalBoard, room: room.room})));
 for (const game of playing) {
  if (!seats.has(game)) seats.set(game, available.shift() || {physicalBoard: null, room: 'Ask organizer'});
 }
 const assigned = playing.map(game => ({...game, ...seats.get(game)}))
  .sort((a, b) => (a.physicalBoard ?? Infinity) - (b.physicalBoard ?? Infinity) || Number(a.board) - Number(b.board));
 return {games: [...assigned, ...byes], coverage, overflow: assigned.some(game => game.physicalBoard == null)};
}

function renderRoomCoverage(plan) {
 const list = $('coverage-list');
 list.replaceChildren();
 $('coverage-heading').textContent = plan ? 'Rooms and proctors for this round' : 'Rooms and usual proctors';
 for (const room of roomPlan) {
  const item = document.createElement('li');
  const proctor = plan ? plan.coverage.get(room) || 'Proctor needed · ask an organizer' : room.proctor;
  item.textContent = room.room + ' · Boards ' + room.boards[0] + '–' + room.boards.at(-1) + ' · ' + proctor;
  list.append(item);
 }
 if (plan?.overflow) {
  const item = document.createElement('li');
  item.textContent = 'More games than assigned boards. Contact the organizer.';
  list.append(item);
 }
}
function setLookupMessage(element, message) {
 element.hidden = !message;
 if (element.textContent !== message) element.textContent = message;
}

function renderStandings() {
 const standings = snapshot?.standings || [];
 const remembered = window.EventDay?.rememberedPlayer;
 const query = matchName($('standings-search').value);
 const visible = standings.filter(player => matchName(player.name).includes(query));
 $('standings-tools').hidden = !standings.length;
 $('jump-standing').hidden = !remembered || !standings.some(player => player.name === remembered);
 $('standing-table').hidden = !visible.length;
 const rows = $('standing-rows');
 const restoreFocus = document.activeElement.id === 'my-standing';
 rows.replaceChildren();
 for (const player of visible) {
  const tr = rows.insertRow();
  for (const value of [player.rank, player.name, player.points, player.buchholz, player.sonnebornBerger, player.buchholzCut1]) {
   tr.insertCell().textContent = value ?? '—';
  }
  if (player.name === remembered) {
   tr.id = 'my-standing';
   tr.tabIndex = -1;
   tr.cells[1].append(' ');
   textPart(tr.cells[1], 'standing-you', 'You');
   if (restoreFocus) tr.focus({preventScroll:true});
  }
 }
 setLookupMessage($('standings-message'), standings.length && !visible.length
  ? 'No player matches that name in the standings. Try part of a first or last name.' : '');
}

function textPart(cell, className, text) {
 const part = document.createElement('span');
 part.className = className;
 part.textContent = text;
 cell.append(part);
 return part;
}

function renderGame(tbody, game, usesPhysicalBoards) {
 const tr = tbody.insertRow();
 if (game.board == null && matchName(game.black) === 'bye') {
  tr.className = 'bye-row';
  const cell = tr.insertCell();
  cell.colSpan = 4;
  textPart(cell, 'bye-name', game.white);
  const award = game.result && game.result !== 'Pending' ? ' · ' + game.result : '';
  cell.append('Bye' + award + '. You sit out this round.');
  return;
 }
 tr.className = 'game-row';
 const place = tr.insertCell();
 const board = usesPhysicalBoards ? game.physicalBoard : game.board;
 const room = publishedRoom(game) || 'Room TBA';
 textPart(place, 'pairing-place', board == null ? 'Ask an organizer for your board' : 'Board ' + board);
 const detail = [];
 if (board != null) detail.push(room);
 if (usesPhysicalBoards && game.board != null) detail.push('Game ' + game.board);
 if (detail.length) textPart(place, 'pairing-detail', detail.join(' · '));
 for (const [label, value] of [['White', game.white], ['Black', game.black], ['Result', game.result || 'Pending']]) {
  const cell = tr.insertCell();
  textPart(cell, 'mobile-label', label).setAttribute('aria-hidden', 'true');
  cell.append(value || '—');
 }
}

function renderPairings() {
 const round = snapshot?.rounds.find(r => String(r.number) === $('round-select').value);
 const tbody = $('pairing-rows');
 tbody.replaceChildren();
 const plan = round?.games.length && ['chess-caddy','chess-caddy-published'].includes(snapshot.source) ? assignRooms(round.games) : null;
 renderRoomCoverage(plan);
 if (!round) return;
 const time = times[Number(round.number) - 1];
 $('round-time').textContent = time ? 'Starts ' + time[0] + ' · Forfeit at ' + time[1] + ' ET' : 'See organizer for start time.';
 const query = matchName($('player-search').value);
 for (const game of plan?.games || round.games) {
  if ([game.white, game.black].some(name => matchName(name).includes(query))) renderGame(tbody, game, Boolean(plan));
 }
 $('pairing-table').hidden = !tbody.rows.length;
 const roundLabel = $('round-select').selectedOptions[0].textContent;
 let message = '';
 if (!round.games.length) message = 'No games have been published for ' + roundLabel + ' yet.';
 else if (!tbody.rows.length) message = 'No player matches that name in ' + roundLabel + '. Try a shorter name or check the round.';
 setLookupMessage($('pairing-message'), message);
}
// Published Chess Caddy snapshots are primary; exports remain the manual fallback.
const exportNames=['New England Pan-Orthodox Chess Tournament.json','NE_Pan_Orthodox_Chess_Tournament_Clean.json','tournament.json'];
const rawBase='https://raw.githubusercontent.com/lordofblackwood/orthodox-chess/main/';
const rawRefBase='https://raw.githubusercontent.com/lordofblackwood/orthodox-chess/refs/heads/main/';
function normalizeExport(d){
 if(d?.tournament?.type!=='swiss'||!Array.isArray(d.players)||!Array.isArray(d.rounds)||d.rounds.some(r=>!Array.isArray(r.pairings)))throw Error('Unsupported Chess Caddy export');
 const players=new Map(d.players.map(p=>[p.id,{name:String(p.name||'').replace(/\s+/g,' ').trim(),points:Number(p.lateBonus||0),opponents:[]}]));
 if(players.size!==d.players.length||d.players.some(p=>!p.id||!p.name))throw Error('Invalid player roster');
 const labels={white:'1–0',black:'0–1',draw:'½–½',wf:'1–0 (forfeit)',bf:'0–1 (forfeit)',ff:'0–0 (double forfeit)'};
 const get=id=>{const p=players.get(id);if(!p)throw Error('Unknown player ID');return p};
 const rounds=d.rounds.map(r=>{
  const games=r.pairings.map(g=>{
   const w=get(g.whiteId),b=get(g.blackId),res=g.result;
   if(res&&!Object.hasOwn(labels,res))throw Error('Unknown game result');
   if(res==='white'||res==='wf')w.points++;
   if(res==='black'||res==='bf')b.points++;
   if(res==='draw'){w.points+=.5;b.points+=.5}
   if(['white','black','draw'].includes(res)){
    w.opponents.push({id:g.blackId,score:res==='white'?1:res==='draw'?.5:0});
    b.opponents.push({id:g.whiteId,score:res==='black'?1:res==='draw'?.5:0});
   }
   return {board:g.board,whiteId:g.whiteId,blackId:g.blackId,white:w.name,black:b.name,result:labels[res]||'Pending'};
  });
  const addBye=(id,value)=>{const p=get(id);p.points+=value;games.push({board:null,whiteId:id,white:p.name,black:'Bye',result:value===1?'1 point':'½ point'})};
  if(r.byePlayerId)addBye(r.byePlayerId,r.byeHalf?.5:1);
  for(const id of r.halfByes||[])addBye(id,.5);
  return {number:r.number,games};
 });
 const standings=[...players.values()].map(p=>{
  const scores=p.opponents.map(o=>get(o.id).points);
  const buchholz=scores.reduce((a,b)=>a+b,0);
  return {name:p.name,points:p.points,buchholz,sonnebornBerger:p.opponents.reduce((a,o)=>a+o.score*get(o.id).points,0),buchholzCut1:buchholz-(scores.length?Math.min(...scores):0)};
 }).sort((a,b)=>b.points-a.points||b.buchholz-a.buchholz||b.sonnebornBerger-a.sonnebornBerger||b.buchholzCut1-a.buchholzCut1||a.name.localeCompare(b.name)).map((p,i)=>({...p,rank:i+1}));
 return {schemaVersion:1,source:'chess-caddy',updatedAt:null,rounds,standings:rounds.length?standings:[],rooms:{}};
}
function validate(d){if(d?.tournament)return normalizeExport(d);if(d?.schemaVersion!==1||!Array.isArray(d.rounds)||!Array.isArray(d.standings)||d.rounds.some(r=>!Array.isArray(r.games)))throw Error('Unsupported tournament snapshot');return d}
async function readRepoFile(name){
 const path=encodeURIComponent(name)+'?ts='+Date.now();
 for(const url of [rawBase+path,path]){
  try{
   const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(8000)});
   if(response.ok)return await response.json();
  }catch{/* Try the alternate host. */}
 }
 throw Error('No valid repository data');
}
function publicText(node){
 return String(node?.textContent??'').trim().replace(/\s+/g,' ');
}
function publicName(node){
 const name = node.cloneNode(true);
 for (const badge of name.querySelectorAll('.badge')) badge.remove();
 return publicText(name).replace(/^[🥇🥈🥉🏅\s]+/u,'').trim();
}
function publicNumber(value){
 const cleaned=String(value).trim().replace('½','.5').replace(',','.');
 const number=Number(cleaned);
 if(!cleaned||!Number.isFinite(number))throw Error('Invalid published score');
 return number;
}
function publicResult(value){
 const result=String(value).trim().replace(/[–—−]/g,'-');
 if(!result||/^(vs\.?|v|pending)$/i.test(result))return {label:'Pending',score:null};
 const patterns=[
  [/\b1\s*-\s*0\b/,1,'1–0'],
  [/\b0\s*-\s*1\b/,0,'0–1'],
  [/(?:½|0[.]5|1\/2)\s*-\s*(?:½|0[.]5|1\/2)/,.5,'½–½'],
  [/\b0\s*-\s*0\b/,null,'0–0']
 ];
 for(const [pattern,score,label] of patterns){
  if(!pattern.test(result))continue;
  if(/forfeit|no-show/i.test(result)||label==='0–0')return {label:label+' (forfeit)',score:null};
  return {label,score};
 }
 return {label:result,score:null};
}
function parseRelayPublication(payload,sourceUrl){
 if(payload?.sourceUrl!==sourceUrl||typeof payload.html!=='string'||payload.html.length>2_000_000||!Number.isFinite(Date.parse(payload.fetchedAt)))throw Error('Invalid live publication response');
 const doc=new DOMParser().parseFromString(payload.html,'text/html');
 const meta=doc.querySelector('#t-head, .t-head');
 const title=publicText(meta?.querySelector('h1'));
 if(title!=='New England Pan-Orthodox Chess Tournament'||!publicText(meta).includes('2026-12-05'))throw Error('Unexpected tournament publication');
 const expected=publicText(meta).match(/(\d+)\s+rounds?\b/i);
 if(!expected)throw Error('Missing round count');
 const expectedRounds=Number(expected[1]);
 const table=[...doc.querySelectorAll('table')].find(t=>{
  const headers=[...t.querySelectorAll('th')].map(h=>publicText(h).toLowerCase());
  return headers.includes('player')&&headers.includes('pts')&&headers.some(h=>h.includes('buch'));
 });
 if(!table)throw Error('Missing published standings');
 const standings=[...table.querySelectorAll('tbody tr')].map(tr=>{
  const cells=[...tr.querySelectorAll('td')];
  if(cells.length<4)throw Error('Malformed standings row');
  const name=publicName(cells[1]);
  if(!name)throw Error('Missing player name');
  return {rank:publicNumber(publicText(cells[0])),name,points:publicNumber(publicText(cells[2])),
   buchholz:publicNumber(publicText(cells[3])),sonnebornBerger:null,buchholzCut1:null};
 });
 const points=new Map(standings.map(p=>[p.name,p.points]));
 if(!standings.length||points.size!==standings.length)throw Error('Invalid player roster');
 const opponents=new Map(standings.map(p=>[p.name,[]]));
 const byRound=new Map();
 let understoodResults=true;
 for(const heading of doc.querySelectorAll('h2,h3,summary')){
  const match=publicText(heading).match(/\bRound\s+(\d+)\b/i);
  if(!match)continue;
  let section=heading.parentElement;
  if(!section.querySelector('.board')&&section.parentElement?.classList.contains('card'))section=section.parentElement;
  const number=Number(match[1]), games=[], played=new Set(), boards=new Set();
  for(const board of section.querySelectorAll('.board')){
   const nb=board.querySelector('.bn'),w=board.querySelector('.w'),b=board.querySelector('.b');
   if(!nb||!w||!b)continue;
   const boardNumber=publicNumber(publicText(nb)),white=publicName(w),black=publicName(b);
   if(!Number.isInteger(boardNumber)||boardNumber<1||boards.has(boardNumber)||!points.has(white)||!points.has(black)||white===black||played.has(white)||played.has(black))throw Error('Invalid pairing');
   boards.add(boardNumber);played.add(white);played.add(black);
   const result=publicResult(publicText(board.querySelector('.res')||board.querySelector('.result')||board.querySelector('.vs')));
   games.push({board:boardNumber,white,black,result:result.label,score:result.score});
  }
  for(const bye of section.querySelectorAll('.bye')){
   const value=publicText(bye);
   for(const name of points.keys()){
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if(played.has(name)||!new RegExp('(^|[^\\p{L}\\p{N}])'+escaped+'($|[^\\p{L}\\p{N}])','u').test(value))continue;
    const half=/½|half.point|0[.]5/i.test(value);
    games.push({board:null,white:name,black:'Bye',result:half?'½ point':'1 point',score:null});
    played.add(name);
   }
  }
  if(!games.length)continue;
  if(byRound.has(number)&&JSON.stringify(byRound.get(number).games)!==JSON.stringify(games))throw Error('Conflicting round cards');
  byRound.set(number,{number,games});
 }
 const rounds=[...byRound.values()].sort((a,b)=>a.number-b.number);
 if(expectedRounds&&rounds.at(-1)?.number!==expectedRounds)throw Error('Latest published round is missing');
 for(const round of rounds){
  for(const game of round.games){
   const score=game.score;delete game.score;
   if(game.board===null||game.result==='Pending'||/forfeit/i.test(game.result))continue;
   if(score===null){understoodResults=false;continue;}
   opponents.get(game.white).push({name:game.black,score});
   opponents.get(game.black).push({name:game.white,score:1-score});
  }
 }
 const complete=understoodResults&&rounds.length===expectedRounds&&rounds.every((r,i)=>r.number===i+1);
 if(complete){
  for(const player of standings){
   const ops=opponents.get(player.name);
   const scores=ops.map(op=>points.get(op.name)),sum=scores.reduce((a,b)=>a+b,0);
   if(Math.abs(sum-player.buchholz)>1e-7)continue;
   player.sonnebornBerger=ops.reduce((a,op)=>a+op.score*points.get(op.name),0);
   player.buchholzCut1=sum-(scores.length?Math.min(...scores):0);
  }
 }
 return {schemaVersion:1,source:'chess-caddy-published',sourceUrl,tournamentName:title,updatedAt:payload.fetchedAt,rounds,standings,rooms:{}};
}
async function readCloudflareRelay(config){
 const endpoint=new URL(config.relayUrl);
 if(endpoint.protocol!=='https:'||!endpoint.hostname.endsWith('.workers.dev'))throw Error('Invalid live relay address');
 const response=await fetch(endpoint.href,{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(5000)});
 if(!response.ok)throw Error('Live relay unavailable');
 return {...parseRelayPublication(await response.json(),config.url),transport:'cloudflare'};
}

async function readLiveSnapshot(config){
 const path='chesscaddy-live.json?ts='+Math.floor(Date.now()/5000);
 const candidates=await Promise.allSettled([rawBase+path,rawRefBase+path,path].map(async url=>{
  const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(4000)});
  if(!response.ok)throw Error('Snapshot unavailable');
  const data=validate(await response.json());
  if(data.source!=='chess-caddy-published'||data.sourceUrl!==config.url||!data.updatedAt)throw Error('Wrong tournament snapshot');
  return data;
 }));
 const valid=candidates.filter(result=>result.status==='fulfilled').map(result=>result.value);
 if(!valid.length)throw Error('Waiting for the current Chess Caddy relay');
 return valid.sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt))[0];
}
async function getLatest(){
 let config;
 try{
  const response=await fetch('chesscaddy-source.json?ts='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(2500)});
  if(!response.ok)throw Error('Configuration unavailable');
  config=await response.json();
 }catch{try{config=await readRepoFile('chesscaddy-source.json')}catch{
  if(snapshot?.source==='chess-caddy-published' || savedSnapshot()?.value.source==='chess-caddy-published')throw Error('Live configuration unavailable');
 }}
 if (config) {
  activeConfig = config;
  if (snapshot && !currentSource(snapshot)) {
   snapshot = null; savedAt = 0; lastError = true; render();
  }
 }
 relayConfigured=Boolean(config?.enabled&&config.relayUrl);
 if(config?.enabled && config.url){
  if(relayConfigured&&Date.now()>=relayBackoffUntil){
   try{return await readCloudflareRelay(config)}catch(error){
    console.warn('Live relay unavailable; using GitHub snapshot.',error.message);
    relayBackoffUntil=Date.now()+30000;
   }
  }
  return readLiveSnapshot(config);
 }
 for(const name of exportNames){
  try{return validate(await readRepoFile(name))}catch{/* Try the next supported filename. */}
 }
 throw Error('No valid tournament publication');
}
async function refresh(){
 if(busy)return;busy=true;
 try{
  const next=await getLatest();
  // Once the native export has been loaded, never replace it with the old placeholder.
  const stored = savedSnapshot();
  if ((snapshot || stored?.value)?.source === 'chess-caddy' &&
      !['chess-caddy','chess-caddy-published'].includes(next.source)) throw Error('Native export unavailable');
  if (stored && newerThan(stored.value, next) && (!snapshot || newerThan(stored.value,snapshot))) {
   snapshot = stored.value; savedAt = stored.savedAt;
  }
  if (newerThan(snapshot, next)) {
   lastError = true;
  } else {
   snapshot = next; savedAt = Date.now(); lastError = false;
   window.GuideOffline.save('swiss', snapshot, savedAt);
  }
  render();
 } catch { showLastCopy(); }
 finally {
  busy=false;
  if (queued) {queued=false; refresh();}
 }
}
function reconnect() {
 relayBackoffUntil=0;
 if (busy) queued=true;
 else refresh();
}

$('round-select').addEventListener('change',renderPairings);$('player-search').addEventListener('input',renderPairings);
$('standings-search').addEventListener('input', renderStandings);
document.addEventListener('remembered-player-change', renderStandings);
function jumpToStanding(event) {
 if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
 event.preventDefault();
 if ($('standings').hidden) $('tab-standings').click();
 if (!$('my-standing')) {
  $('standings-search').value = '';
  renderStandings();
 }
 const target = $('my-standing');
 if (target) {
  target.focus({preventScroll:true});
  target.scrollIntoView({block:'center'});
 }
}
$('jump-standing').addEventListener('click', jumpToStanding);
$('personal-standing-link').addEventListener('click', jumpToStanding);
$('show-tiebreaks').addEventListener('change', event => {
 $('standings').dataset.tiebreaks = event.target.checked ? 'on' : 'off';
});
function poll(){
 if(!document.hidden)refresh();
 setTimeout(poll,relayConfigured?8000:5000);
}
renderRoomCoverage(null);
if (navigator.onLine === false) showLastCopy();
poll();
window.addEventListener('online', reconnect);
window.addEventListener('offline', showLastCopy);
window.addEventListener('pageshow', event => { if (event.persisted) reconnect(); });
document.addEventListener('visibilitychange',()=>{if(!document.hidden)reconnect()});
})();
