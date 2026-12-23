"""Local prospect board. Run: python3 board/server.py"""
import json
import threading
import time
import urllib.request
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from consensus import fetch_all, aggregate, staying_in_school
from media import enrich
from history import record_history

ROOT = Path(__file__).resolve().parent
SOURCE = 'https://scoutinggrade.com/2027-nfl-draft-big-board'
CACHE = ROOT / 'players.json'
LOCK = threading.Lock()
LIMIT = 125

def attach_scouting(players):
    try:
        reports = json.loads((ROOT / 'scouting.json').read_text())
    except (OSError, ValueError):
        reports = {}
    for player in players:
        player['scouting'] = reports.get(player['id'])
    return players

def refresh():
    with LOCK:
        old = json.loads(CACHE.read_text()) if CACHE.exists() else {}
        if all('editorial_date' in s for s in old.get('sources', [])) and old.get('method') == 'consensus-v2' and time.time() - old.get('fetched_at', 0) < 3600:
            return record_history(old)
        sources = fetch_all(old.get('sources', []))
        players = enrich(aggregate(sources, old.get('players', []), staying_in_school()))
        attach_scouting(players)
        data = dict(year=2027, method='consensus-v2', fetched_at=time.time(),
            updated=datetime.now(timezone.utc).isoformat(), players=players, sources=sources,
            status='current' if all(s['status']=='current' for s in sources) else 'partial')
        record_history(data)
        tmp = CACHE.with_suffix('.tmp')
        tmp.write_text(json.dumps(data, indent=2))
        tmp.replace(CACHE)
        return data

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)
    def do_GET(self):
        if self.path.split('?')[0] == '/api/players':
            try:
                data = refresh()
            except Exception as exc:
                data = json.loads(CACHE.read_text()) if CACHE.exists() else {'players': []}
                data.update(status='stale', error=str(exc))
            body = json.dumps(data).encode()
            self.send_response(200 if data.get('players') else 503)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            self.wfile.write(body)
        else:
            super().do_GET()

if __name__ == '__main__':
    print('Prospect board: http://localhost:8787', flush=True)
    ThreadingHTTPServer(('127.0.0.1', 8787), Handler).serve_forever()
