python3 -m pip install -q playwright pillow numpy >/dev/null 2>&1; python3 -m playwright install --with-deps chromium >/dev/null 2>&1
python3 -u sonda/dal_vivo2.py
CONF="390,1440,390 scuro" python3 -u sonda/esame.py https://francescougenti.github.io/carte-meteo/
