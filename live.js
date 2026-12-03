(() => {
'use strict';
const $=id=>document.getElementById(id);
const times=[['11:00 AM','11:10 AM'],['11:45 AM','11:55 AM'],['12:30 PM','12:40 PM'],['1:15 PM','1:25 PM'],['2:00 PM','2:10 PM'],['2:45 PM','2:55 PM']];
let snapshot=null, loaded=false, busy=false, lastError=false;
const status=()=> snapshot?.source==='chess-caddy-published' ? 'Synced '+new Date(snapshot.updatedAt).toLocaleString('en-US',{timeZone:'America/New_York'})+' ET.' : snapshot?.source==='chess-caddy' ? 'Latest Chess Caddy export loaded.' : snapshot?.updatedAt ? 'Published '+new Date(snapshot.updatedAt).toLocaleString('en-US',{timeZone:'America/New_York'})+' ET.' : 'Pairings have not been published yet.';
function row(target,values){const tr=document.createElement('tr');for(const value of values){const td=document.createElement('td');td.textContent=value??'—';tr.append(td)}target.append(tr)}
function render(){
 const rounds=snapshot?.rounds||[], standings=snapshot?.standings||[];
 $('live-status').textContent=(rounds.length?status():'Pairings have not been published yet.')+(lastError?' Connection interrupted; showing last available publication.':'');
 $('standing-status').textContent=(standings.length?status():'Standings have not been published yet.')+(lastError?' Connection interrupted; showing last available publication.':'');
 $('round-control').hidden=!rounds.length;
 $('standing-table').hidden=!standings.length;
 const select=$('round-select'), old=select.value, latest=String(rounds.at(-1)?.number??'');
 const followLatest=!old||old===select.dataset.latest;
 select.replaceChildren();
 for(const r of rounds){const o=document.createElement('option');o.value=String(r.number);o.textContent=r.label||'Round '+r.number;select.append(o)}
 select.value=followLatest?latest:rounds.some(r=>String(r.number)===old)?old:latest;select.dataset.latest=latest;
 renderPairings();
 $('standing-rows').replaceChildren();
 for(const p of standings)row($('standing-rows'),[p.rank,p.name,p.points,p.buchholz,p.sonnebornBerger,p.buchholzCut1]);
}
// Physical board layout. Chess Caddy board numbers are never changed.
const roomPlan=[
 {room:'Room 1',boards:[1,2,3,4,5],proctor:'Angelos Boules',id:'mx51m5h160mw',aliases:['Angelos Boules']},
 {room:'Room 2',boards:[6,7,8,9,10],proctor:'Othon Pagounes',id:'mx51m5h10ylh',aliases:['Othon Pagounes']},
 {room:'Room 3',boards:[11,12,13,14,15],proctor:'Mica Khalil',id:'mx51m5h101ue',aliases:['Mica Khalil','Michael Khalil']}
];
const matchName=s=>String(s||'').trim().replace(/\s+/g,' ').toLowerCase();
function assignRooms(games){
 const playing=games.filter(g=>g.board!=null).sort((a,b)=>Number(a.board)-Number(b.board));
 const byes=games.filter(g=>g.board==null);
 const assigns=new Map(), occupied=new Set(), coverage=[];
 const matches=(g,p)=>g.whiteId===p.id||g.blackId===p.id||[g.white,g.black].some(n=>p.aliases.some(a=>matchName(a)===matchName(n)));
 // Assign each proctor's entire game to the first board in their designated room.
 for(const room of roomPlan){
  const game=playing.find(g=>matches(g,room));
  if(game&&!assigns.has(game)){
   const physicalBoard=room.boards[0];assigns.set(game,{physicalBoard,room:room.room});occupied.add(physicalBoard);
   coverage.push({room:room.room,proctor:room.proctor,kind:'playing'});
  }else if(!game&&byes.some(g=>matches(g,room))){
   coverage.push({room:room.room,proctor:room.proctor,kind:'bye'});
  }else{
   coverage.push({room:room.room,proctor:null,kind:'uncovered'});
  }
 }
 // One non-playing backup covers the first unstaffed room; flag any further gap.
 const missing=coverage.filter(c=>c.kind==='uncovered');
 if(missing.length){missing[0].proctor='Backup proctor';missing[0].kind='backup'}
 const available=roomPlan.flatMap(r=>r.boards.filter(b=>!occupied.has(b)).map(physicalBoard=>({physicalBoard,room:r.room})));
 for(const game of playing)if(!assigns.has(game))assigns.set(game,available.shift()||{physicalBoard:null,room:'Ask organizer'});
 const assigned=playing.map(g=>({...g,...assigns.get(g)})).sort((a,b)=>(a.physicalBoard??Infinity)-(b.physicalBoard??Infinity)||Number(a.board)-Number(b.board));
 return {games:[...assigned,...byes],coverage,overflow:assigned.some(g=>g.physicalBoard==null)};
}
function renderPairings(){
 const round=snapshot?.rounds.find(r=>String(r.number)===$('round-select').value);
 const tbody=$('pairing-rows');tbody.replaceChildren();if(!round){$('room-coverage').hidden=true;return}
 const t=times[Number(round.number)-1];$('round-time').textContent=t?'Starts '+t[0]+' · Forfeit at '+t[1]+' ET':'See organizer for start time.';
 const q=matchName($('player-search').value);
 const plan=['chess-caddy','chess-caddy-published'].includes(snapshot.source)?assignRooms(round.games):null;
 const coverage=$('room-coverage');coverage.hidden=!plan;
 if(plan){
  const labels=plan.coverage.map(c=>c.room+': '+(c.proctor||'⚠ No proctor assigned')+(c.kind==='bye'?' (bye)':''));
  coverage.textContent=labels.join(' · ')+(plan.overflow?' · ⚠ Not enough physical boards; contact organizer.':'');
 }
 for(const g of plan?.games||round.games){
  if(q&&!matchName([g.white,g.black].join(' ')).includes(q))continue;
  const room=g.room||snapshot.rooms?.[g.board]||'Room TBA';
  const board=g.board==null?'Bye':plan?(g.physicalBoard==null?'Unassigned':('Board '+g.physicalBoard+' · '+room))+' (Game '+g.board+')':g.board+' · '+room;
  row(tbody,[board,g.white||'—',g.black||'Bye',g.result||'Pending']);
 }
 if(!tbody.children.length)row(tbody,['—','No matching players','—','—']);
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
 try{config=await readRepoFile('chesscaddy-source.json')}catch{
  if(snapshot?.source==='chess-caddy-published')throw Error('Live configuration unavailable');
 }
 if(config?.enabled && config.url){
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
  if(snapshot?.source==='chess-caddy'&&!['chess-caddy','chess-caddy-published'].includes(next.source))throw Error('Native export unavailable');
  if(next.source!==snapshot?.source||next.source==='chess-caddy'||!snapshot?.updatedAt||(next.updatedAt&&Date.parse(next.updatedAt)>=Date.parse(snapshot.updatedAt)))snapshot=next;
  lastError=false;loaded=true;render();
 }catch{lastError=true;if(loaded)render();else{$('live-status').textContent=$('standing-status').textContent='Could not load tournament updates. Retrying automatically.'}}
 finally{busy=false}
}
const coverage=document.createElement('aside');coverage.id='room-coverage';coverage.hidden=true;coverage.setAttribute('role','status');$('round-time').after(coverage);
$('round-select').addEventListener('change',renderPairings);$('player-search').addEventListener('input',renderPairings);
refresh();setInterval(refresh,5000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
})();