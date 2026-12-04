(() => {
  'use strict';
  const fields = ['buchholz', 'sonnebornBerger', 'buchholzCut1'];
  const pending = ['Pending', '1–0', '0–1', '½–½'];
  const editor = 'https://github.com/lordofblackwood/orthodox-chess/edit/main/championship.json';

  // A missing tiebreak cannot be treated as zero or broken alphabetically.
  function compare(a, b) {
    for (const key of fields) {
      if (!Number.isFinite(a[key]) || !Number.isFinite(b[key])) return 0;
      if (a[key] !== b[key]) return b[key] - a[key];
    }
    return 0;
  }
  function finalField(snapshot) {
    const rounds = snapshot?.rounds || [];
    const standings = snapshot?.standings || [];
    if (rounds.length !== 5 || !standings.length) return null;
    const finished = rounds.every((round, i) => Number(round.number) === i + 1 && round.games.length &&
      round.games.every(g => g.board == null ? /point/i.test(g.result || '') :
        /^(?:1[–-]0|0[–-]1|½[–-]½|0[–-]0)(?:\s*\([^)]*forfeit[^)]*\))?$/i.test(g.result || '')));
    if (!finished || standings.some(p => !Number.isFinite(p.points))) return null;
    const top = Math.max(...standings.map(p => p.points));
    return standings.filter(p => p.points === top);
  }
  function fieldOptions(leaders) {
    if (leaders.length <= 3) return { size: leaders.length, eligible: leaders, required: leaders };
    return {
      size: 2,
      eligible: leaders.filter(p => leaders.filter(q => compare(q, p) < 0).length < 2),
      required: leaders.filter(p => leaders.filter(q => q !== p && compare(p, q) >= 0).length < 2)
    };
  }
  function validSelection(names, options) {
    return Array.isArray(names) && names.length === options.size && new Set(names).size === names.length &&
      Array.from(names).every(name => options.eligible.some(p => p.name === name)) &&
      options.required.every(p => names.includes(p.name));
  }
  function fixtures(names, rounds, white) {
    if (names.length < 2) return [];
    if (names.length === 3) return [[0, 1, 2], [1, 2, 0], [2, 0, 1]].map(([a,b,c]) =>
      ({ white: names[a], black: names[b], rest: names[c] }));
    const meeting = rounds.flatMap(r => r.games).filter(g => g.board != null &&
      names.includes(g.white) && names.includes(g.black)).at(-1);
    const first = meeting?.black || (names.includes(white) ? white : null);
    return first ? [{ white: first, black: names.find(n => n !== first) }] : [];
  }
  function makeModel(snapshot, publication = {}) {
    const leaders = finalField(snapshot);
    if (!leaders) return null;
    const options = fieldOptions(leaders);
    const hasPublication = validSelection(publication?.finalists, options);
    const names = hasPublication ? publication.finalists :
      options.eligible.length === options.size ? options.eligible.map(p => p.name).sort((a,b) => a.localeCompare(b)) : [];
    const played = hasPublication && Array.isArray(publication.games) ? publication.games : [];
    const games = fixtures(names, snapshot.rounds, played[0]?.white).map(game => {
      const saved = played.find(g => g?.white === game.white && g.black === game.black);
      return { ...game, result: pending.includes(saved?.result) ? saved.result : 'Pending' };
    });
    let winners = names.length === 1 ? names : [];
    if (games.length && games.every(g => g.result !== 'Pending')) {
      const score = new Map(names.map(n => [n, 0]));
      for (const game of games) {
        const whiteScore = game.result === '1–0' ? 1 : game.result === '0–1' ? 0 : 0.5;
        score.set(game.white, score.get(game.white) + whiteScore);
        score.set(game.black, score.get(game.black) + 1 - whiteScore);
      }
      const best = Math.max(...score.values());
      const tied = leaders.filter(p => score.get(p.name) === best);
      winners = tied.filter(p => !tied.some(q => compare(q, p) < 0)).map(p => p.name);
    }
    const champion = hasPublication && winners.includes(publication.champion) ? publication.champion : '';
    return { leaders, options, names, games, winners, champion };
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { makeModel };
    return;
  }

  const make = (tag, value) => {
    const el = document.createElement(tag);
    if (value != null) el.textContent = value;
    return el;
  };
  function select(labelText, choices, value, onChange) {
    const label = make('label', labelText);
    const input = make('select');
    for (const [key, text] of choices) input.add(new Option(text, key));
    input.value = value || '';
    input.addEventListener('change', () => onChange(input.value));
    label.append(input);
    return label;
  }
  let snapshot, publication = {}, draft = null, signature = '', lastUi = '';
  const director = new URLSearchParams(location.search).get('director') === 'playoff';
  function update(next) {
    snapshot = next;
    draw();
  }
  function draw() {
    const model = makeModel(snapshot, publication);
    const key = JSON.stringify([model, director, draft]);
    if (key === lastUi) return;
    lastUi = key;
    const panel = document.getElementById('final-content');
    panel.replaceChildren();
    if (!model) {
      panel.append(make('p', 'Playoff details will appear after all five Swiss rounds have results.'));
      return;
    }
    const { names, games, leaders, champion, options } = model;
    if (champion) {
      const banner = make('p', champion);
      banner.className = 'champion-name';
      panel.append(make('strong', 'Tournament champion'), banner);
    }
    if (names.length === 1) {
      if (!champion) panel.append(make('p', names[0] + ' finished first in the Swiss. Awaiting organizer confirmation.'));
    } else if (!names.length) {
      panel.append(make('p', 'Tied for first: ' + leaders.map(p => p.name).join(', ') + '.'),
        make('p', 'The organizer will confirm the two qualifiers at the tiebreak cutoff.'));
    } else {
      panel.append(make('h3', names.length === 3 ? 'Three-player blitz playoff · 5+0' : 'Rapid playoff · 15+0'),
        make('p', 'Qualified: ' + names.join(' · ')));
      if (!games.length) panel.append(make('p', 'Colors will appear after the organizer draws them.'));
      games.forEach((g, i) => {
        const line = make('div'); line.className = 'playoff-game';
        line.append(make('strong', 'Game ' + (i + 1) + ' · ' + g.result),
          make('span', 'White: ' + g.white + ' · Black: ' + g.black));
        if (g.rest) line.append(make('span', 'Sits out: ' + g.rest));
        panel.append(line);
      });
      if (names.length === 2) {
        const [a,b] = names.map(n => leaders.find(p => p.name === n));
        const order = compare(a,b);
        panel.append(make('p', order ? (order < 0 ? a.name : b.name) + ' wins the title on a draw. ' +
          (order < 0 ? b.name : a.name) + ' must win outright.' : 'If drawn, the organizer must resolve the original Swiss tiebreaks.'));
      } else panel.append(make('p', 'Most playoff points wins. A remaining tie uses the original Swiss tiebreaks.'));
      if (!champion && model.winners.length) panel.append(make('strong', 'Awaiting organizer confirmation.'));
    }
    if (!director) return;
    const current = JSON.stringify(leaders.map(p => [p.name, p.points, ...fields.map(k => p[k])]));
    if (signature !== current) { draft = null; signature = current; }
    if (!draft) draft = { finalists: [...names], games: games.map(g => ({...g})), champion: champion || null };
    const box = make('div'); box.className = 'director-form';
    box.append(make('h3', 'Organizer playoff controls'));
    const redraw = () => { lastUi = ''; draw(); };
    if (options.eligible.length > options.size) {
      for (let i = 0; i < options.size; i++) {
        box.append(select('Qualifier ' + (i + 1), [['','Choose a player'], ...options.eligible.map(p => [p.name,p.name])],
          draft.finalists[i], n => { draft.finalists[i] = n; draft.games = []; draft.champion = null; redraw(); }));
      }
    }
    if (validSelection(draft.finalists, options)) {
      let dm = makeModel(snapshot, draft);
      const prior = fixtures(draft.finalists, snapshot.rounds, null);
      if (dm.names.length === 2 && !prior.length) {
        box.append(select('White after the color draw', [['','Choose White'], ...dm.names.map(n => [n,n])],
          dm.games[0]?.white, n => {draft.games = fixtures(dm.names, snapshot.rounds, n); draft.champion = null; redraw();}));
      }
      dm.games.forEach((g,i) => box.append(select('Game ' + (i + 1) + ' · White: ' + g.white + ' · Black: ' + g.black,
        pending.map(n => [n,n]), g.result, result => {
          draft.games = dm.games.map((game,j) => ({ white: game.white, black: game.black, result: j === i ? result : game.result }));
          draft.champion = null; redraw();
        })));
      if (dm.winners.length) box.append(select('Confirmed champion', [['','Awaiting confirmation'], ...dm.winners.map(n => [n,n])],
        draft.champion, n => { draft.champion = n || null; redraw(); }));
      const data = { finalists: dm.names, games: dm.games.map(({white,black,result}) => ({white,black,result})), champion: dm.champion || null };
      const copy = make('button', 'Copy publication');
      const out = make('textarea'); out.readOnly = true; out.rows = 4; out.setAttribute('aria-label','Playoff publication'); out.value = JSON.stringify(data,null,2);
      copy.onclick = async () => { try {await navigator.clipboard.writeText(out.value); copy.textContent = 'Copied';}
        catch {out.focus(); out.select(); copy.textContent = 'Select and copy the text below';} };
      const link = make('a','Open publication on GitHub'); link.href=editor; link.target='_blank'; link.rel='noopener';
      box.append(make('p','Copy the publication, replace the file in GitHub, and commit to main to update the public panel.'), copy, link, out);
    } else box.append(make('p','Select two distinct qualifiers, including anyone above the cutoff.'));
    panel.append(box);
  }
  let busy = false, retry = false, lastChecked = 0;
  const playoffStatus = document.getElementById('playoff-data-status');
  function validPublication(value) {
    return Array.isArray(value?.finalists) && value.finalists.every(n => typeof n === 'string') &&
      Array.isArray(value.games) && value.games.every(g => g && typeof g.white === 'string' && typeof g.black === 'string') &&
      (value.champion == null || typeof value.champion === 'string');
  }
  function usePublication(next) {
    if (JSON.stringify(next) === JSON.stringify(publication)) return;
    publication = next; draft = null; draw();
    document.dispatchEvent(new Event('championship-publication'));
  }
  function showSavedPublication() {
    const stored = window.GuideOffline.read('playoff');
    if (stored && stored.savedAt > lastChecked && validPublication(stored.value)) {
      usePublication(stored.value); lastChecked = stored.savedAt;
    }
    playoffStatus.hidden = false;
    playoffStatus.textContent = lastChecked ? 'Saved playoff update · ' + window.GuideOffline.time(lastChecked) :
      'Playoff updates unavailable. Retrying…';
  }
  async function readPublication() {
    if (busy || document.hidden) return;
    busy = true;
    try {
      const response = await fetch('championship.json?ts=' + Date.now(), {cache:'no-store',signal:AbortSignal.timeout(6500)});
      if (!response.ok) throw Error('Playoff update unavailable');
      const next = await response.json();
      if (!validPublication(next)) throw Error('Invalid playoff update');
      usePublication(next);
      lastChecked = Date.now();
      window.GuideOffline.save('playoff', next, lastChecked);
      playoffStatus.hidden = true;
    } catch { showSavedPublication(); }
    finally {
      busy = false;
      if (retry) { retry = false; readPublication(); }
    }
  }
  function forPlayer(name) {
    const m = makeModel(snapshot, publication);
    if (!m) return '';
    if (m.champion) return m.champion === name ? 'You are the tournament champion.' : 'The tournament has ended.';
    if (!m.names.includes(name)) return m.leaders.some(p => p.name === name) ? 'Awaiting playoff qualification.' : 'Your Swiss rounds are complete.';
    if (m.names.length === 1) return 'You finished first in the Swiss. Awaiting confirmation.';
    const next = m.games.find(g => g.result === 'Pending');
    if (!next) return m.games.length ? 'Playoff complete. Awaiting confirmation.' : 'You qualified for the playoff. Colors pending.';
    if (next.rest === name) return 'Playoff game ' + (m.games.indexOf(next)+1) + ': you sit out.';
    return 'Playoff game ' + (m.games.indexOf(next)+1) + ': you play ' + (next.white === name ? 'White against ' + next.black : 'Black against ' + next.white) + '.';
  }
  window.ChessChampionship = {update, forPlayer};
  if (navigator.onLine === false) showSavedPublication();
  window.addEventListener('online', () => { if (busy) retry = true; else readPublication(); });
  window.addEventListener('offline', showSavedPublication);
  window.addEventListener('pageshow', event => { if (event.persisted) readPublication(); });
  readPublication();
  setInterval(readPublication, 20000);
  document.addEventListener('visibilitychange', readPublication);
})();
