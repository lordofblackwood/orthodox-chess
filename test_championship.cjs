const { test } = require('node:test');
const assert = require('node:assert/strict');
const { makeModel } = require('./championship.js');

function swiss(standings) {
  return {
    rounds: Array.from({length:5}, (_,i) => ({ number:i+1, games:[{ board:1, white:'A', black:'B', result:'1–0' }] })),
    standings: standings.map(([name,points,buchholz,sonnebornBerger=3,buchholzCut1=2]) =>
      ({name,points,buchholz,sonnebornBerger,buchholzCut1}))
  };
}

test('only five fully reported Swiss rounds open the championship', () => {
  const s=swiss([['A',5,3],['B',2,4]]);
  assert.equal(makeModel({...s,rounds:s.rounds.slice(0,4)}),null);
  s.rounds[4].games[0].result='Pending';
  assert.equal(makeModel(s),null);
  s.rounds[4].games[0].result='unknown';
  assert.equal(makeModel(s),null);
  s.rounds[4].games[0].result='1–0 (forfeit)';
  s.rounds[4].games.push({board:null,white:'C',result:'½ point'});
  assert.equal(makeModel(s).champion,'');
  assert.equal(makeModel(s,{finalists:['A'],champion:'A'}).champion,'A');
});

test('two-way colors reverse and a draw follows original Swiss tiebreaks', () => {
  const s=swiss([['A',4,5],['B',4,6]]);
  const record={finalists:['A','B'],games:[{white:'B',black:'A',result:'½–½'}],champion:'A'};
  assert.equal(makeModel(s,record).games[0].white,'B');
  assert.equal(makeModel(s,record).champion,'');
  assert.equal(makeModel(s,{...record,champion:'B'}).champion,'B');
  record.games[0].result='0–1';
  assert.equal(makeModel(s,record).champion,'A');
});

test('a new opponent requires an actual color draw', () => {
  const s=swiss([['C',4,5],['D',4,6]]);
  assert.equal(makeModel(s).games.length,0);
  const p={finalists:['C','D'],games:[{white:'D',black:'C',result:'Pending'}],champion:'D'};
  assert.equal(makeModel(s,p).games[0].white,'D');
  assert.equal(makeModel(s,p).champion,'');
});

test('three-way games balance colors and rest once; equal playoff scores use Swiss tiebreaks', () => {
  const s=swiss([['C',4,7],['B',4,6],['A',4,5]]);
  const m=makeModel(s);
  for (const side of ['white','black','rest']) assert.deepEqual(m.games.map(g=>g[side]).sort(),['A','B','C']);
  const scores=m.games.map(g=>({...g,result:'1–0'}));
  assert.deepEqual(makeModel(s,{finalists:m.names,games:scores}).winners,['C']);
  assert.equal(makeModel(s,{finalists:m.names,games:scores,champion:'C'}).champion,'C');
  scores[2].result='0–1';
  assert.deepEqual(makeModel(s,{finalists:m.names,games:scores}).winners,['A']);
});

test('four-way cutoff respects BH, SB and Cut 1', () => {
  const s=swiss([['A',3,7],['B',3,6,5,3],['C',3,6,5,2],['D',3,6,4,9]]);
  assert.deepEqual(makeModel(s).names,['A','B']);
  assert.deepEqual(makeModel(s,{finalists:['A','D']}).names,['A','B']);
});

test('missing tiebreak or exact tie at cutoff requires director selection', () => {
  for(const sb of [null,2]) {
    const s=swiss([['A',3,7],['B',3,6,sb],['C',3,6,2],['D',3,5]]);
    assert.deepEqual(makeModel(s).names,[]);
    assert.deepEqual(makeModel(s,{finalists:['C','B']}).names,[]);
    assert.deepEqual(makeModel(s,{finalists:['A','C']}).names,['A','C']);
    assert.deepEqual(makeModel(s,{finalists:[,'C']}).names,[]);
  }
});

test('a publication from an earlier field cannot declare a winner', () => {
  const s=swiss([['X',4,5],['Y',4,6]]);
  assert.equal(makeModel(s,{finalists:['A','B'],games:[{white:'A',black:'B',result:'1–0'}],champion:'A'}).champion,'');
});
