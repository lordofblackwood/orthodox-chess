(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const wallMode = new URLSearchParams(location.search).get('display') === 'upper-room';
  const key = 'ne-orthodox-chess.2026.player';
  const form = byId('remember-form'), picker = byId('remember-name');
  const wall = byId('wall');
  let saved = '', selecting = false, rosterKey = '', cardKey = '';
  let snap = null, round = null, games = [], times = [], connectionNotice = '';
  let listKey = '', page = 0, paused = false, pageCount = 1, nextTurn = 0;
  try { saved = localStorage.getItem(key) || ''; } catch { /* Storage is optional. */ }
  if (wallMode) {
    document.documentElement.classList.add('wall-mode');
    wall.hidden = false;
    document.title = 'Upper Room pairings | NE Orthodox Chess';
  }
  function node(tag, value, className) {
    const el = document.createElement(tag);
    el.textContent = value;
    if (className) el.className = className;
    return el;
  }
  function place(g) {
    if (g.physicalBoard == null) return 'Ask organizer';
    return 'Board ' + g.physicalBoard + (g.room ? ' · ' + g.room : '');
  }
  function setChoice(name) {
    saved = name;
    selecting = false;
    try { if (name) localStorage.setItem(key,name); else localStorage.removeItem(key); } catch {}
    personal();
    document.dispatchEvent(new Event('remembered-player-change'));
  }
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (picker.value) {
      setChoice(picker.value);
      byId('change-player').focus();
    }
  });
  byId('change-player').onclick = () => {
    picker.value = saved;
    selecting = true; personal(); picker.focus();
  };
  byId('cancel-player').onclick = () => {
    selecting = false;
    picker.value = saved;
    personal();
    byId('change-player').focus();
  };
  byId('forget-player').onclick = () => {
    picker.value = '';
    setChoice('');
    picker.focus();
  };
  function personal() {
    const names = new Set((snap?.standings || []).map(p => p.name));
    for (const g of games) {
      if (g.white) names.add(g.white);
      if (g.board != null && g.black) names.add(g.black);
    }
    const sorted = [...names].sort((a,b) => a.localeCompare(b));
    const roster = JSON.stringify(sorted);
    if (roster !== rosterKey) {
      rosterKey = roster;
      const previous = picker.value || saved;
      picker.replaceChildren(new Option(sorted.length ? 'Choose your name' : 'Waiting for the player list',''));
      sorted.forEach(n => picker.add(new Option(n,n)));
      picker.value = sorted.includes(previous) ? previous : '';
      picker.disabled = byId('remember-button').disabled = !sorted.length;
    }
    form.hidden = !!saved && !selecting;
    byId('change-player').hidden = !saved || selecting;
    byId('cancel-player').hidden = byId('forget-player').hidden = !selecting;
    byId('personal-standing-link').hidden = selecting || !saved || !snap?.standings.some(p => p.name === saved);
    const lines = [];
    const schedule = times[Number(round?.number)-1];
    const nextTime = times[Number(round?.number)];
    if (saved && !selecting) {
      const game = games.find(g => g.white === saved || (g.board != null && g.black === saved));
      const final = window.ChessChampionship.forPlayer(saved);
      if (final) {
        lines.push([saved, 'eyebrow'], [final, 'personal-title']);
        lines.push(['View championship', 'final-link']);
      } else if (!round || !game) {
        lines.push([saved, 'eyebrow'], [round ? 'No pairing published for you in Round ' + round.number + '.' :
          'Waiting for Round 1 pairings.', 'personal-title']);
      } else {
        lines.push(['Round ' + round.number + ' · ' + saved, 'eyebrow']);
        if (game.board == null) {
          lines.push(['You have a bye', 'personal-title'], [game.result || 'Bye', 'personal-detail']);
          lines.push([Number(round.number) < 5 && nextTime ? 'Return for Round ' + (Number(round.number)+1) + ' at ' + nextTime[0] + '.' : 'Check the standings after this round.', 'personal-detail']);
        } else {
          const white = game.white === saved;
          lines.push([place(game), 'personal-title'], ['You play ' + (white ? 'White' : 'Black') + ' against ' + (white ? game.black : game.white) + '.', 'personal-detail']);
          if (game.result && game.result !== 'Pending') lines.push(['Result: ' + game.result + ' · ' + (Number(round.number)<5 ? 'Next pairing pending.' : 'Final Swiss round.'), 'personal-detail']);
          else if (schedule) lines.push(['Starts ' + schedule[0] + ' · Forfeit at ' + schedule[1] + ' ET', 'personal-detail']);
        }
      }
    }
    if (connectionNotice) lines.push([connectionNotice,'personal-detail']);
    const content = JSON.stringify(lines);
    if (content !== cardKey) {
      cardKey = content;
      byId('personal-game').replaceChildren(...lines.map(([text,kind]) => {
        if (kind !== 'final-link') return node('p',text,kind);
        const link=node('a',text); link.href='#standings'; return link;
      }));
    }
  }

  const surname = name => name.trim().split(/\s+/).at(-1);
  function players() {
    const people = [];
    for (const g of games) {
      if (g.board == null) people.push({name:g.white, seat:'Bye', detail:g.result || 'Bye'});
      else {
        for (const [name,color] of [[g.white,'White'],[g.black,'Black']]) {
          people.push({name, seat:g.physicalBoard == null ? 'Ask organizer' : 'Board ' + g.physicalBoard,
            detail:[color, g.room].filter(Boolean).join(' · ')});
        }
      }
    }
    return people.sort((a,b) => surname(a.name).localeCompare(surname(b.name)) || a.name.localeCompare(b.name));
  }
  function drawWall(reset=false) {
    if (!wallMode) return;
    const title = round ? 'Round ' + round.number + ' pairings' : 'Upper Room pairings';
    byId('wall-title').textContent = title;
    const t = times[Number(round?.number)-1];
    byId('wall-time').textContent = t ? 'Starts ' + t[0] + ' · Forfeit at ' + t[1] + ' ET' : '';
    const list = byId('wall-list'), entries = players();
    const status = byId('wall-status');
    status.textContent = connectionNotice || (!round ? 'Waiting for the first published pairings.' : 'Find your last name');
    byId('wall-print').disabled = !entries.length;
    byId('wall-page').hidden = !entries.length;
    const cols = innerWidth >= 800 ? 2 : 1;
    const rows = Math.max(1, Math.floor((innerHeight - list.getBoundingClientRect().top - 100) / 57));
    const size = rows * cols;
    pageCount = Math.max(1, Math.ceil(entries.length / size));
    if (reset) page = 0;
    page = Math.min(pageCount-1,page);
    const listState = JSON.stringify([entries,page,size,cols]);
    if (listKey !== listState) {
      listKey = listState;
      list.style.setProperty('--wall-rows', Math.min(rows,Math.max(1,Math.ceil(Math.min(entries.length,size)/cols))));
      list.replaceChildren(...entries.map((p,i) => {
        const item = document.createElement('div');
        item.className = 'wall-player' + (Math.floor(i/size) === page ? '' : ' other-page');
        const name = node('div',p.name,'wall-name');
        name.append(node('span',p.detail,'wall-detail'));
        item.append(name,node('strong',p.seat,'wall-seat'));
        return item;
      }));
    }
    if (entries.length) {
      const first = surname(entries[page * size].name);
      const last = surname(entries[Math.min((page + 1) * size, entries.length) - 1].name);
      byId('wall-range').textContent = first === last ? first : first + '–' + last;
      byId('wall-count').textContent = pageCount > 1 ? ' · Page ' + (page + 1) + ' of ' + pageCount : '';
    }
    for (const id of ['wall-prev','wall-next','wall-rotate']) byId(id).hidden = pageCount < 2;
    byId('wall-rotate').textContent = paused ? 'Resume rotation' : 'Pause rotation';
    if (reset) nextTurn = Date.now()+14000;
  }
  function cycle(step) {page=(page+step+pageCount)%pageCount; nextTurn=Date.now()+14000; drawWall();}
  if (wallMode) {
    byId('wall-prev').onclick=()=>cycle(-1);
    byId('wall-next').onclick=()=>cycle(1);
    byId('wall-rotate').onclick=()=>{paused=!paused; nextTurn=Date.now()+14000; drawWall();};
    const full = byId('wall-full');
    full.hidden = !wall.requestFullscreen;
    full.onclick=async()=>{try {if(document.fullscreenElement) await document.exitFullscreen(); else await wall.requestFullscreen();}catch{full.textContent='Full screen unavailable';}};
    document.addEventListener('fullscreenchange',()=>{full.textContent=document.fullscreenElement?'Exit full screen':'Full screen'; drawWall();});
    byId('wall-print').onclick=()=>window.print();
    window.addEventListener('resize',()=>drawWall());
    setInterval(()=>{if(!document.hidden && !paused && pageCount>1 && Date.now()>=nextTurn) cycle(1);},1000);
  }
  document.addEventListener('championship-publication',personal);
  window.EventDay = {
    get rememberedPlayer() { return saved; },
    update(snapshot, latest, assigned, schedule, notice) {
      const changedRound = round?.number !== latest?.number;
      snap=snapshot; round=latest; games=assigned; times=schedule; connectionNotice=notice;
      window.ChessChampionship.update(snapshot);
      if (wallMode) drawWall(changedRound);
      else personal();
    }
  };
  personal();
})();
