"""Génère le cadeau Aria Academy (PDF A4) dans la DA des fiches de la formation.

Usage :  python3 tools/cadeau/build_cadeau.py
Sortie : public/formation/cadeau/Aria-Academy_Cadeau-50-prompts.pdf
Nécessite Playwright (Python) et Chrome/Chromium. Le contenu est dans tools/cadeau/contenu.py.
"""
import asyncio, base64, html, os, re, shutil, sys, pathlib
from playwright.async_api import async_playwright

HERE = pathlib.Path(__file__).parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))
from contenu import TITRE, SOUS_TITRE, REGLES, CATEGORIES  # noqa: E402

OUT = ROOT / "public" / "formation" / "cadeau" / "Aria-Academy_Cadeau-50-prompts.pdf"
LOGO = "data:image/png;base64," + base64.b64encode((ROOT / "public" / "logo.png").read_bytes()).decode()
CHROME = shutil.which("google-chrome") or shutil.which("chromium") or None

def font_face():
    css = []
    for fam, file_fam, weights in (("Wix Madefor Display", "display", (700, 800)), ("Wix Madefor Text", "text", (400, 600, 700))):
        for w in weights:
            for sub, rng in (("latin", "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD"),
                             ("latin-ext", "U+0100-02AF,U+0304,U+0308,U+0329,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF")):
                f = HERE / "fonts" / f"wix-madefor-{file_fam}-{sub}-{w}-normal.woff2"
                data = base64.b64encode(f.read_bytes()).decode()
                css.append(f"@font-face{{font-family:'{fam}';font-weight:{w};font-style:normal;src:url(data:font/woff2;base64,{data}) format('woff2');unicode-range:{rng}}}")
    return "\n".join(css)

e = lambda s: html.escape(s, quote=False)
def var(s):  # surligne les [variables]
    return re.sub(r"\[([^\]]+)\]", r'<span class="v">[\1]</span>', e(s))

CSS = """
@page{size:A4;margin:0}
*{box-sizing:border-box}
:root{--blue:#0A22AE;--deep:#071A8C;--cream:#F4F1EA;--paper:#FAF8F3;--orange:#F0993F;--ink:#16237A;--dim:#CFD6F5;--line:#E6E1D5}
html,body{margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:'Wix Madefor Text',Helvetica,Arial,sans-serif;color:var(--ink)}
.page{width:210mm;height:297mm;position:relative;overflow:hidden;background:var(--paper);page-break-after:always}
.page:last-child{page-break-after:auto}
.band{background:var(--blue);color:var(--cream);padding:13mm 16mm 9mm}
.eyebrow{font:700 7.6pt 'Wix Madefor Text';letter-spacing:.22em;text-transform:uppercase;color:var(--orange);margin:0 0 3mm}
.band h1{font:800 21pt/1.08 'Wix Madefor Display';margin:0;max-width:150mm}
.band p.sub{margin:2.2mm 0 0;font-size:9.6pt;color:var(--dim)}
.band .logo{position:absolute;top:11mm;right:16mm;width:21mm}
.content{padding:6mm 16mm 0}
.foot{position:absolute;left:16mm;right:16mm;bottom:9mm;display:flex;justify-content:space-between;font-size:7.4pt;color:#5b648f;border-top:1px solid var(--line);padding-top:2.6mm}
.card{background:#fff;border:1px solid var(--line);border-radius:3.5mm;padding:3.1mm 4.6mm 3.3mm;margin:0 0 2.8mm;break-inside:avoid}
.card .hd{display:flex;align-items:center;gap:2.8mm;margin:0 0 1.4mm}
.num{flex:0 0 auto;width:6.8mm;height:6.8mm;border-radius:50%;background:var(--orange);color:#fff;font:800 8.4pt/6.8mm 'Wix Madefor Display';text-align:center}
.card h3{margin:0;font:700 11pt/1.2 'Wix Madefor Display';color:var(--ink)}
.card p{margin:0;font-size:9.3pt;line-height:1.47}
.v{background:#FCE6CD;border-radius:.6mm;box-shadow:0 0 0 .45mm #FCE6CD;font-weight:600}
/* Couverture */
.cover{background:var(--blue);color:var(--cream)}
.cover .logo{position:absolute;top:16mm;left:18mm;width:34mm}
.cover .dot{position:absolute;right:-46mm;top:-38mm;width:136mm;height:136mm;border-radius:50%;background:var(--orange)}
.cover .dot2{position:absolute;right:70mm;top:92mm;width:15mm;height:15mm;border-radius:50%;background:var(--cream)}
.cover .inner{position:absolute;left:18mm;right:18mm;top:122mm}
.cover .eyebrow{font-size:8.6pt}
.cover h1{font:800 40pt/1.02 'Wix Madefor Display';margin:0 0 6mm;max-width:150mm;position:relative}
.cover .lead{font-size:12pt;line-height:1.5;color:var(--dim);max-width:140mm;margin:0 0 9mm}
.chips{display:flex;flex-wrap:wrap;gap:2.6mm;max-width:165mm}
.chip{border:1px solid rgba(244,241,234,.55);border-radius:99px;padding:1.8mm 4mm;font:600 8.8pt 'Wix Madefor Text';color:var(--cream)}
.chip b{color:var(--orange)}
.cover .sig{position:absolute;left:18mm;bottom:16mm;font-size:9.2pt;color:var(--dim)}
.cover .sig b{color:var(--cream)}
/* Mode d'emploi */
.grid{display:grid;grid-template-columns:1fr 1fr;gap:4mm;margin:0 0 7mm}
.rule{background:#fff;border:1px solid var(--line);border-radius:3.5mm;padding:4.4mm 5mm}
.rule .plus{display:inline-block;width:6.2mm;height:6.2mm;border-radius:50%;background:var(--orange);color:#fff;font:800 10pt/6.2mm 'Wix Madefor Display';text-align:center;margin:0 0 2.4mm}
.rule h3{margin:0 0 1.6mm;font:700 11pt 'Wix Madefor Display'}
.rule p{margin:0;font-size:9.2pt;line-height:1.5}
h2.sec{font:800 13.5pt 'Wix Madefor Display';margin:0 0 3.4mm;color:var(--ink)}
.toc{background:#fff;border:1px solid var(--line);border-radius:3.5mm;padding:2mm 5mm}
.toc div{display:flex;justify-content:space-between;padding:2.5mm 0;border-bottom:1px solid var(--line);font-size:10pt}
.toc div:last-child{border-bottom:0}
.toc span{color:#5b648f;font-size:9pt}
.tip{margin:6mm 0 0;background:var(--cream);border-radius:3.5mm;padding:4mm 5mm;font-size:9.2pt;line-height:1.5}
.tip b{color:var(--blue)}
/* Fin */
.end .block{background:#fff;border:1px solid var(--line);border-radius:3.5mm;padding:5mm 5.6mm;margin:0 0 4.4mm}
.end .block h3{margin:0 0 1.8mm;font:700 12pt 'Wix Madefor Display'}
.end .block p{margin:0;font-size:9.6pt;line-height:1.55}
.end .block.blue{background:var(--blue);border-color:var(--blue);color:var(--cream)}
.end .block.blue h3{color:#fff}.end .block.blue p{color:var(--dim)}
.end .block.blue b{color:var(--orange)}
.small{font-size:8pt;color:#5b648f;margin-top:5mm;line-height:1.5}
.cat{display:flex;align-items:baseline;gap:3mm;margin:2.6mm 0 3.2mm;padding-top:2.6mm;border-top:2px solid var(--orange)}
.cat h2{margin:0;font:800 13pt 'Wix Madefor Display';color:var(--blue)}
.cat span{font:700 7.4pt 'Wix Madefor Text';letter-spacing:.18em;text-transform:uppercase;color:var(--orange)}
"""

def band(eyebrow, title, sub=""):
    return (f'<div class="band"><img class="logo" src="{LOGO}" alt="Maison Aria"><p class="eyebrow">{e(eyebrow)}</p>'
            f'<h1>{e(title)}</h1>' + (f'<p class="sub">{e(sub)}</p>' if sub else "") + "</div>")

def foot(n):
    return f'<div class="foot"><span>Maison Aria · Aria Academy · {e(TITRE)}</span><span>{n}</span><span>maisonaria-studio.com</span></div>'

def card(n, titre, prompt):
    return f'<div class="card"><div class="hd"><span class="num">{n}</span><h3>{e(titre)}</h3></div><p>{var(prompt)}</p></div>'

def numbered():
    out, n = [], 1
    for cat, prompts in CATEGORIES:
        items = []
        for t, p in prompts:
            items.append((n, t, p)); n += 1
        out.append((cat, items))
    return out

def cover():
    chips = "".join(f'<span class="chip">{e(c)} <b>{len(p)}</b></span>' for c, p in CATEGORIES)
    return f"""<section class="page cover"><img class="logo" src="{LOGO}" alt="Maison Aria"><div class="dot"></div><div class="dot2"></div>
<div class="inner"><p class="eyebrow">Aria Academy · cadeau de bienvenue</p><h1>{e(TITRE)}</h1>
<p class="lead">Prêts à copier dans ChatGPT, Claude, Gemini, Mistral ou Copilot : pour tes clients, tes e-mails, tes réseaux, ton organisation et ton administratif.</p>
<div class="chips">{chips}</div></div>
<p class="sig">Offert par <b>Leïssa · Maison Aria</b> à chaque élève d'Aria Academy</p></section>"""

def mode_emploi(cats, page_no):
    rules = "".join(f'<div class="rule"><span class="plus">{i}</span><h3>{e(t)}</h3><p>{e(d)}</p></div>' for i, (t, d) in enumerate(REGLES, 1))
    toc = "".join(f'<div>{e(c)}<span>prompts {items[0][0]} à {items[-1][0]}</span></div>' for c, items in cats)
    return f"""<section class="page">{band("Aria Academy · Mode d'emploi", "Avant de commencer", "4 règles pour obtenir de bonnes réponses du premier coup.")}
<div class="content"><div class="grid">{rules}</div>
<h2 class="sec">Au sommaire</h2><div class="toc">{toc}</div>
<p class="tip"><b>Astuce :</b> enregistre tes prompts préférés dans ta fiche « Ma bibliothèque de prompts » (module 4) ou directement dans les instructions de ton assistant personnalisé (module 5). Tu n'auras plus jamais à les réécrire.</p>
</div>{foot(page_no)}</section>"""

def fin(page_no):
    return f"""<section class="page end">{band("Aria Academy · Et maintenant ?", "Va plus loin que le copier-coller", "Ces prompts te font gagner du temps tâche par tâche. La formation t'apprend à le gagner toutes les semaines.")}
<div class="content">
<div class="block"><h3>Crée ton assistant personnalisé</h3><p>Rassemble tes meilleurs prompts, ton ton et tes modèles dans un assistant qui connaît ton entreprise : c'est le module 5 d'Aria Academy.</p></div>
<div class="block"><h3>Fais tourner tes tâches toutes seules</h3><p>Relances, réponses aux demandes de devis, reporting : les modules 6 et 7 te montrent, clic par clic, comment brancher l'IA sur tes outils sans coder.</p></div>
<div class="block"><h3>Partage tes trouvailles</h3><p>Un prompt t'a fait gagner une heure ? Partage-le avec les autres élèves sur le Discord Aria Academy (le lien est dans ton espace élève).</p></div>
<div class="block blue"><h3>Envie qu'on le fasse pour toi ?</h3><p>Maison Aria réalise aussi l'<b>audit IA</b> de ton entreprise (dès 120 €) et tes <b>automatisations sur mesure</b> (workflow IA dès 300 €). Devis gratuit sur maisonaria-studio.com.</p></div>
<p class="small">Ce guide est offert aux élèves d'Aria Academy pour leur usage personnel et professionnel. Merci de ne pas le diffuser. L'IA peut se tromper : relis toujours ses réponses avant de les utiliser. © Maison Aria · Leïssa Vedel EI · SIRET 987 978 418 00034</p>
</div>{foot(page_no)}</section>"""

def page_html(body):
    return f"<!doctype html><html lang='fr'><head><meta charset='utf-8'><style>{font_face()}\n{CSS}</style></head><body>{body}</body></html>"

async def main():
    cats = numbered()
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME else await p.chromium.launch()
        pg = await b.new_page()
        # 1) Mesure la hauteur réelle de chaque carte à la largeur de la page
        probe = "".join(f'<div class="card" data-n="{n}">{card(n, t, pr)[18:]}' for _, items in cats for n, t, pr in items)
        await pg.set_content(page_html(f'<div style="width:210mm"><div class="content" id="m">{probe}</div></div>'))
        await pg.evaluate("document.fonts.ready.then(() => document.fonts.size)")
        heights = await pg.evaluate("""() => Object.fromEntries([...document.querySelectorAll('#m .card')].map(c => {
            const s = getComputedStyle(c); return [c.dataset.n, c.getBoundingClientRect().height + parseFloat(s.marginBottom)]; }))""")
        band_h = await pg.evaluate("""() => { const d=document.createElement('div'); d.style.width='210mm'; d.innerHTML=`%s`; document.body.appendChild(d); return d.firstChild.getBoundingClientRect().height; }""" % band("x", "Clients & commercial", "y").replace("`", ""))
        mm = 96 / 25.4
        avail = 297 * mm - band_h - 6 * mm - 21 * mm  # bandeau, marge haute, pied de page
        # 2) Répartit les cartes sur les pages, en continu, avec un intertitre à chaque nouvelle catégorie
        cat_h = await pg.evaluate("""() => { const d=document.createElement('div'); d.className='content'; d.style.width='210mm';
            d.innerHTML='<div class="cat"><span>Catégorie 1 sur 6</span><h2>Clients</h2></div>'; document.body.appendChild(d);
            const c=d.firstChild, st=getComputedStyle(c); return c.getBoundingClientRect().height + parseFloat(st.marginTop) + parseFloat(st.marginBottom); }""")
        total = sum(len(i) for _, i in cats)
        flat = [(ci, cat, it) for ci, (cat, items) in enumerate(cats) for it in items]
        pages, cur, used, prev_ci = [], [], 0, None
        for ci, cat, it in flat:
            h = heights[str(it[0])]
            new_cat = ci != prev_ci
            need = h + (cat_h if new_cat and cur else 0)
            if cur and used + need > avail:
                pages.append(cur); cur, used = [], 0
                need = h
            if new_cat and cur:
                cur.append(("cat", ci, cat)); used += cat_h
            cur.append(("card", ci, cat, it)); used += h
            prev_ci = ci
        pages.append(cur)
        body = [cover(), mode_emploi(cats, 2)]
        page_no = 3
        started = set()
        for blocks in pages:
            first = next(x for x in blocks if x[0] == "card")
            cards = [x[3] for x in blocks if x[0] == "card"]
            ci0, cat0 = first[1], first[2]
            suite = ci0 in started
            parts = []
            for x in blocks:
                if x[0] == "cat":
                    parts.append(f'<div class="cat"><span>Catégorie {x[1] + 1} sur {len(cats)}</span><h2>{e(x[2])}</h2></div>')
                else:
                    started.add(x[1]); parts.append(card(*x[3]))
            eyebrow = f"Aria Academy · Catégorie {ci0 + 1} sur {len(cats)}" + (" · suite" if suite else "")
            sub = f"Prompts {cards[0][0]} à {cards[-1][0]} sur {total}"
            body.append(f'<section class="page">{band(eyebrow, cat0, sub)}<div class="content">' + "".join(parts) + f"</div>{foot(page_no)}</section>")
            page_no += 1
        body.append(fin(page_no))
        await pg.set_content(page_html("".join(body)))
        await pg.evaluate("document.fonts.ready.then(() => document.fonts.size)")
        OUT.parent.mkdir(parents=True, exist_ok=True)
        await pg.pdf(path=str(OUT), format="A4", print_background=True, margin={"top": "0", "bottom": "0", "left": "0", "right": "0"})
        (HERE / "apercu.html").write_text(page_html("".join(body)), encoding="utf-8") if "--html" in sys.argv else None
        await b.close()
    print(f"{OUT.relative_to(ROOT)} : {page_no} pages, {total} prompts")

asyncio.run(main())
