import unittest
from sync_chesscaddy import parse_publication, validate_url, EVENT_NAME
URL='https://chesscaddy.com/t/abc123'
def fixture(rounds, players, count):
    return '<div id="t-head"><h1>'+EVENT_NAME+'</h1><div>Swiss · 2026-12-05 · '+str(len(players))+' entrants · '+str(count)+' rounds</div></div><main>'+rounds+'<h2>Standings</h2><table><thead><tr><th>#</th><th>PLAYER</th><th>PTS</th><th>BUCH.</th><th>W–D–L</th></tr></thead><tbody>'+''.join(f'<tr><td>{i+1}</td><td class="pn">🥇 {p[0]}</td><td>{p[1]}</td><td>{p[2]}</td><td>0–0–0</td></tr>' for i,p in enumerate(players))+'</tbody></table></main>'
def board(n,w,b,result='vs'):
    return f'<div class="board"><span class="bn">{n}</span><span class="w">{w}</span><span class="vs">{result}</span><span class="b">{b}</span></div>'
def round(n,*boards):
    return f'<div class="card now"><h2>Round {n} <span class="badge">Now playing</span></h2>'+''.join(boards)+'</div>'
class Tests(unittest.TestCase):
    def test_pending_and_whitespace(self):
        h=fixture(round(1,board(4,'Sample\tPlayer A','Angelos\tBoules'),board(2,'Othon\tPagounes','Sample\tPlayer B'),board(9,'Mica\tKhalil','Sample\tPlayer C')),[(x,0,0) for x in ['Sample Player A','Angelos Boules','Othon Pagounes','Sample Player B','Mica Khalil','Sample Player C']],1)
        s=parse_publication(h,URL,expected_name=EVENT_NAME)
        self.assertEqual([g['board'] for g in s['rounds'][0]['games']],[4,2,9])
        self.assertEqual(s['rounds'][0]['games'][0]['black'],'Angelos Boules')
        self.assertTrue(all(p['sonnebornBerger']==0 for p in s['standings']))
    def test_scored_and_forfeit(self):
        h=fixture(round(1,board(1,'A','B','1–0'),board(2,'C','D','0–1 (forfeit)'))+round(2,board(1,'A','D','½–½'),board(2,'B','C','vs')),[('A',1.5,1.5),('B',0,1.5),('C',0,0),('D',1.5,1.5)],2)
        s=parse_publication(h,URL)
        a=s['standings'][0]
        self.assertEqual(a['buchholz'],1.5)
        self.assertEqual(a['sonnebornBerger'],.75)
        self.assertEqual(a['buchholzCut1'],1.5)
        self.assertEqual(s['rounds'][0]['games'][1]['result'],'0–1 (forfeit)')
    def test_withdrawn_player_keeps_published_games(self):
        history = round(1,board(1,'Ann Lee','Sam','1–0')) + round(2,board(1,'Sam','Ann Lee'))
        players = [('<strong>Ann Lee</strong> <span class="badge grey">withdrew</span>',1,0),('Sam',0,1)]
        snapshot = parse_publication(fixture(history,players,2),URL,expected_name=EVENT_NAME)
        self.assertEqual(snapshot['standings'][0]['name'],'Ann Lee')
        self.assertEqual([r['number'] for r in snapshot['rounds']],[1,2])
        self.assertEqual(snapshot['rounds'][1]['games'][0]['black'],'Ann Lee')

    def test_incomplete_history(self):
        h=fixture(round(2,board(1,'A','B')),[('A',1,0),('B',0,1)],2)
        s=parse_publication(h,URL)
        self.assertIsNone(s['standings'][0]['sonnebornBerger'])
    def test_unknown_website(self):
        with self.assertRaises(ValueError):validate_url('https://example.com/t/abc')
    def test_zero_round(self):
        s=parse_publication(fixture('', [('A',0,0)],0),URL,expected_name=EVENT_NAME)
        self.assertEqual(len(s['rounds']),0)
    def test_missing_round_fails(self):
        with self.assertRaises(ValueError):parse_publication(fixture('', [('A',0,0)],1),URL)
if __name__=='__main__':unittest.main()
