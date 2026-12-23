python3 -u sonda/minima.py; python3 -c "import urllib.request as u;print(u.urlopen(\"https://francescougenti.github.io/carte-meteo/\").read().count(b\"v=26\"))"
