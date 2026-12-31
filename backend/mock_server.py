#!/usr/bin/env python3
"""Local stand-in for backend/Code.gs (same routes). Stdlib only. For testing only.

Usage: python3 backend/mock_server.py --port 8810
App: set APPS_SCRIPT_URL = 'http://127.0.0.1:8810/exec'
TEAM_KEY from env var (default 'dev-key'). Demo user: 9999999999 / password demo1234 -> u_demo / demo01.
Store: backend/.mock_store/logs.json and photos/ (add .mock_store/ to .gitignore).
"""
import argparse, base64, json, os, re, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

HERE = os.path.dirname(os.path.abspath(__file__))
STORE = os.path.join(HERE, '.mock_store')
PHOTOS = os.path.join(STORE, 'photos')
LOGS = os.path.join(STORE, 'logs.json')
COLS = ['event_id', 'ts', 'user_id', 'farm_id', 'screen', 'action', 'zone', 'layer',
        'reading_date', 'value_shown', 'answer', 'note', 'photo_url', 'app_version', 'reporter']
ANSWER_ACTIONS = ('crop_check_answer', 'moisture_answer', 'emergence_answer')
ANSWER_KEY = ('user_id', 'farm_id', 'action', 'zone', 'layer', 'reading_date', 'note')
USERS = [{'phone': '9999999999', 'user_id': 'u_demo', 'farm_id': 'demo01', 'name': 'Demo', 'active': True, 'password': 'demo1234'}]
FAILS = {}   # phone -> wrong passwords (no expiry in the mock)
SETTINGS = {'settings': {}, 'updated': ''}
MAX_PHOTO = 8 * 1024 * 1024
LOCK = threading.Lock()
TEAM_KEY = os.environ.get('TEAM_KEY', 'dev-key')
PORT = 8810
TEAM_ACTIONS = ('team_reply', 'field_check')   # POST must carry top-level "key"


def load():
    try:
        with open(LOGS) as f:
            return json.load(f)
    except Exception:
        return []


def save(rows):
    os.makedirs(STORE, exist_ok=True)
    with open(LOGS, 'w') as f:
        json.dump(rows, f, indent=1)


def clean(v, mx):
    s = '' if v is None else str(v)
    return s[:mx]


class H(BaseHTTPRequestHandler):
    def _send(self, obj, code=200):
        b = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Content-Length', str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_OPTIONS(self):
        self._send({})

    def log_message(self, fmt, *a):
        print('%s %s' % (self.command, self.path.split('key=')[0]))

    def do_GET(self):
        u = urlparse(self.path)
        if u.path.startswith('/photos/'):
            fp = os.path.join(PHOTOS, os.path.basename(u.path))
            if not os.path.isfile(fp):
                return self._send({'ok': False, 'error': 'not found'}, 404)
            data = open(fp, 'rb').read()
            self.send_response(200)
            self.send_header('Content-Type', 'image/jpeg')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if u.path != '/exec':
            return self._send({'ok': False, 'error': 'not found'}, 404)
        p = {k: v[0] for k, v in parse_qs(u.query).items()}
        t = p.get('type')
        if t == 'settings':
            return self._send({'ok': True, **SETTINGS})
        if t == 'rows':
            if p.get('key') != TEAM_KEY:
                return self._send({'ok': False, 'error': 'forbidden'})
            rows = load()
            if p.get('farm_id'):
                rows = [r for r in rows if r.get('farm_id') == p['farm_id']]
            return self._send({'ok': True, 'rows': rows})
        if t == 'updates':
            uid = p.get('user_id')
            if not uid:
                return self._send({'ok': False, 'error': 'user_id missing'})
            rows = [r for r in load() if r.get('user_id') == uid and r.get('action') != 'field_check'
                    and (not p.get('farm_id') or r.get('farm_id') == p['farm_id'])]
            rows.sort(key=lambda r: r.get('ts', ''), reverse=True)
            return self._send({'ok': True, 'rows': rows[:100]})
        return self._send({'ok': False, 'error': 'unknown type'})

    def do_POST(self):
        n = int(self.headers.get('Content-Length') or 0)
        try:
            body = json.loads(self.rfile.read(n).decode('utf-8'))
        except Exception:
            return self._send({'ok': False, 'error': 'bad json'})
        if isinstance(body, dict) and body.get('type') == 'settings':
            if body.get('key') != TEAM_KEY:
                return self._send({'ok': False, 'error': 'forbidden'})
            s = body.get('settings')
            if not isinstance(s, dict) or not all(re.match(r'^[a-z_]{1,20}\.[a-z_]{1,40}$', k) for k in s):
                return self._send({'ok': False, 'error': 'bad settings'})
            from datetime import datetime, timezone
            SETTINGS.update(settings={k: float(v) for k, v in s.items()}, updated=datetime.now(timezone.utc).isoformat())
            return self._send({'ok': True, **SETTINGS})
        if isinstance(body, dict) and body.get('type') == 'login':
            ph = re.sub(r'\D', '', str(body.get('phone', '')))[-10:]
            if FAILS.get(ph, 0) >= 10:
                return self._send({'ok': False, 'error': 'locked'})
            for us in USERS:
                if us['phone'] == ph and us['active'] and us.get('password') and us['password'] == body.get('password'):
                    FAILS.pop(ph, None)
                    return self._send({'ok': True, 'user_id': us['user_id'], 'farm_id': us['farm_id'], 'name': us['name']})
            FAILS[ph] = FAILS.get(ph, 0) + 1
            return self._send({'ok': False, 'error': 'locked' if FAILS[ph] >= 10 else 'wrong'})
        if not isinstance(body, dict) or body.get('type') not in ('log', 'photo'):
            return self._send({'ok': False, 'error': 'unknown type'})
        row = body.get('row')
        if not isinstance(row, dict):
            return self._send({'ok': False, 'error': 'row missing'})
        for f in ('event_id', 'user_id', 'action', 'ts'):
            if not row.get(f):
                return self._send({'ok': False, 'error': f + ' missing'})
        if str(row.get('action')) in TEAM_ACTIONS and (not TEAM_KEY or body.get('key') != TEAM_KEY):
            return self._send({'ok': False, 'error': 'forbidden'})
        eid = str(row['event_id'])
        with LOCK:
            rows = load()
            dup = next((r for r in rows[-500:] if r['event_id'] == eid), None)
            if dup:
                return self._send({'ok': True, 'duplicate': True, 'photo_url': dup.get('photo_url', '')})
            photo_url = ''
            if body['type'] == 'photo':
                b64 = body.get('base64')
                if not isinstance(b64, str) or not b64:
                    return self._send({'ok': False, 'error': 'base64 missing'})
                if len(b64) * 0.75 > MAX_PHOTO:
                    return self._send({'ok': False, 'error': 'photo too large (max 8 MB)'})
                try:
                    data = base64.b64decode(b64, validate=True)
                except Exception:
                    return self._send({'ok': False, 'error': 'bad base64'})
                safe = lambda s: re.sub(r'[^A-Za-z0-9._-]', '_', str(s))
                name = '_'.join(safe(x) for x in (row.get('farm_id') or 'nofarm', row['user_id'],
                                                  re.sub(r'[^0-9TZ]', '', str(row['ts'])),
                                                  str(body.get('filename') or 'photo.jpg')[:60]))
                os.makedirs(PHOTOS, exist_ok=True)
                with open(os.path.join(PHOTOS, name), 'wb') as f:
                    f.write(data)
                photo_url = 'http://127.0.0.1:%d/photos/%s' % (PORT, name)
            out = {c: clean(row.get(c), 2000 if c == 'note' else 300) for c in COLS}
            if photo_url:
                out['photo_url'] = photo_url
            # a changed answer overwrites the earlier row, unless it arrives late (same rule as Code.gs)
            prev = [i for i, r in enumerate(rows) if all(r.get(c, '') == out[c] for c in ANSWER_KEY)] \
                if body['type'] == 'log' and out['action'] in ANSWER_ACTIONS and out['reading_date'] else []
            if not prev:
                rows.append(out)
            else:
                i = max(prev, key=lambda j: (rows[j]['ts'], j))
                if out['ts'] >= rows[i]['ts']:
                    rows[i] = out
            save(rows)
        return self._send({'ok': True, 'photo_url': photo_url})


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--port', type=int, default=8810)
    a = ap.parse_args()
    PORT = a.port
    print('Mock backend on http://127.0.0.1:%d/exec  (TEAM_KEY=%s)' % (PORT, TEAM_KEY))
    ThreadingHTTPServer(('127.0.0.1', PORT), H).serve_forever()
