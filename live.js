(() => {
'use strict';
const $=id=>document.getElementById(id);
const times=[['11:00 AM','11:10 AM'],['11:45 AM','11:55 AM'],['12:30 PM','12:40 PM'],['1:15 PM','1:25 PM'],['2:00 PM','2:10 PM'],['2:45 PM','2:55 PM']];
let snapshot=null, loaded=false, busy=false, lastError=false;
const status=()=> snapshot?.updatedAt ? 'Published '+new Date(snapshot.updatedAt).toLocaleString('en-US',{timeZone:'America/New_York'})+' ET.' : 'Pairings have not been published yet.';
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
function renderPairings(){
 const round=snapshot?.rounds.find(r=>String(r.number)===$('round-select').value);
 const tbody=$('pairing-rows');tbody.replaceChildren();if(!round)return;
 const t=times[Number(round.number)-1];$('round-time').textContent=t?'Starts '+t[0]+' · Forfeit at '+t[1]+' ET':'See organizer for start time.';
 const q=$('player-search').value.trim().toLowerCase();
 for(const g of round.games){if(q&&! [g.white,g.black].join(' ').toLowerCase().includes(q))continue;
 const room=g.room||snapshot.rooms?.[g.board]||'Room TBA';
 row(tbody,[g.board==null?'Bye':g.board+' · '+room,g.white||'—',g.black||'Bye',g.result||'Pending']);}
 if(!tbody.children.length)row(tbody,['—','No matching players','—','—']);
}
function validate(d){if(d.schemaVersion!==1||!Array.isArray(d.rounds)||!Array.isArray(d.standings)||d.rounds.some(r=>!Array.isArray(r.games)))throw Error('Unsupported tournament snapshot');return d}
async function refresh(){
 if(busy)return;busy=true;
 try{
 // Read public main-branch data directly to avoid a Pages rebuild on each round.
 let response;try{response=await fetch('https://raw.githubusercontent.com/lordofblackwood/orthodox-chess/main/tournament.json?ts='+Date.now(),{cache:'no-store'});if(!response.ok)throw Error('Unavailable')}catch{response=await fetch('tournament.json?ts='+Date.now(),{cache:'no-store'})}
 if(!response.ok)throw Error('Unavailable');const next=validate(await response.json());
 if(!snapshot?.updatedAt||!next.updatedAt||Date.parse(next.updatedAt)>=Date.parse(snapshot.updatedAt)){if(snapshot?.updatedAt&&!next.updatedAt){/* keep last published data */}else snapshot=next}
 lastError=false;loaded=true;render();
 }catch{lastError=true;if(loaded)render();else{$('live-status').textContent=$('standing-status').textContent='Could not load tournament updates. Retrying automatically.'}}
 finally{busy=false}
}
$('round-select').addEventListener('change',renderPairings);$('player-search').addEventListener('input',renderPairings);
refresh();setInterval(refresh,15000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
})();