import { loadLearners, saveLearners, newCode } from "./galeries.mjs";
import { ACADEMY, SITE, LEGAL_FOOTER, euros } from "./stripe.mjs";
import { escHtml } from "./mail.mjs";

// Une session Stripe réglée (ou offerte à 100 % par un code promo) et qui concerne bien Aria Academy
export const isPaidAcademy = s => s?.object === "checkout.session" && s.status === "complete"
  && ["paid", "no_payment_required"].includes(s.payment_status) && s.metadata?.produit === ACADEMY.id;

// Vérifie que la session achète bien le prix Aria Academy, en euros (session relue chez Stripe avec ses lignes)
export function matchesAcademyPrice(s) {
  const items = s.line_items?.data || [];
  return s.currency === "eur" && items.length === 1 && items[0].price?.id === process.env.STRIPE_PRICE_ID && items[0].quantity === 1;
}

const buyerEmail = s => String(s.customer_details?.email || s.customer_email || "").trim().toLowerCase();

// Crée (ou réactive) l'accès de l'élève pour une session payée. Ne crée jamais deux accès pour la même session.
export async function fulfillSession(s) {
  const email = buyerEmail(s);
  if (!email) throw new Error("Session sans e-mail");
  const name = String(s.metadata?.nom || s.customer_details?.name || "").slice(0, 120);
  const paid = { session: s.id, amount: s.amount_total, at: new Date((s.created || Date.now() / 1000) * 1000).toISOString(), consent: s.metadata?.consentement || "" };
  const learners = await loadLearners();

  let l = learners.find(x => x.stripe === s.id);
  if (l) return { learner: l, learners };

  l = learners.find(x => x.email.toLowerCase() === email);
  if (l) {
    // Déjà inscrit·e (ancien accès, accès expiré…) : on réactive le même code
    Object.assign(l, { active: true, expires: "", stripe: s.id, paid, mailed: false });
    l.note = (l.note ? l.note + " · " : "") + `Achat en ligne ${euros(s.amount_total)} le ${paid.at.slice(0, 10)}`.slice(0, 300);
  } else {
    l = {
      code: newCode(), created: paid.at.slice(0, 10), done: [], active: true,
      name, email, expires: "",
      note: `Achat en ligne ${euros(s.amount_total)}`,
      stripe: s.id, paid, mailed: false,
    };
    learners.push(l);
  }
  await saveLearners(learners);
  return { learner: l, learners };
}

export async function markMailed(learners, learner) {
  learner.mailed = true;
  await saveLearners(learners);
}

// Lien qui connecte directement l'élève à l'espace formation (les infos restent dans le # et ne quittent pas le navigateur)
export const loginLink = l => `${SITE}/formation/#email=${encodeURIComponent(l.email)}&code=${encodeURIComponent(l.code)}`;

const firstName = n => String(n || "").trim().split(/\s+/)[0] || "";

// Cadeau de bienvenue envoyé avec les identifiants (PDF dans public/formation/cadeau/)
export const GIFT = {
  title: "Les 50 prompts qui font gagner du temps",
  file: "Aria-Academy_Cadeau-50-prompts.pdf",
  url: `${SITE}/formation/cadeau/Aria-Academy_Cadeau-50-prompts.pdf`,
};

// Récupère le PDF du cadeau pour le joindre à l'e-mail (null s'il est injoignable : le lien reste dans l'e-mail)
export async function giftAttachment() {
  try {
    const r = await fetch(GIFT.url);
    if (!r.ok) return null;
    return { filename: GIFT.file, content: Buffer.from(await r.arrayBuffer()), contentType: "application/pdf" };
  } catch { return null; }
}

// Couleurs et polices de Maison Aria (les messageries qui ne chargent pas les polices utilisent Helvetica / Arial)
const C = { blue: "#0A22AE", deep: "#071A8C", cream: "#F4F1EA", dim: "#CFD6F5", orange: "#F0993F", ink: "#16237A", line: "#E6E1D5" };
const TXT = "'Wix Madefor Text','Helvetica Neue',Helvetica,Arial,sans-serif";
const DSP = "'Wix Madefor Display','Helvetica Neue',Helvetica,Arial,sans-serif";

// E-mail envoyé à l'élève : identifiants, cadeau, accès à vie + confirmation de commande (support durable, art. L221-13 du Code de la consommation)
export function accessEmail(l, s) {
  const prenom = firstName(l.name);
  const date = new Date(l.paid?.at || Date.now()).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });
  const ref = String(s.payment_intent || s.id).slice(-10).toUpperCase();
  const amount = euros(s.amount_total ?? ACADEMY.priceCents);
  const link = loginLink(l);
  const host = SITE.replace(/^https?:\/\//, "");
  const subject = "Ton accès à vie à Aria Academy + ton cadeau";

  const text = `Bonjour${prenom ? " " + prenom : ""},

Merci pour ton achat et bienvenue dans Aria Academy !

TES IDENTIFIANTS
E-mail : ${l.email}
Code d'accès : ${l.code}

Accéder à ma formation : ${link}
Plus tard, connecte-toi sur ${SITE}/formation/ avec ton e-mail et ce code. Garde bien ce message.

TON CADEAU DE BIENVENUE
« ${GIFT.title} » : 50 prompts prêts à copier dans ChatGPT, Claude ou Gemini pour tes clients, tes e-mails, tes réseaux et ton administratif. Le PDF est joint à cet e-mail, et tu peux aussi le télécharger ici : ${GIFT.url}

TON ACCÈS EST À VIE
Tu profites de toutes les mises à jour et des nouvelles leçons, sans rien payer de plus, même si le prix de la formation augmente.

PAR OÙ COMMENCER ?
Ouvre la leçon de bienvenue du module 1 : elle te montre comment suivre les leçons, télécharger les fiches, passer les quiz et rejoindre la communauté Discord.

RÉCAPITULATIF DE TA COMMANDE
- ${ACADEMY.name} : ${amount} (TVA non applicable, article 293 B du CGI)
- Date : ${date} · Référence : ${ref}
- Tu as demandé l'accès immédiat à la formation et reconnu perdre ton droit de rétractation dès cet accès (article L221-28, 13° du Code de la consommation).
- Conditions générales de vente : ${SITE}/#cgv

Une question ? Réponds simplement à cet e-mail.

Leïssa
Maison Aria · ${host}

${LEGAL_FOOTER}`;

  const p = (t, extra = "") => `<p style="margin:0 0 16px;font:400 15px/1.6 ${TXT};color:${C.ink};${extra}">${t}</p>`;
  const eyebrow = (t, color) => `<p style="margin:0 0 10px;font:700 11px/1.4 ${TXT};letter-spacing:3px;text-transform:uppercase;color:${color}">${t}</p>`;
  const btn = (href, label, bg, fg, border = bg) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-radius:999px;background:${bg};border:2px solid ${border}"><a href="${escHtml(href)}" style="display:inline-block;padding:13px 26px;font:700 15px/1 ${TXT};color:${fg};text-decoration:none;border-radius:999px">${label}</a></td></tr></table>`;

  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escHtml(subject)}</title>
<link href="https://fonts.googleapis.com/css2?family=Wix+Madefor+Display:wght@700;800&family=Wix+Madefor+Text:wght@400;600;700&display=swap" rel="stylesheet"></head>
<body style="margin:0;padding:0;background:${C.cream}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">Ton code d'accès, ton cadeau de bienvenue et tout ce qu'il faut pour commencer.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.cream}"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#ffffff;border-radius:18px;overflow:hidden">
<tr><td style="background:${C.blue};padding:30px 32px 28px">
<img src="${SITE}/logo.png" width="84" height="48" alt="Maison Aria" style="display:block;border:0;margin:0 0 24px">
${eyebrow("Aria Academy · accès à vie", C.orange)}
<h1 style="margin:0 0 10px;font:800 30px/1.12 ${DSP};color:${C.cream}">Bienvenue dans Aria Academy${prenom ? ", " + escHtml(prenom) : ""}&nbsp;!</h1>
<p style="margin:0;font:400 15px/1.55 ${TXT};color:${C.dim}">Merci pour ton achat. Ton accès est prêt, voici tout ce qu'il te faut pour commencer.</p>
</td></tr>
<tr><td style="padding:30px 32px 8px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.cream};border-radius:14px"><tr><td style="padding:20px 22px">
${eyebrow("Tes identifiants", C.blue)}
<p style="margin:0 0 4px;font:400 15px/1.6 ${TXT};color:${C.ink}">E-mail : <b>${escHtml(l.email)}</b></p>
<p style="margin:0;font:400 15px/1.6 ${TXT};color:${C.ink}">Code d'accès :</p>
<p style="margin:2px 0 0;font:800 26px/1.2 ${DSP};letter-spacing:1px;color:${C.blue}">${escHtml(l.code)}</p>
</td></tr></table>
<div style="height:22px;line-height:22px">&nbsp;</div>
${btn(link, "Accéder à ma formation ↗", C.blue, C.cream)}
<div style="height:16px;line-height:16px">&nbsp;</div>
${p(`Plus tard, connecte-toi sur <a href="${SITE}/formation/" style="color:${C.blue};font-weight:600">${host}/formation</a> avec ton e-mail et ce code. Garde bien ce message.`, "font-size:14px")}
</td></tr>
<tr><td style="padding:8px 32px 6px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:2px solid ${C.orange};border-radius:14px"><tr><td style="padding:20px 22px">
${eyebrow("Ton cadeau de bienvenue", C.orange)}
<p style="margin:0 0 8px;font:800 20px/1.25 ${DSP};color:${C.ink}">${escHtml(GIFT.title)}</p>
${p("50 prompts prêts à copier dans ChatGPT, Claude ou Gemini pour tes clients, tes e-mails, tes réseaux et ton administratif. Le PDF est joint à cet e-mail.", "font-size:14px")}
${btn(GIFT.url, "Télécharger mon cadeau ↗", "#ffffff", C.ink, C.orange)}
</td></tr></table>
</td></tr>
<tr><td style="padding:24px 32px 6px">
${p(`<b>Ton accès est à vie.</b> Tu profites de toutes les mises à jour et des nouvelles leçons, sans rien payer de plus, même si le prix de la formation augmente.`)}
${p(`<b>Par où commencer ?</b> Ouvre la leçon de bienvenue du module 1 : elle te montre comment suivre les leçons, télécharger les fiches, passer les quiz et rejoindre la communauté Discord.`)}
</td></tr>
<tr><td style="padding:6px 32px 8px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${C.line}"><tr><td style="padding:18px 0 0">
${eyebrow("Récapitulatif de ta commande", C.blue)}
<p style="margin:0 0 6px;font:400 13px/1.55 ${TXT};color:${C.ink}">${escHtml(ACADEMY.name)} : <b>${amount}</b> (TVA non applicable, article 293 B du CGI)</p>
<p style="margin:0 0 6px;font:400 13px/1.55 ${TXT};color:${C.ink}">Date : ${date} · Référence : ${ref}</p>
<p style="margin:0 0 6px;font:400 13px/1.55 ${TXT};color:${C.ink}">Tu as demandé l'accès immédiat à la formation et reconnu perdre ton droit de rétractation dès cet accès (article L221-28, 13° du Code de la consommation).</p>
<p style="margin:0;font:400 13px/1.55 ${TXT}"><a href="${SITE}/#cgv" style="color:${C.blue};font-weight:600">Conditions générales de vente</a></p>
</td></tr></table>
</td></tr>
<tr><td style="padding:22px 32px 28px">
${p("Une question ? Réponds simplement à cet e-mail.")}
<p style="margin:0;font:700 15px/1.5 ${TXT};color:${C.ink}">Leïssa<br><span style="font-weight:400">Maison Aria</span></p>
</td></tr>
<tr><td style="background:${C.deep};padding:20px 32px">
<p style="margin:0 0 6px;font:700 13px/1.5 ${TXT};color:${C.cream}"><a href="${SITE}" style="color:${C.cream};text-decoration:none">${host}</a> · <a href="https://www.instagram.com/maisonaria_studio/" style="color:${C.cream};text-decoration:none">@maisonaria_studio</a></p>
<p style="margin:0;font:400 11px/1.5 ${TXT};color:${C.dim}">${escHtml(LEGAL_FOOTER)}</p>
</td></tr>
</table>
</td></tr></table></body></html>`;

  return { to: l.email, subject, text, html };
}

// Paiement différé qui a échoué (ex. virement ou prélèvement refusé) : on prévient Leïssa, aucun accès n'est créé
export function failedNotice(s) {
  const email = s.customer_details?.email || s.customer_email || "-";
  return { to: process.env.NOTIFY_EMAIL || process.env.GMAIL_USER, subject: `Paiement Aria Academy échoué : ${s.metadata?.nom || email}`,
    text: `Le paiement différé de ${s.metadata?.nom || "-"} (${email}) n'a pas abouti. Aucun accès n'a été créé.\n\nSession Stripe : ${s.id}\nTu peux recontacter la personne pour lui proposer de payer à nouveau.` };
}

// Petit e-mail pour Leïssa à chaque vente
export function saleNotice(l, s) {
  const subject = `Nouvelle vente Aria Academy : ${l.name || l.email} (${euros(s.amount_total ?? ACADEMY.priceCents)})`;
  const text = `Nouvelle inscription payée en ligne.

Nom : ${l.name || "-"}
E-mail : ${l.email}
Code créé : ${l.code}
Montant : ${euros(s.amount_total ?? ACADEMY.priceCents)}
Origine : ${[s.metadata?.source, s.metadata?.campagne, s.metadata?.pub].filter(Boolean).join(" / ") || "directe ou inconnue"}
Session Stripe : ${s.id}
${s.invoice ? "Facture Stripe : " + s.invoice : ""}

L'élève a reçu son code par e-mail. Retrouve-le dans ton espace dédié, rubrique Formation.`;
  return { to: process.env.NOTIFY_EMAIL || process.env.GMAIL_USER, subject, text };
}
