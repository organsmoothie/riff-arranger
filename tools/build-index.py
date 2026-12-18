#!/usr/bin/env python3
"""Builds riffs-index.json: length and waveform of every riff in the band's Drive folders.
The app reads it so a first visit doesn't download every recording. Only new or changed files
(by md5) are downloaded. Needs ffmpeg. Folders and API key are read from js/drive.js."""
import time, base64, json, os, re, subprocess, sys, tempfile, urllib.parse, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
html = open(os.path.join(ROOT, 'js', 'drive.js'), encoding='utf-8').read()
KEY = re.search(r"const GD_API_KEY\s*=\s*'([^']+)'", html).group(1)
FOLDERS = re.findall(r"\{\s*id:\s*'([\w-]+)',\s*name:\s*'[^']*'\s*\}", re.search(r"const GD_FOLDERS\s*=\s*\[(.*?)\];", html, re.S).group(1))
REF = 'https://organsmoothie.github.io/riff-arranger/'
AUD = re.compile(r'\.(wav|mp3|flac|ogg|aif|aiff|m4a)$', re.I)
OUT = os.path.join(ROOT, 'riffs-index.json')

def api(path, params=None, raw=False):
    q = dict(params or {}, key=KEY, supportsAllDrives='true')
    req = urllib.request.Request('https://www.googleapis.com/drive/v3/' + path + '?' + urllib.parse.urlencode(q), headers={'Referer': REF})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read() if raw else json.load(r)

def walk(fid, depth=0, out=None):
    out = [] if out is None else out
    tok = None
    while True:
        p = {'q': f"'{fid}' in parents and trashed=false", 'pageSize': 1000, 'includeItemsFromAllDrives': 'true',
             'fields': 'nextPageToken,files(id,name,mimeType,md5Checksum,shortcutDetails)'}
        if tok: p['pageToken'] = tok
        j = api('files', p)
        for f in j.get('files', []):
            sd = f.get('shortcutDetails')
            if f['mimeType'] == 'application/vnd.google-apps.folder' or (sd and sd.get('targetMimeType') == 'application/vnd.google-apps.folder'):
                if depth < 3: walk(sd['targetId'] if sd else f['id'], depth + 1, out)
            elif f['mimeType'].startswith('audio/') or AUD.search(f['name']):
                out.append(f)
        tok = j.get('nextPageToken')
        if not tok: return out

def analyse(data):
    with tempfile.NamedTemporaryFile(delete=False) as t:
        t.write(data); name = t.name
    try:
        sr = 48000
        pcm = subprocess.run(['ffmpeg', '-v', 'error', '-i', name, '-ac', '2', '-ar', str(sr), '-f', 'f32le', '-'],
                             check=True, capture_output=True).stdout
    finally:
        os.unlink(name)
    import array
    d = array.array('f'); d.frombytes(pcm)
    frames = len(d) // 2
    a = [max(abs(d[k]), abs(d[k + 1])) for k in range(0, frames * 2, 8)]  # louder of L/R, every 4th frame
    n, st = 160, max(1, len(a) // 160)
    pk = [max(a[i * st:(i + 1) * st], default=0) for i in range(n)]
    mx = max(pk) or 1e-6
    return {'d': round(frames / sr, 3), 'p': base64.b64encode(bytes(min(255, round(v / mx * 255)) for v in pk)).decode()}

def main():
    old = {}
    if os.path.exists(OUT):
        try:
            j = json.load(open(OUT))
            old = j.get('files', {})
        except Exception: pass
    files, new = {}, 0
    for fid in FOLDERS:
        for f in walk(fid):
            o = old.get(f['id'])
            same = o and o.get('m') == f.get('md5Checksum')
            if same and o.get('s') == 2:  # s=2: waveform from both channels
                files[f['id']] = o; continue
            for t in range(3):
                try:
                    files[f['id']] = {'n': f['name'], 'm': f.get('md5Checksum'), 's': 2, **analyse(api('files/' + f['id'], {'alt': 'media'}, raw=True))}
                    new += 1; break
                except Exception as e:
                    if t == 2:
                        print('skip', f['name'], e, file=sys.stderr)
                        if same: files[f['id']] = o  # keep the old (one-channel) entry; retried next run
                    else: time.sleep(20 * (t + 1))  # Drive answers 403 when downloads come too fast
    if files == old:
        print('index unchanged'); return
    json.dump({'v': 2, 'files': files}, open(OUT, 'w'), separators=(',', ':'), sort_keys=True)
    print(f'{len(files)} riffs, {new} analysed')

main()
