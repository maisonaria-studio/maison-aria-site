// Avis des élèves sur /aria-academy/ : affichés dans la page, puis décrits à Google (données structurées Product).
// Google exige que chaque avis décrit soit visible ici. Les proches de Leïssa sont affichés avec leur mention,
// mais ne sont ni comptés dans la note, ni transmis à Google.
(() => {
  const $ = id => document.getElementById(id), boite = $("avis"), produit = $("ld-produit");
  if (!boite || !produit) return;
  const le = (x, o) => new Date(x + "T12:00:00").toLocaleDateString("fr-FR", { month: "long", year: "numeric", ...o });
  const el = (n, t, c) => { const e = document.createElement(n); if (t) e.textContent = t; if (c) e.className = c; return e; };
  fetch("/api/avis").then(r => r.json()).then(d => {
    if (!d.n) return;
    const comptes = d.avis.filter(a => !a.proche);
    $("avis-t").textContent = d.notes > 1 ? `${String(d.moyenne).replace(".", ",")} sur 5, d’après ${d.notes} avis.` : "Les premiers retours.";
    $("avis-l").replaceChildren();   // la page contient déjà les avis connus à sa construction : on les remplace par la liste à jour
    for (const a of d.avis) {
      const li = el("li", "", "box");
      li.append(el("p", `${a.note} sur 5`, "note"), el("blockquote", a.texte), el("p", `${a.prenom}${a.metier ? ", " + a.metier : ""}`, "qui"),
        el("p", `${a.proche ? "Proche de Leïssa. " : ""}Accès ${a.offert ? "offert" : "acheté"} en ${le(a.achat)}, avis publié le ${le(a.publie, { day: "numeric" })}${a.maj ? `, modifié le ${le(a.maj, { day: "numeric" })}` : ""}.`, "infos"));
      $("avis-l").append(li);
    }
    boite.hidden = false;
    if (d.notes < 2) return;
    const p = JSON.parse(produit.textContent);
    p.aggregateRating = { "@type": "AggregateRating", ratingValue: d.moyenne, reviewCount: d.notes, bestRating: 5, worstRating: 1 };
    p.review = comptes.map(a => ({ "@type": "Review", author: { "@type": "Person", name: a.prenom }, datePublished: a.publie, reviewBody: a.texte, reviewRating: { "@type": "Rating", ratingValue: a.note, bestRating: 5, worstRating: 1 } }));
    produit.textContent = JSON.stringify(p);
  }).catch(() => {});
})();
