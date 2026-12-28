python3 -m pip install -q playwright pillow numpy >/dev/null 2>&1; python3 -m playwright install --with-deps chromium >/dev/null 2>&1
python3 -u sonda/dal_vivo2.py | grep -v "^data"
python3 -c "import json,urllib.request as u,time;s=json.loads(u.urlopen('https://francescougenti.github.io/carte-meteo/data/stato.json?t=%d'%time.time()).read());print(s['aggiornato'],[x['ultimo'] for x in s['fonti'] if x['id']=='radar'])"
