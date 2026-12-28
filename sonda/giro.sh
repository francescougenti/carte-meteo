python3 -u sonda/radar_ora2.py; for i in 1 2 3; do curl -s -D - -o /dev/null -H "Accept-Encoding: gzip" "https://radar-api.protezionecivile.it/findLastProductByType?type=SRI" | head -20; done
