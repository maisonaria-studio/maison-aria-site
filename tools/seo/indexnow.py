#!/usr/bin/env python3
"""Prévenir Bing et les moteurs partenaires d'IndexNow (dont dépendent ChatGPT et Copilot) des pages modifiées.
À lancer APRÈS la mise en ligne, jamais avant : le fichier de clé doit être en ligne.
Usage : python3 tools/seo/indexnow.py [AAAA-MM-JJ]
  -> envoie les pages du sitemap dont la date est >= AAAA-MM-JJ (par défaut : les 7 derniers jours)."""
import datetime, json, re, sys, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HOST = "maisonaria-studio.com"
key = (Path(__file__).parent / "indexnow_key.txt").read_text().strip()
since = sys.argv[1] if len(sys.argv) > 1 else (datetime.date.today() - datetime.timedelta(days=7)).isoformat()
sm = (ROOT / "public" / "sitemap.xml").read_text(encoding="utf-8")
urls = [u for u, d in re.findall(r"<loc>([^<]+)</loc><lastmod>([^<]+)</lastmod>", sm) if d >= since]
urls += [f"https://{HOST}/expertises/formations-ia/"]   # ancienne page : Bing doit voir sa redirection vers /aria-academy/

def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "maison-aria-indexnow"}), timeout=20)

live = get(f"https://{HOST}/{key}.txt").read().decode().strip()
if live != key:
    sys.exit("La clé n'est pas en ligne : mise en ligne à faire d'abord.")
body = json.dumps({"host": HOST, "key": key, "keyLocation": f"https://{HOST}/{key}.txt", "urlList": urls}).encode("utf-8")
req = urllib.request.Request("https://api.indexnow.org/indexnow", data=body, headers={"Content-Type": "application/json; charset=utf-8"})
rep = urllib.request.urlopen(req, timeout=30)
print(f"IndexNow : réponse {rep.status}, {len(urls)} adresses envoyées (pages modifiées depuis le {since})")
