import unittest
from unittest.mock import patch
from consensus import aggregate, identity, fetch_all, editorial_date, parse, staying_in_school, SOURCES

class ConsensusTests(unittest.TestCase):
    def sources(self):
        return [dict(id=sid,status='current',players=[dict(name=f'Player {i}',school='School',position='QB',rank=i,url='https://example.com') for i in range(1,151)]) for sid in ('a','b')]
    def test_top100_and_borderline(self):
        rows=aggregate(self.sources(),[])
        self.assertEqual(len(rows),125)
        self.assertEqual([p['rank'] for p in rows],list(range(1,126)))
        self.assertEqual(sum(p['rank']>100 for p in rows),25)
    def test_missing_rank_is_not_zero(self):
        sources=self.sources();sources[1]['players']=sources[1]['players'][1:]
        player=next(p for p in aggregate(sources,[]) if p['name']=='Player 1')
        self.assertEqual(player['score'],63.5)
        self.assertEqual(player['coverage'],1)
        self.assertEqual(player['best'],1)
    def test_players_staying_in_school_are_removed_and_replaced(self):
        rows=aggregate(self.sources(),[],{identity('Player 1','School')})
        self.assertEqual((len(rows),rows[0]['name'],rows[-1]['name']),(125,'Player 2','Player 126'))
        self.assertIn(identity('Dante Moore','Oregon'),staying_in_school())
    def test_existing_ids_survive(self):
        rows=aggregate(self.sources(),[dict(id='saved-id',name='Player 1',school='School')])
        self.assertEqual(rows[0]['id'],'saved-id')
    def test_editorial_dates(self):
        self.assertEqual(editorial_date('tankathon', '<title>2027</title><time datetime="2026-09-08T17:33:00-05:00">5 days</time>')['editorial_date'], '2026-09-08')
        self.assertEqual(editorial_date('drafttek', '<p>Top-450 August 17, 2026 • Pre-Season Rankings</p>')['editorial_date'], '2026-08-17')
        self.assertEqual(editorial_date('sporting', '<time datetime="2026-09-03T05:50:01.000Z"></time>')['editorial_date_kind'], 'Published')
        self.assertIsNone(editorial_date('sg', '<time datetime="not-a-date"></time>')['editorial_date'])
        self.assertIsNone(editorial_date('sg', '<p>Fetched today</p>')['editorial_date'])
    def test_identity(self):
        self.assertEqual(identity('C.J. Carr'),identity('CJ Carr'))
        self.assertEqual(identity('Tae Johnson'),identity('Brauntae Johnson'))
        self.assertNotEqual(identity('Tae Johnson'),identity('Tao Johnson'))
        self.assertEqual(identity('A.J. Holmes Jr.'),identity('AJ Holmes'))
        self.assertNotEqual(identity('Jordan Ross','LSU'),identity('Jordan Ross','Arizona'))
    def test_athlon_and_rios_boards(self):
        url=dict((k,u) for k,_,u in SOURCES)
        table=''.join(f'<tr><td>{i}.</td><td>Player {i}</td><td>Edge</td><td>School</td></tr>' for i in range(1,101))
        rows=parse('athlon',f'<title>2027</title><div class="content-table-wrapper"><table><tr><th>RANK</th></tr>{table}</table></div>',url['athlon'])
        self.assertEqual((len(rows),rows[0]['position']),(100,'EDGE'))
        heads=''.join(f'<h3>{i}. Player {i}, OT/OG, Miami (Fla.)</h3>' for i in range(1,101))
        rows=parse('rios',f'<title>2027</title><div class="content-body">{heads}</div>',url['rios'])
        self.assertEqual((len(rows),rows[99]['school']),(100,'Miami (Fla.)'))
    def test_countdown_and_cbs_boards(self):
        url=dict((k,u) for k,_,u in SOURCES)
        paras=''.join(f'<p><span>{i} | DL | <a href="#">Player {i}</a> | School</span></p>' for i in range(1,101))
        rows=parse('countdown',f'<title>2027</title>{paras}',url['countdown'])
        self.assertEqual((len(rows),rows[0]['name'],rows[0]['school']),(100,'Player 1','School'))
        heads=''.join(f'<h2>{i}. <a>Player {i}</a> , WR, Ohio State</h2>' for i in range(1,51))
        lines='<br>'.join(f'{i}. <a>Player {i}</a> , OT, Miami' for i in range(51,100))+'<br>100. <a>Player 99</a> , OT, Miami'
        rows=parse('cbs',f'<title>2027</title><div class="Article-bodyContent">{heads}<p>{lines}</p></div>',url['cbs'])
        self.assertEqual((len(rows),rows[-1]['rank'],rows[0]['position']),(99,99,'WR'))
        self.assertEqual(editorial_date('cbs','<time datetime="2026-10-14 16:30:00 UTC"></time>')['editorial_date'],'2026-10-14')
    def test_new_source_aliases(self):
        self.assertEqual(identity('Tavion Gadsen'),identity('Tavion Gadson'))
        self.assertEqual(identity('Keon Saab'),identity('Keon Sabb'))
        self.assertEqual(identity('Collin Simmons'),identity('Colin Simmons'))
        self.assertEqual(identity('Mi’Quise Humphrey-Grace'),identity("Mi'Qui. Humphrey-Grace"))
    def test_failure_retains_source_snapshot(self):
        prior=dict(id='sg',name='Scouting Grade',url='https://example.com',depth=1,players=[{'rank':1}],fetched='2026-09-01')
        with patch('consensus.fetch_source',side_effect=OSError('offline')):
            sources=fetch_all([prior])
        self.assertEqual(sources[0]['status'],'stale')
        self.assertEqual(sources[0]['players'],prior['players'])
        self.assertEqual(sources[1]['status'],'unavailable')

if __name__=='__main__':unittest.main()
