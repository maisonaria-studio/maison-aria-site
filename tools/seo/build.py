#!/usr/bin/env python3
"""Générateur des pages SEO statiques de maisonaria-studio.com.

Usage :  python3 tools/seo/build.py
Lit le catalogue (CATS, PLANS) directement dans public/index.html, puis les contenus
rédigés dans tools/seo/content_*.py, et (ré)écrit :
  /prestations/<slug>/  /prestations/  /expertises/<slug>/  /formules/<code>/
  /zones/<ville>/  /zones/  /guides/<slug>/  /guides/  /aria-academy/  sitemap.xml
Pour modifier un texte : éditer le fichier content_*.py correspondant, relancer le script.
Pour ajouter une prestation : l'ajouter dans CATS (index.html) + une entrée dans content_prestations_*.py.
"""
import json, re, os, sys, datetime, html, hashlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PUB = ROOT / "public"
sys.path.insert(0, str(Path(__file__).parent))
from content_prestations_1 import P1, P2
from content_prestations_2 import P3, P4
from content_prestations_3 import P5, P6, P7, P8, P9
from content_expertises import EXPERTISES
from content_zones import ZONES
from content_guides import GUIDES
from content_guides_2 import GUIDES2
from content_guides_3 import GUIDES3
for _s, _c, _r in [("prix-shooting-photo-professionnel", "com", ["prix-video-professionnelle-entreprise", "optimiser-fiche-google-business-profile", "prix-logo-identite-visuelle"]),
                   ("tarif-community-manager", "com", ["idees-reels-restaurant-commerce", "prix-video-professionnelle-entreprise", "optimiser-fiche-google-business-profile"]),
                   ("idees-reels-restaurant-commerce", "com", ["prix-video-professionnelle-entreprise", "chatgpt-entreprise-usages-concrets", "tarif-community-manager"]),
                   ("automatiser-son-entreprise-avec-l-ia", "ia", ["zapier-make-n8n-comparatif", "chatgpt-entreprise-usages-concrets", "ai-act-formation-ia-obligatoire"])]:
    if _s in GUIDES: GUIDES[_s].setdefault("cat", _c); GUIDES[_s].setdefault("related", _r)
GUIDES = {**GUIDES3, **GUIDES, **GUIDES2}
GUIDE_CATS = [("ia", "Intelligence artificielle & automatisation"), ("com", "Communication, photo & vidéo")]

SITE = "https://maisonaria-studio.com"
TODAY = datetime.date.today().isoformat()
PRESTA = {**P1, **P2, **P3, **P4, **P5, **P6, **P7, **P8, **P9}
ACADEMY_SLUG = "formation-ia-en-ligne"   # cette prestation a sa propre page : /aria-academy/
e = lambda s: html.escape(str(s), quote=True)
IA_CAT = "formations-ia"   # cette expertise n'a qu'une offre : /aria-academy/ (ancienne page redirigée en 301 dans netlify.toml)
def exp_url(c): return "/aria-academy/" if c["slug"] == IA_CAT else f'/expertises/{c["slug"]}/'
def exp_label(c): return "Formation IA en ligne" if c["slug"] == IA_CAT else c["label"]
MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"]
def fr_date(iso, day=True):
    y, m, d = (int(x) for x in iso[:10].split("-"))
    return (f"{d} " if day else "") + f"{MOIS[m - 1]} {y}"
def nb(t): return re.sub(r" ([?!:;»])", "\u00a0\\1", str(t)).replace("« ", "«\u00a0")   # espaces insécables : pas de « ? » ou de « : » seul en début de ligne
def ld_json(x): return json.dumps(x, ensure_ascii=False).replace("</", "<\\/")

# ---------- Catalogue lu dans la page d'accueil ----------
INDEX = (PUB / "index.html").read_text(encoding="utf-8")
CATS = json.loads(re.search(r"const CATS = (\[.*?\]);\n", INDEX, re.S).group(1))

def js_plans():
    src = re.search(r"const PLANS = \[(.*?)\n\];", INDEX, re.S).group(1)
    plans = []
    for blk in re.findall(r"\{code:.*?res:\"[^\"]*\"\}", src, re.S):
        g = lambda k: re.search(k + r':"((?:[^"\\]|\\.)*)"', blk).group(1)
        vol = re.findall(r'\["(\d+)","([^"]+)"\]', re.search(r"vol:\[(.*?)\]\]?,", blk, re.S).group(0))
        incl = re.findall(r'"([^"]+)"', re.search(r"incl:\[(.*?)\]", blk, re.S).group(1))
        plans.append(dict(code=g("code"), sub=g("sub"), price=g("price"), desc=g("desc"), concret=g("concret"), res=g("res"), vol=vol, incl=incl))
    return plans
PLANS = js_plans()

ITEMS = {}
for c in CATS:
    for it in c["items"]:
        it["cat"] = c
        ITEMS[it["slug"]] = it
missing = [s for s in ITEMS if s not in PRESTA and s != ACADEMY_SLUG]
if missing:
    sys.exit("Contenu SEO manquant pour : " + ", ".join(missing))

def price_num(p):
    m = re.search(r"\d+", p.replace(" ", ""))
    return m.group(0) if m else None

def url_of(slug):
    return "/aria-academy/" if slug == ACADEMY_SLUG else f"/prestations/{slug}/"

AREA = ["Saint-Tropez", "Sainte-Maxime", "Grimaud", "Port Grimaud", "Cogolin", "Gassin", "Ramatuelle",
        "La Croix-Valmer", "Le Plan-de-la-Tour", "Cavalaire-sur-Mer", "Fréjus", "Saint-Raphaël"]
AREA_LD = [{"@type": "Place", "name": "Golfe de Saint-Tropez"}] + [{"@type": "City", "name": a} for a in AREA]
ORG = {"@type": "ProfessionalService", "@id": SITE + "/#entreprise", "name": "Maison Aria Studio", "url": SITE + "/"}

# ---------- Gabarit commun ----------
CSS = (PUB / "prestations/flyer/index.html").read_text(encoding="utf-8")
CSS = re.search(r"<style>([\s\S]*?)</style>", CSS).group(1)
CSS = CSS.split("/*seo-v2*/")[0] if "/*seo-v2*/" in CSS else CSS.split("footer{")[0]   # idempotent : on ne rajoute jamais le bloc deux fois
CSS += """/*seo-v2*/
header nav a.on{text-decoration:underline;text-underline-offset:6px}
.ctas{display:flex;flex-wrap:wrap;gap:10px}.ctas .btn{margin-top:28px}.ctas .btn.alt{margin-left:0}
.prose{max-width:72ch}.prose p,.prose li{font-size:18px}.prose h2{margin-top:36px}.prose a{color:var(--orange)}
.prose ol,.prose ul{padding-left:1.2em;display:grid;gap:8px}
ul.list{padding-left:1.2em;margin:0;display:grid;gap:8px}
.faq details{border-bottom:1px solid var(--line);padding:16px 0}.faq summary{cursor:pointer;font:700 19px var(--display);list-style:none;display:flex;justify-content:space-between;gap:16px}
.faq summary::-webkit-details-marker{display:none}.faq summary::after{content:"+";color:var(--orange);font-size:24px;line-height:1}.faq details[open] summary::after{content:"−"}
.faq details p{margin:10px 0 0;color:var(--cream-dim);max-width:70ch}
.chips{display:flex;flex-wrap:wrap;gap:8px}.chips a{border:1px solid var(--line);border-radius:99px;padding:6px 14px;font-size:15px;text-decoration:none}.chips a:hover{border-color:var(--orange)}
.band{background:var(--cream);color:var(--blue);border-radius:12px;padding:clamp(24px,4vw,40px);margin:48px 0;display:flex;flex-wrap:wrap;gap:16px 32px;align-items:center;justify-content:space-between}
.band h2{font-size:clamp(24px,3vw,34px);margin:0}.band p{margin:6px 0 0}.band .btn{margin:0;background:var(--blue);color:var(--cream)}
.mod{border:1px solid var(--line);border-radius:10px;padding:18px 20px}.mod h3{font-size:20px;margin-bottom:8px}.mod ol{margin:0;padding-left:1.2em;color:var(--cream-dim);font-size:16px}
.mods{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr));gap:14px}
.meta{font-size:14px;color:var(--cream-dim);margin-top:14px}
.tablewrap{overflow-x:auto;margin:18px 0}.tablewrap table{width:100%;min-width:620px;border-collapse:collapse;font-size:16px}
table.facts{width:100%;border-collapse:collapse;margin-top:22px;font-size:17px}
.tablewrap th,.tablewrap td,table.facts th,table.facts td{text-align:left;vertical-align:top;padding:11px 14px 11px 0;border-bottom:1px solid var(--line)}
.tablewrap thead th{font:700 13px var(--text);letter-spacing:.06em;text-transform:uppercase;color:var(--orange)}
table.facts th{width:9.5em;font-weight:700;color:var(--orange)}
.build{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:22px}
.build img{width:100%;height:auto;border-radius:8px;display:block}.build h3{font-size:20px;margin:14px 0 6px}.build p{margin:0;color:var(--cream-dim);font-size:16px}
.lesson video{width:100%;max-width:860px;height:auto;border-radius:10px;display:block;background:#000;margin-top:22px}
.lesson details{margin-top:14px;max-width:72ch}.lesson summary{cursor:pointer;font-weight:600}.lesson details p{color:var(--cream-dim);font-size:16px}
.who{display:grid;grid-template-columns:132px 1fr;gap:20px;align-items:start}.who img{width:132px;height:auto;border-radius:10px;display:block}.who p{margin-top:0}
@media(max-width:520px){.who{grid-template-columns:1fr}}
.stars{margin:14px 0 0;font-weight:600}.stars a{color:var(--orange)}
footer{border-top:1px solid var(--line);padding-block:44px 32px;font-size:15px;color:var(--cream-dim);margin-top:24px}
footer .cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:28px}
footer h2{font:700 15px var(--text);letter-spacing:.06em;text-transform:uppercase;color:var(--cream);margin:0 0 12px}
footer ul{list-style:none;margin:0;padding:0;display:grid;gap:6px}footer a{text-decoration:none}footer a:hover{text-decoration:underline;color:var(--cream)}
footer .legal{margin-top:32px;padding-top:20px;border-top:1px solid var(--line);display:flex;flex-wrap:wrap;gap:8px 24px;justify-content:space-between;font-size:14px}
"""

def head(title, desc, path, ld=(), robots=None, og_type="website", image=None):
    url = SITE + path
    if len(title) > 66:   # au-delà, Google tronque : on garde le mot-clé, on retire la marque
        title = re.sub(r" \| Maison Aria( Studio| Visuals)?$", "", title)
    lds = "".join(f'<script type="application/ld+json">{ld_json(x)}</script>' for x in ld)
    og_img = f'<meta property="og:image" content="{SITE}{image}">' if image else f'<meta property="og:image" content="{SITE}/og-image.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'
    rob = f'<meta name="robots" content="{robots}">' if robots else '<meta name="robots" content="index, follow, max-image-preview:large">'
    return f"""<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)}</title><meta name="description" content="{e(desc)}"><link rel="canonical" href="{url}">{rob}
<meta property="og:type" content="{og_type}"><meta property="og:site_name" content="Maison Aria Studio"><meta property="og:locale" content="fr_FR">
<meta property="og:title" content="{e(title)}"><meta property="og:description" content="{e(desc)}"><meta property="og:url" content="{url}">{og_img}
<meta name="twitter:card" content="summary_large_image"><link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" type="image/png" sizes="48x48" href="/favicon-48.png"><link rel="icon" type="image/png" sizes="96x96" href="/favicon-96.png"><link rel="icon" type="image/png" sizes="192x192" href="/favicon-192.png"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="manifest" href="/site.webmanifest"><meta name="theme-color" content="#0A22AE"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Wix+Madefor+Display:wght@700;800&family=Wix+Madefor+Text:wght@400;600;700&display=swap"><style>{CSS}</style>{lds}</head>
"""

def header(on=""):
    links = [("/prestations/", "Prestations"), ("/aria-academy/", "Aria Academy"), ("/guides/", "Guides")]
    nav = "".join(f'<a href="{h}"{" class=on" if on == h else ""}>{t}</a>' for h, t in links)
    return f"""<body><header><div class="wrap"><a href="/" aria-label="Maison Aria Studio, accueil"><img src="/logo.png" alt="Maison Aria Studio" width="120" height="68"></a>
<nav aria-label="Navigation principale">{nav}<a class="cta" href="/#contact">Devis</a></nav></div></header>
"""

def footer():
    exp = "".join(f'<li><a href="{exp_url(c)}">{e(exp_label(c))}</a></li>' for c in CATS)
    zon = "".join(f'<li><a href="/zones/{s}/">{e(z["ville"])}</a></li>' for s, z in ZONES.items())
    FOOT_GUIDES = ["chatgpt-entreprise-usages-concrets", "automatiser-son-entreprise-avec-l-ia", "ai-act-formation-ia-obligatoire",
                   "prix-video-professionnelle-entreprise", "optimiser-fiche-google-business-profile", "prix-shooting-photo-professionnel"]
    gui = "".join(f'<li><a href="/guides/{s}/">{e(GUIDES[s]["h1"])}</a></li>' for s in FOOT_GUIDES if s in GUIDES) + '<li><a href="/guides/">Tous les guides</a></li>'
    return f"""<footer><div class="wrap"><div class="cols">
<div><h2>Expertises</h2><ul>{exp}</ul></div>
<div><h2>Zones d'intervention</h2><ul>{zon}<li><a href="/zones/">Toutes les zones</a></li></ul></div>
<div><h2>Ressources</h2><ul><li><a href="/aria-academy/">Aria Academy, formation IA en ligne</a></li><li><a href="/guides/formation-ia-auto-entrepreneur/">Quelle formation IA choisir ?</a></li><li><a href="/#formules">Formules mensuelles</a></li>{gui}<li><a href="/formation/">Espace élève</a></li></ul></div>
<div><h2>Maison Aria</h2><ul><li>Studio créatif · Le Plan-de-la-Tour (83120)</li><li><a href="tel:+33609482058">06 09 48 20 58</a></li><li><a href="mailto:maisonaria.contact@gmail.com">maisonaria.contact@gmail.com</a></li><li><a href="https://www.instagram.com/maisonaria_studio/" rel="noopener">Instagram Studio</a></li><li><a href="https://www.instagram.com/maisonaria_visuals/" rel="noopener">Instagram Visuals</a></li></ul></div>
</div><div class="legal"><span>© {datetime.date.today().year} Maison Aria · Studio créatif dans le Golfe de Saint-Tropez</span><span><a href="/#mentions-legales">Mentions légales</a> · <a href="/#confidentialite">Confidentialité</a> · <a href="/#cgv">CGV</a></span></div></div></footer></body></html>
"""

def crumbs(items):
    vis = " › ".join(f'<a href="{u}">{e(n)}</a>' if u else e(n) for n, u in items)
    ld = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": i + 1, "name": n, **({"item": SITE + u} if u else {})} for i, (n, u) in enumerate(items)]}
    return f'<p class="crumbs">{vis}</p>', ld

def faq_block(faq, title="Questions fréquentes"):
    if not faq: return "", None
    items = "".join(f"<details><summary>{e(nb(q))}</summary><p>{e(a)}</p></details>" for q, a in faq)
    ld = {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in faq]}
    return f'<section class="faq"><h2>{e(title)}</h2>{items}</section>', ld

STEPS = '<ol class="steps"><li><b>On échange</b> sur votre activité et votre projet, sur place ou en visio.</li><li><b>Vous recevez un devis</b> gratuit, clair et adapté.</li><li><b>Maison Aria réalise</b> la prestation.</li><li><b>Vous recevez vos fichiers</b>, prêts à être utilisés.</li></ol>'

def zones_chips():
    return '<div class="chips">' + "".join(f'<a href="/zones/{s}/">{e(z["ville"])}</a>' for s, z in ZONES.items()) + '</div>'

def band(title="Un projet ? Parlons-en.", text="Devis gratuit et sur mesure, réponse rapide.", href="/#contact", cta="Demander un devis ↗"):
    return f'<div class="band"><div><h2>{e(title)}</h2><p>{e(text)}</p></div><a class="btn" href="{href}">{e(cta)}</a></div>'

def card(it):
    return f'<a class="card" href="{url_of(it["slug"])}"><b>{e(it["sub"])}</b><span>{e(short(it["desc"]))}</span><em>dès {e(it["price"])}</em></a>'

def short(t, n=110):
    return t if len(t) <= n else t[:n].rsplit(" ", 1)[0] + "…"

def write(path, content):
    p = PUB / path.strip("/") / "index.html"
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(content, encoding="utf-8")
    PAGES.append(path)

PAGES = []

# ---------- Prestations ----------
def title_for(kw, price):
    t = f"{kw} · dès {price}"
    if len(t) > 62: t = kw
    return t + (" | Maison Aria" if len(t) <= 56 else "")

for slug, it in ITEMS.items():
    if slug == ACADEMY_SLUG: continue
    c, d = it["cat"], PRESTA[slug]
    path = f"/prestations/{slug}/"
    cr, cr_ld = crumbs([("Accueil", "/"), ("Prestations", "/prestations/"), (c["label"], f"/expertises/{c['slug']}/"), (it["sub"], None)])
    fq, fq_ld = faq_block(d["faq"], f"Questions fréquentes · {it['sub']}")
    num = price_num(it["price"])
    svc = {"@context": "https://schema.org", "@type": "Service", "name": d["kw"], "alternateName": it["sub"], "description": it["desc"],
           "serviceType": c["label"], "provider": ORG, "areaServed": AREA_LD, "url": SITE + path}
    if num: svc["offers"] = {"@type": "Offer", "priceCurrency": "EUR", "price": num, "priceSpecification": {"@type": "PriceSpecification", "minPrice": num, "priceCurrency": "EUR"}, "url": SITE + path}
    others = [x for x in c["items"] if x["slug"] != slug]
    body = f"""<main class="wrap">{cr}<article><p class="eyebrow">{e(c["label"])} · {e(it["code"])}</p><h1>{e(d["kw"])}</h1>
<p class="lead">{e(it["desc"])}</p><div class="price"><small>À partir de</small><b>{e(it["price"])}</b></div><div class="ctas"><a class="btn" href="/?prestation={it["n"]}#contact">Demander un devis gratuit ↗</a></div></article>
<section><h2>{e(it["sub"])} : en quelques mots</h2><div class="prose"><p>{e(d["txt"])}</p></div></section>
<section class="grid2"><div><h2>Ce que comprend la prestation</h2><ul class="tags">{"".join(f"<li>{e(x[:1].upper() + x[1:])}</li>" for x in it["prog"])}</ul></div>
<div class="box"><h3>Le résultat</h3><p>{e(it["res"][:1].upper() + it["res"][1:])}</p></div></section>
<section class="grid2"><div><h2>Pour qui ?</h2><ul class="list">{"".join(f"<li>{e(x)}</li>" for x in d["qui"])}</ul></div><div><h2>Comment ça se passe ?</h2>{STEPS}</div></section>
{fq}
<section><h2>Où intervient Maison Aria ?</h2><p>Dans tout le Golfe de Saint-Tropez et ses alentours, de Saint-Tropez à Fréjus et Saint-Raphaël. Les prestations réalisables à distance (graphisme, stratégie, montage) sont proposées partout en France.</p>{zones_chips()}</section>
{f'<section><h2>Autres prestations · {e(c["label"])}</h2><div class="cards">{"".join(card(x) for x in others)}</div><p class="meta"><a href="/expertises/{c["slug"]}/">Voir toute l’expertise {e(c["label"])} →</a></p></section>' if others else ''}
{band()}</main>
"""
    ld = [svc, cr_ld] + ([fq_ld] if fq_ld else [])
    write(path, head(title_for(d["kw"], it["price"]), d["meta"], path, ld) + header("/prestations/") + body + footer())

# ---------- Expertises ----------
DEVIS_CTA = '<a class="btn" href="/#contact">Demander un devis gratuit ↗</a>'
ACADEMY_CTA = '<a class="btn" href="/aria-academy/">Voir la formation ↗</a>'
# Avis des élèves (affichés par /js/avis-google.js, décrits à Google dans #ld-produit)
AVIS_CSS = '.avis .cards{list-style:none;padding:0;margin:26px 0 0}.avis blockquote{margin:0;font:500 18px/1.5 var(--display);white-space:pre-line}.avis .note{font:800 20px var(--display);margin-bottom:8px}.avis .qui{font-weight:700;margin-top:14px}.avis .infos{font-size:14px;color:#2B3A9A;margin-top:4px}'
AVIS_SECTION = '<section id="avis" class="avis" hidden><h2>Ce que les élèves en disent</h2><p class="lead" id="avis-t"></p><ul id="avis-l" class="cards"></ul><p class="meta">Les premiers avis ont été demandés en décembre 2026 aux élèves qui avaient suivi la formation avant son lancement. Avis écrits par des élèves reconnus par leur code ou leur lien personnel, relus avant publication, du plus récent au plus ancien. <a href="/avis/#regles">Comment ça marche</a></p></section>'
# (les données Product et les avis sont générés dans la section Aria Academy)
ACADEMY_STEPS = '<ol class="steps"><li><b>Vous achetez en ligne</b>, en une fois, par carte, Apple Pay ou Google Pay.</li><li><b>Vous recevez vos identifiants</b> par e-mail dès le paiement validé.</li><li><b>Vous avancez à votre rythme</b>, depuis un ordinateur ou un téléphone.</li><li><b>Vous obtenez votre attestation</b> après l’évaluation finale.</li></ol>'
GUIDE_LINKS = {
    "strategie-reseaux-sociaux": ["tarif-community-manager", "idees-reels-restaurant-commerce", "optimiser-fiche-google-business-profile"],
    "video-montage": ["prix-video-professionnelle-entreprise", "idees-reels-restaurant-commerce"],
    "captation-videaste": ["prix-video-professionnelle-entreprise"],
    "photographie-creation-de-contenu": ["prix-shooting-photo-professionnel", "optimiser-fiche-google-business-profile"],
    "identite-visuelle-graphisme": ["prix-logo-identite-visuelle"],
    "formations-ia": ["automatiser-son-entreprise-avec-l-ia", "chatgpt-entreprise-usages-concrets", "comment-ecrire-un-bon-prompt", "zapier-make-n8n-comparatif", "ia-rgpd-entreprise", "ai-act-formation-ia-obligatoire"],
}
for c in CATS:
    if c["slug"] == IA_CAT: continue
    d = EXPERTISES[c["slug"]]
    path = f"/expertises/{c['slug']}/"
    cr, cr_ld = crumbs([("Accueil", "/"), ("Prestations", "/prestations/"), (c["label"], None)])
    fq, fq_ld = faq_block(d["faq"])
    items = c["items"]
    lst = {"@context": "https://schema.org", "@type": "ItemList", "name": c["label"], "itemListElement": [
        {"@type": "ListItem", "position": i + 1, "url": SITE + url_of(x["slug"]), "name": x["sub"]} for i, x in enumerate(items)]}
    svc = {"@context": "https://schema.org", "@type": "Service", "name": d["h1"], "serviceType": c["label"], "provider": ORG, "areaServed": AREA_LD, "url": SITE + path}
    guides = "".join(f'<a class="card" href="/guides/{g}/"><b>{e(GUIDES[g]["h1"])}</b><span>{e(short(GUIDES[g]["lead"]))}</span><em>Lire le guide</em></a>' for g in GUIDE_LINKS.get(c["slug"], []))
    extra = '<p class="meta"><a href="/aria-academy/">Découvrir le programme complet d’Aria Academy →</a></p>' if c["slug"] == "formations-ia" else ""
    body = f"""<main class="wrap">{cr}<p class="eyebrow">Maison Aria {"Visuals" if c["u"] == "visuals" else "Studio"}</p><h1>{e(d["h1"])}</h1>
<div class="prose">{"".join(f'<p class="lead">{e(p)}</p>' if i == 0 else f"<p>{e(p)}</p>" for i, p in enumerate(d["intro"]))}</div>
<div class="ctas">{ACADEMY_CTA if c["slug"] == "formations-ia" else DEVIS_CTA}</div>
<section><h2>{"La formation en ligne" if c["slug"] == "formations-ia" else f"{len(items)} prestation" + ("s" if len(items) > 1 else "") + " " + e(c["label"].lower())}</h2><div class="cards">{"".join(card(x) for x in items)}</div>{extra}</section>
<section class="grid2"><div><h2>Pourquoi Maison Aria ?</h2><ul class="list">{"".join(f"<li>{e(x)}</li>" for x in d["points"])}</ul></div><div><h2>Comment ça se passe ?</h2>{ACADEMY_STEPS if c["slug"] == "formations-ia" else STEPS}</div></section>
{fq}
{f'<section><h2>Pour aller plus loin</h2><div class="cards">{guides}</div></section>' if guides else ''}
<section><h2>Zones d’intervention</h2><p>Saint-Tropez, Sainte-Maxime, Grimaud, Port Grimaud, Cogolin, Gassin, Ramatuelle, La Croix-Valmer, Cavalaire-sur-Mer, Le Plan-de-la-Tour, Fréjus, Saint-Raphaël et alentours.</p>{zones_chips()}</section>
{band()}</main>
"""
    write(path, head(d["title"], d["meta"], path, [svc, lst, cr_ld] + ([fq_ld] if fq_ld else [])) + header("/prestations/") + body + footer())

# ---------- Index des prestations ----------
path = "/prestations/"
cr, cr_ld = crumbs([("Accueil", "/"), ("Prestations", None)])
secs = "".join(f'<section><h2><a href="{exp_url(c)}">{e(c["label"])}</a></h2><div class="cards">{"".join(card(x) for x in c["items"])}</div></section>' for c in CATS)
n = sum(len(c["items"]) for c in CATS)
body = f"""<main class="wrap">{cr}<p class="eyebrow">Catalogue</p><h1>Toutes les prestations Maison Aria</h1>
<p class="lead">{n} prestations de communication, photo, vidéo et graphisme, avec la formation en ligne Aria Academy, pour les entreprises du Golfe de Saint-Tropez et d’ailleurs. Tarifs « à partir de », devis gratuit et sur mesure.</p>
<section><h2>Formules mensuelles de création de contenu</h2><div class="cards">{"".join(f'<a class="card" href="/formules/{p["code"].lower()}/"><b>{e(p["code"].title())} · {e(p["sub"])}</b><span>{e(", ".join(f"{a} {b}" for a, b in p["vol"]))} par mois</span><em>dès {p["price"]} € / mois</em></a>' for p in PLANS)}</div></section>
{secs}{band()}</main>
"""
write(path, head("Prestations : réseaux sociaux, photo, vidéo, logo | Maison Aria", f"Les {n} prestations de Maison Aria dans le Golfe de Saint-Tropez : réseaux sociaux, shooting photo, vidéo, drone, logo, identité visuelle et formation IA en ligne.", path, [cr_ld]) + header("/prestations/") + body + footer())

# ---------- Formules ----------
FORMULE_FAQ = [("Les formules sont-elles sans engagement ?", "Les formules se renouvellent chaque mois ; les conditions (préavis notamment) sont détaillées dans les CGV."),
               ("Peut-on adapter le contenu de la formule ?", "Oui. Les formules sont une base, ajustable selon votre rythme de publication, vos objectifs et votre budget."),
               ("Qui publie les contenus ?", "Les contenus sont livrés prêts à publier ; les modalités de publication sont définies avec vous.")]
for p in PLANS:
    code = p["code"]; nm = code.title()
    path = f"/formules/{code.lower()}/"
    cr, cr_ld = crumbs([("Accueil", "/"), ("Prestations", "/prestations/"), (f"Formule {nm}", None)])
    fq, fq_ld = faq_block(FORMULE_FAQ)
    vol = ", ".join(f"{a} {b}" for a, b in p["vol"])
    others = "".join(f'<a class="card" href="/formules/{q["code"].lower()}/"><b>{e(q["code"].title())} · {e(q["sub"])}</b><span>{e(", ".join(f"{a} {b}" for a, b in q["vol"]))} par mois</span><em>dès {q["price"]} € / mois</em></a>' for q in PLANS if q is not p)
    svc = {"@context": "https://schema.org", "@type": "Service", "name": f"Formule {nm} · création de contenu réseaux sociaux", "description": p["desc"], "provider": ORG, "areaServed": AREA_LD,
           "offers": {"@type": "Offer", "price": p["price"], "priceCurrency": "EUR", "priceSpecification": {"@type": "UnitPriceSpecification", "price": p["price"], "priceCurrency": "EUR", "unitText": "MONTH"}, "url": SITE + path}}
    body = f"""<main class="wrap">{cr}<article><p class="eyebrow">Formule mensuelle de création de contenu</p><h1>Formule {e(nm)} : {e(vol)} par mois</h1><p class="lead">{e(p["desc"])}</p>
<div class="price"><small>À partir de</small><b>{p["price"]} €</b><small>/ mois</small></div><div class="ctas"><a class="btn" href="/?formule={code}#contact">Choisir la formule {e(nm)} ↗</a></div></article>
<section class="grid2"><div><h2>Inclus chaque mois</h2><ul class="tags">{"".join(f"<li>{e(x[:1].upper() + x[1:])}</li>" for x in p["incl"])}</ul><p>{e(p["concret"])}</p></div><div class="box"><h3>Le résultat</h3><p>{e(p["res"])}</p></div></section>
<section class="grid2"><div><h2>Pour qui ?</h2><p>Commerces, restaurants, établissements touristiques, prestataires et marques du Golfe de Saint-Tropez qui veulent une communication régulière sans y consacrer leurs soirées. Les formules peuvent être ajustées selon vos besoins et votre budget.</p></div><div><h2>Comment ça se passe ?</h2>{STEPS}</div></section>
{fq}<section><h2>Les autres formules</h2><div class="cards">{others}</div><p class="meta"><a href="/expertises/strategie-reseaux-sociaux/">Community manager dans le Golfe de Saint-Tropez →</a></p></section>{band()}</main>
"""
    write(path, head(f"Formule {nm} · {vol} par mois · {p['price']} € | Maison Aria", f"Formule {nm} de création de contenu pour les réseaux sociaux : {vol} chaque mois, dès {p['price']} €/mois. Maison Aria, Golfe de Saint-Tropez.", path, [svc, cr_ld, fq_ld]) + header("/prestations/") + body + footer())

# ---------- Zones ----------
for s, z in ZONES.items():
    path = f"/zones/{s}/"
    cr, cr_ld = crumbs([("Accueil", "/"), ("Zones d’intervention", "/zones/"), (z["ville"], None)])
    fq, fq_ld = faq_block(z["faq"])
    svc = {"@context": "https://schema.org", "@type": "Service", "name": f"Communication, photo et vidéo à {z['ville']}", "provider": ORG,
           "areaServed": [{"@type": "City", "name": v.strip()} for v in re.split(r" et |, ", z["ville"])], "url": SITE + path}
    exp = "".join(f'<a href="{exp_url(c)}">{e(exp_label(c))}</a>' for c in CATS)
    body = f"""<main class="wrap">{cr}<p class="eyebrow">Zone d’intervention</p><h1>Communication, photo et vidéo à {e(z["ville"])}</h1>
<div class="prose">{"".join(f'<p class="lead">{e(p)}</p>' if i == 0 else f"<p>{e(p)}</p>" for i, p in enumerate(z["intro"]))}</div>
<div class="ctas"><a class="btn" href="/#contact">Demander un devis gratuit ↗</a></div>
<section class="grid2"><div><h2>Les entreprises accompagnées</h2><ul class="list">{"".join(f"<li>{e(x)}</li>" for x in z["secteurs"])}</ul></div><div><h2>Comment ça se passe ?</h2>{STEPS}</div></section>
<section><h2>Prestations les plus demandées à {e(z["ville"])}</h2><div class="cards">{"".join(card(ITEMS[x]) for x in z["services"])}</div></section>
<section><h2>Toutes les expertises</h2><div class="chips">{exp}</div></section>
{fq}<section><h2>Autres communes</h2><div class="chips">{"".join(f'<a href="/zones/{t}/">{e(y["ville"])}</a>' for t, y in ZONES.items() if t != s)}</div></section>{band()}</main>
"""
    write(path, head(z["title"], z["meta"], path, [svc, cr_ld, fq_ld]) + header() + body + footer())

path = "/zones/"
cr, cr_ld = crumbs([("Accueil", "/"), ("Zones d’intervention", None)])
body = f"""<main class="wrap">{cr}<p class="eyebrow">Golfe de Saint-Tropez et alentours</p><h1>Zones d’intervention de Maison Aria</h1>
<p class="lead">Basée au Plan-de-la-Tour, Maison Aria se déplace dans tout le Golfe de Saint-Tropez, ainsi qu’à Fréjus et Saint-Raphaël, pour les shootings, tournages et rendez-vous. Graphisme, stratégie et montage se font aussi à distance, partout en France.</p>
<section><div class="cards">{"".join(f'<a class="card" href="/zones/{s}/"><b>{e(z["ville"])}</b><span>{e(short(z["intro"][0]))}</span><em>Voir la page</em></a>' for s, z in ZONES.items())}</div></section>{band()}</main>
"""
write(path, head("Zones d'intervention : Golfe de Saint-Tropez, Fréjus, Saint-Raphaël | Maison Aria", "Maison Aria intervient à Saint-Tropez, Sainte-Maxime, Grimaud, Cogolin, Ramatuelle, Gassin, Cavalaire, La Croix-Valmer, Le Plan-de-la-Tour, Fréjus et Saint-Raphaël.", path, [cr_ld]) + header() + body + footer())

# ---------- Guides ----------
PERSON = {"@type": "Person", "@id": SITE + "/#leissa-vedel", "name": "Leïssa Vedel", "jobTitle": "Fondatrice de Maison Aria", "url": SITE + "/", "worksFor": {"@id": SITE + "/#entreprise"}}
ACADEMY_PRICE = ITEMS[ACADEMY_SLUG]["price"]
for s, g in GUIDES.items():
    path = f"/guides/{s}/"
    cr, cr_ld = crumbs([("Accueil", "/"), ("Guides", "/guides/"), (g["h1"], None)])
    fq, fq_ld = faq_block(g["faq"])
    art = {"@context": "https://schema.org", "@type": "Article", "headline": g["h1"], "description": g["meta"], "author": PERSON,
           "publisher": {"@type": "Organization", "name": "Maison Aria Studio", "logo": {"@type": "ImageObject", "url": SITE + "/logo-square.png"}},
           "datePublished": g.get("date", "2026-10-10"), "dateModified": g.get("date", "2026-10-10"), "image": SITE + "/og-image.png", "mainEntityOfPage": SITE + path, "inLanguage": "fr-FR"}
    rel_cards = "".join(f'<a class="card" href="/guides/{r}/"><b>{e(GUIDES[r]["h1"])}</b><span>{e(short(GUIDES[r]["lead"]))}</span><em>Lire le guide</em></a>' for r in g.get("related", []) if r in GUIDES)
    rel = f'<section><h2>À lire aussi</h2><div class="cards">{rel_cards}</div></section>' if rel_cards else ""
    bnd = band("Apprenez à utiliser l’IA dans votre entreprise", f"Aria Academy, la formation IA en ligne pour indépendants et TPE : {ACADEMY_PRICE}, accès à vie.", "/aria-academy/", "Découvrir la formation ↗") if g.get("cat") == "ia" else band()
    body = f"""<main class="wrap">{cr}<article class="prose"><p class="eyebrow">Guide</p><h1>{e(nb(g["h1"]))}</h1><p class="lead">{e(g["lead"])}</p>
<p class="meta">Par Leïssa Vedel, fondatrice de Maison Aria · mis à jour le {datetime.date.fromisoformat(g.get("date", "2026-10-10")).strftime("%d/%m/%Y")}</p>
{g["body"].replace("<table>", '<div class="tablewrap"><table>').replace("</table>", "</table></div>")}</article>{fq}{rel}{bnd}</main>
"""
    write(path, head(g["title"] + " | Maison Aria", g["meta"], path, [art, cr_ld, fq_ld], og_type="article") + header("/guides/") + body + footer())

path = "/guides/"
cr, cr_ld = crumbs([("Accueil", "/"), ("Guides", None)])
body = f"""<main class="wrap">{cr}<p class="eyebrow">Ressources</p><h1>Guides pratiques : communication, contenu et IA</h1>
<p class="lead">Des conseils concrets pour les dirigeants de petites entreprises : réseaux sociaux, photo, vidéo, budget et automatisation grâce à l’intelligence artificielle.</p>
{"".join(f'<section><h2>{e(lab)}</h2><div class="cards">' + "".join(f'<a class="card" href="/guides/{s}/"><b>{e(g["h1"])}</b><span>{e(short(g["lead"], 140))}</span><em>Lire le guide</em></a>' for s, g in GUIDES.items() if g.get("cat") == key) + '</div></section>' for key, lab in GUIDE_CATS)}{band()}</main>
"""
write(path, head("Guides : réseaux sociaux, photo, vidéo et IA pour TPE | Maison Aria", "Guides pratiques pour TPE et indépendants : choisir sa formation IA, ChatGPT en entreprise, prompts, Zapier, Make ou n8n, prix d'une vidéo ou d'un logo.", path, [cr_ld]) + header("/guides/") + body + footer())

# ---------- Aria Academy ----------
from content_academy import ACADEMY
MODS = json.loads((Path(__file__).parent / "academy_outline.json").read_text(encoding="utf-8"))
A = ACADEMY; it = ITEMS[ACADEMY_SLUG]
path = "/aria-academy/"
nb_l = sum(len(m["lessons"]) for m in MODS)
F = lambda t: t.format(price=it["price"], nb_m=len(MODS), nb_l=nb_l, fiches=A["fiches"])
IMG = "/formation-ia/"   # captures, photo et leçon vidéo partagées avec la page de vente des publicités

def load_avis():
    """Avis publiés (ceux de /api/avis) : écrits dans la page dès la construction, pour être lisibles sans JavaScript
    (moteurs de recherche et assistants IA). Le script /js/avis-google.js les rafraîchit ensuite dans le navigateur."""
    cache = Path(__file__).parent / "avis_cache.json"
    d = {}
    try:
        import urllib.request
        req = urllib.request.Request(SITE + "/api/avis", headers={"User-Agent": "maison-aria-build"})
        d = json.loads(urllib.request.urlopen(req, timeout=15).read().decode("utf-8"))
        if isinstance(d.get("avis"), list): cache.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    except Exception as ex:
        print("Avis : API injoignable (" + str(ex)[:60] + "), copie locale utilisée")
        d = json.loads(cache.read_text(encoding="utf-8")) if cache.exists() else {}
    return d if d.get("n") else None
AV = load_avis()
moy = str(AV["moyenne"]).replace(".", ",") if AV else ""
noted = bool(AV and AV["notes"] > 1)
def avis_qui(a): return a["prenom"] + (", " + a["metier"] if a.get("metier") else "")
def avis_li(a):
    infos = ("Proche de Leïssa. " if a.get("proche") else "") + f'Accès {"offert" if a.get("offert") else "acheté"} en {fr_date(a["achat"], day=False)}, avis publié le {fr_date(a["publie"])}' + (f', modifié le {fr_date(a["maj"])}' if a.get("maj") else "") + "."
    return f'<li class="box"><p class="note">{a["note"]} sur 5</p><blockquote>{e(a["texte"])}</blockquote><p class="qui">{e(avis_qui(a))}</p><p class="infos">{e(infos)}</p></li>'
avis_titre = (f"{moy} sur 5, d’après {AV['notes']} avis." if noted else "Les premiers retours.") if AV else ""
AVIS_NOTE = re.search(r'<p class="meta">.*?</p>', AVIS_SECTION).group(0)
avis_section = f'<section id="avis" class="avis"{"" if AV else " hidden"}><h2>Ce que les élèves en disent</h2><p class="lead" id="avis-t">{e(avis_titre)}</p><ul id="avis-l" class="cards">{"".join(avis_li(a) for a in AV["avis"]) if AV else ""}</ul>{AVIS_NOTE}</section>'
produit = {"@context": "https://schema.org", "@type": "Product", "@id": SITE + path + "#formation", "name": "Aria Academy, formation IA en ligne pour indépendants et TPE",
           "description": f"Formation en ligne sans coder : {len(MODS)} modules, {nb_l} leçons, quiz, attestation et communauté Discord. Accès à vie.",
           "image": SITE + IMG + "partage.png", "brand": {"@type": "Brand", "name": "Maison Aria"},
           "offers": {"@type": "Offer", "price": f"{float(price_num(it['price'])):.2f}", "priceCurrency": "EUR", "availability": "https://schema.org/InStock", "url": SITE + path}}
if AV and AV["notes"] >= 2:   # mêmes règles que /js/avis-google.js : les proches ne sont ni comptés ni transmis
    produit["aggregateRating"] = {"@type": "AggregateRating", "ratingValue": AV["moyenne"], "reviewCount": AV["notes"], "bestRating": 5, "worstRating": 1}
    produit["review"] = [{"@type": "Review", "author": {"@type": "Person", "name": a["prenom"]}, "datePublished": a["publie"], "reviewBody": a["texte"],
                          "reviewRating": {"@type": "Rating", "ratingValue": a["note"], "bestRating": 5, "worstRating": 1}} for a in AV["avis"] if not a.get("proche")]
avis_head = f'<script type="application/ld+json" id="ld-produit">{ld_json(produit)}</script><script src="/js/avis-google.js" defer></script><link rel="alternate" type="text/markdown" href="/aria-academy.md" title="Fiche Aria Academy en Markdown">'

# Leçon en accès libre : la vidéo de la page de vente, avec sa transcription (tirée des sous-titres)
L = A["lecon"]
vtt = (PUB / "formation-ia" / "lecon-devis.vtt").read_text(encoding="utf-8")
transcript = " ".join(l.strip() for l in vtt.splitlines() if l.strip() and not l.strip().isdigit() and "-->" not in l and l.strip() != "WEBVTT")
video_ld = {"@context": "https://schema.org", "@type": "VideoObject", "name": L["name"], "description": L["intro"], "thumbnailUrl": SITE + IMG + "lecon-devis.webp",
            "contentUrl": SITE + IMG + "lecon-devis-v3.mp4", "uploadDate": L["date"] + "T12:00:00+01:00", "duration": L["duration"], "inLanguage": "fr-FR", "transcript": transcript}
lecon = f"""<section id="lecon" class="lesson"><h2>{e(L["h2"])}</h2><div class="prose"><p>{e(L["intro"])}</p></div>
<video controls playsinline preload="none" poster="{IMG}lecon-devis.webp" width="1280" height="720"><source src="{IMG}lecon-devis-v3.mp4" type="video/mp4"><track kind="captions" srclang="fr" label="Français" src="{IMG}lecon-devis.vtt"></video>
<p class="meta">{e(L["note"])}</p><details><summary>Lire la transcription de la leçon</summary><p>{e(transcript)}</p></details></section>"""

cr, cr_ld = crumbs([("Accueil", "/"), ("Aria Academy, formation IA en ligne", None)])
fq, fq_ld = faq_block([(q, F(a)) for q, a in A["faq"]], "Questions fréquentes sur Aria Academy")
facts = [(k, F(v)) for k, v in A["facts"]]
if noted: facts.append(("Avis des élèves", f"{moy} sur 5, d’après {AV['notes']} avis (dernier avis publié le {fr_date(max(a['publie'] for a in AV['avis']))})"))
facts_tab = '<table class="facts"><tbody>' + "".join(f'<tr><th scope="row">{e(k)}</th><td>{e(v)}</td></tr>' for k, v in facts) + "</tbody></table>"
stars = f'<p class="stars">★ {moy} sur 5 · <a href="#avis">{AV["notes"]} avis d’élèves</a></p>' if noted else ""
build_ul = '<ul class="build">' + "".join(f'<li><img src="{IMG}{f}" width="{w}" height="{h}" loading="lazy" alt="{e(alt)}"><h3>{e(t)}</h3><p>{e(p)}</p></li>' for f, w, h, alt, t, p in A["build"]) + "</ul>"
more = ["formation-ia-auto-entrepreneur", "prix-formation-ia"] + GUIDE_LINKS[IA_CAT]
more_cards = "".join(f'<a class="card" href="/guides/{g}/"><b>{e(GUIDES[g]["h1"])}</b><span>{e(short(GUIDES[g]["lead"]))}</span><em>Lire le guide</em></a>' for g in more if g in GUIDES)
course = {"@context": "https://schema.org", "@type": "Course", "@id": SITE + path + "#cours", "name": A["h1"], "alternateName": "Aria Academy", "description": F(A["brief"]),
          "url": SITE + path, "image": SITE + IMG + "partage.png", "inLanguage": "fr",
          "provider": {"@type": "Organization", "@id": SITE + "/#entreprise", "name": "Maison Aria Studio", "url": SITE + "/"},
          "teaches": A["teaches"], "educationalLevel": "Débutant", "timeRequired": "PT15H", "educationalCredentialAwarded": "Attestation de réussite",
          "audience": {"@type": "Audience", "audienceType": "Indépendants, auto-entrepreneurs, artisans, commerçants et dirigeants de TPE"},
          "syllabusSections": [{"@type": "Syllabus", "name": m["title"], "description": " · ".join(l["title"] for l in m["lessons"])} for m in MODS],
          "hasCourseInstance": {"@type": "CourseInstance", "courseMode": "Online", "courseWorkload": "PT15H", "instructor": PERSON},
          "offers": {"@type": "Offer", "category": "Paid", "price": price_num(it["price"]), "priceCurrency": "EUR", "url": SITE + path, "availability": "https://schema.org/InStock"}}
mods = "".join(f'<div class="mod"><h3>Module {i + 1} · {e(m["title"])}</h3><ol>{"".join(f"<li>{e(l["title"])}</li>" for l in m["lessons"])}</ol></div>' for i, m in enumerate(MODS))
body = f"""<main class="wrap">{cr}<article><p class="eyebrow">{e(A["eyebrow"])}</p><h1>{e(nb(A["h1"]))}</h1>
<p class="lead">{e(A["lead"])}</p><div class="price"><small>Accès à vie</small><b>{e(it["price"])}</b></div>
<div class="ctas"><a class="btn" href="/formation-ia/#acheter">Acheter la formation ↗</a><a class="btn alt" href="#lecon">Voir une leçon offerte</a></div>
{stars}<p class="meta">{len(MODS)} modules · {nb_l} leçons écrites et vidéo · {A["fiches"]} fiches pratiques à télécharger · communauté Discord · accès à vie, mises à jour comprises · <a href="/formation/">Espace élève</a></p></article>
<section><h2>Aria Academy en bref</h2><div class="prose"><p>{e(F(A["brief"]))}</p></div>{facts_tab}<p class="meta">Page mise à jour le <!--maj-->.</p></section>
<section class="grid2"><div><h2>À qui s’adresse la formation ?</h2><ul class="list">{"".join(f"<li>{e(x)}</li>" for x in A["qui"])}</ul></div>
<div><h2>Ce que vous saurez faire</h2><ul class="list">{"".join(f"<li>{e(x)}</li>" for x in A["resultats"])}</ul></div></section>
<section><h2>Trois automatisations que vous construisez pendant la formation</h2>{build_ul}<p class="meta">Captures tirées des ateliers de la formation, réalisées avec un compte de démonstration.</p></section>
{lecon}
<section><h2>Le programme en {len(MODS)} modules et {nb_l} leçons</h2><div class="mods">{mods}</div></section>
<section class="grid2"><div><h2>Comment se déroule la formation ?</h2><ul class="list">{"".join(f"<li>{e(x)}</li>" for x in A["format"])}</ul></div>
<div><h2>Qui anime la formation ?</h2><div class="who"><img src="{IMG}leissa.webp" width="480" height="600" loading="lazy" alt="Leïssa, fondatrice de Maison Aria, à son bureau"><div class="prose"><p>{e(A["formatrice"])}</p></div></div></div></section>
{avis_section}
<section><h2>Pourquoi apprendre à automatiser ?</h2><div class="prose">{"".join(f"<p>{e(p)}</p>" for p in A["pourquoi"])}</div></section>
{fq}
<section><h2>Pour aller plus loin</h2><div class="cards">{more_cards}</div></section>
{band("Prêt à automatiser votre entreprise ?", "Achetez Aria Academy en ligne : vous recevez vos identifiants par e-mail dès le paiement validé.", "/formation-ia/#acheter", "Acheter la formation ↗")}</main>
"""
page = head(F(A["title"]), F(A["meta"]), path, [course, video_ld, cr_ld, fq_ld], image=IMG + "partage.png").replace("/*seo-v2*/\n", "/*seo-v2*/\n" + AVIS_CSS + "\n", 1).replace("</head>", avis_head + "</head>", 1)
write(path, page + header("/aria-academy/") + body + footer())

# ---------- Fiches lisibles par les assistants IA : /aria-academy.md et /llms.txt ----------
md = [f"# {A['h1']}", "", F(A["brief"]), "", f"Page officielle : {SITE}{path}", f"Achat en ligne : {SITE}/formation-ia/#acheter", "", "## L’essentiel"] + [f"- **{k}** : {v}" for k, v in facts]
md += ["", "## À qui s’adresse la formation"] + [f"- {x}" for x in A["qui"]] + ["", "## Ce que vous saurez faire"] + [f"- {x}" for x in A["resultats"]] + ["", f"## Programme : {len(MODS)} modules, {nb_l} leçons"]
for i, m in enumerate(MODS):
    md += ["", f"### Module {i + 1} · {m['title']}"] + [f"{j + 1}. {l['title']}" for j, l in enumerate(m["lessons"])]
md += ["", "## Déroulement"] + [f"- {x}" for x in A["format"]] + ["", "## Formatrice", A["formatrice"]]
if AV:
    md += ["", f"## Avis des élèves ({avis_titre.rstrip('.')})"] + [f"- « {' '.join(a['texte'].split())} » ({avis_qui(a)}, avis publié le {fr_date(a['publie'])})" for a in AV["avis"]]
md += ["", "## Questions fréquentes"]
for q, a in A["faq"]: md += ["", f"### {q}", F(a)]
(PUB / "aria-academy.md").write_text("\n".join(md) + "\n", encoding="utf-8")

llm = ["# Maison Aria Studio", "", f"> Maison Aria est un studio créatif du Golfe de Saint-Tropez (communication, réseaux sociaux, photo, vidéo, identité visuelle), fondé par Leïssa Vedel. Il édite Aria Academy, une formation IA en ligne pour indépendants et TPE : {len(MODS)} modules, {nb_l} leçons, environ 15 heures, {it['price']} en une fois, accès à vie.",
       "", "Les prix, le programme et les avis à jour sont ceux des pages ci-dessous.", "", "## Formation en ligne",
       f"- [Aria Academy, formation IA en ligne pour indépendants et TPE]({SITE}/aria-academy/): programme complet, prix, questions fréquentes, avis d’élèves et leçon en accès libre",
       f"- [Fiche Aria Academy en Markdown]({SITE}/aria-academy.md): la même fiche, en texte brut", ""]
for key, lab in GUIDE_CATS:
    llm += [f"## Guides · {lab}"] + [f"- [{g['h1']}]({SITE}/guides/{s}/): {g['meta']}" for s, g in GUIDES.items() if g.get("cat") == key] + [""]
llm += ["## Prestations du studio", f"- [Toutes les prestations et leurs tarifs]({SITE}/prestations/): communication, réseaux sociaux, photo, vidéo et graphisme, tarifs « à partir de »"]
llm += [f"- [{c['label']}]({SITE}{exp_url(c)})" for c in CATS if c["slug"] != IA_CAT] + [f"- [Zones d’intervention]({SITE}/zones/): Golfe de Saint-Tropez, Fréjus et Saint-Raphaël", "",
        "## Contact", "- E-mail : maisonaria.contact@gmail.com", "- Téléphone : 06 09 48 20 58", "- Instagram : https://www.instagram.com/maisonaria_studio/", ""]
(PUB / "llms.txt").write_text("\n".join(llm), encoding="utf-8")

# ---------- Sitemap : la date de chaque page ne change que si son contenu a changé ----------
for old in (PUB / "prestations" / ACADEMY_SLUG, PUB / "expertises" / IA_CAT):
    if old.exists():
        for f in old.iterdir(): f.unlink()
        old.rmdir()
LM_FILE = Path(__file__).parent / "lastmod.json"
LM = json.loads(LM_FILE.read_text(encoding="utf-8")) if LM_FILE.exists() else {}
def page_hash(t):
    m = re.search(r"<main[\s\S]*?</main>", t); ti = re.search(r"<title>(.*?)</title>", t); de = re.search(r'<meta name="description" content="([^"]*)"', t)
    core = (m.group(0) if m else t) + (ti.group(1) if ti else "") + (de.group(1) if de else "")
    return hashlib.sha1(core.replace("\u00a0", " ").encode("utf-8")).hexdigest()[:16]   # une retouche typographique ne change pas la date
prio = lambda p: "1.0" if p == "/" else "0.9" if p in ("/aria-academy/", "/prestations/") or p.startswith("/expertises/") else "0.8" if p.startswith(("/zones/", "/formules/", "/guides/")) else "0.7"
urls = ["/"] + sorted(set(PAGES), key=lambda p: (p.count("/"), p))
changed = []
for u in urls:
    f = PUB / u.strip("/") / "index.html"
    t = f.read_text(encoding="utf-8"); h = page_hash(t)
    if LM.get(u, {}).get("h") != h: LM[u] = {"h": h, "d": TODAY}; changed.append(u)
    if "<!--maj-->" in t: f.write_text(t.replace("<!--maj-->", fr_date(LM[u]["d"])), encoding="utf-8")
LM = {u: LM[u] for u in urls}
LM_FILE.write_text(json.dumps(LM, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")
sm = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + "".join(
    f"<url><loc>{SITE}{u}</loc><lastmod>{LM[u]['d']}</lastmod><priority>{prio(u)}</priority></url>\n" for u in urls) + "</urlset>\n"
(PUB / "sitemap.xml").write_text(sm, encoding="utf-8")
(Path(__file__).parent / "changed_urls.txt").write_text("".join(SITE + u + "\n" for u in changed), encoding="utf-8")
print(f"{len(PAGES)} pages générées, sitemap : {len(urls)} URL, {len(changed)} pages modifiées depuis la dernière construction")
