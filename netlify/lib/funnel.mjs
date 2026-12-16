import crypto from "node:crypto";
import { getStore } from "@netlify/blobs";
import { SITE, LEGAL_FOOTER } from "./stripe.mjs";
import { escHtml } from "./mail.mjs";

// ---------- Tunnel de vente Aria Academy (/formation-ia/) ----------
// 1. Compteur anonyme des étapes (aucun cookie, aucune adresse IP, aucun identifiant)
// 2. Mini-série de 3 e-mails envoyée aux personnes qui l'ont demandée

const OFFER = `${SITE}/formation-ia/`;
export const hits = () => getStore({ name: "academy-tunnel", consistency: "strong" });
export const leads = () => getStore({ name: "academy-leads", consistency: "strong" });

// ---------- Compteur ----------
export const STEPS = ["vue", "lecon", "paiement", "email", "vente"];
// Nom de la publicité (utm_content) ramené à un identifiant court et sans risque
export const adName = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "direct";
const day = (d = new Date()) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" }); // AAAA-MM-JJ

export async function addHit(step, ad, value = 0) {
  if (!STEPS.includes(step)) return false;
  // Une clé par passage : pas de compteur partagé, donc pas de chiffre perdu quand deux visites arrivent en même temps
  await hits().set(`${day()}/${step}/${adName(ad)}/${Math.round(value)}-${crypto.randomUUID()}`, "1");
  return true;
}

// Totaux par publicité sur les derniers jours
export async function funnelStats(days = 14) {
  const out = {};
  const list = Array.from({ length: Math.min(Math.max(days, 1), 90) }, (_, i) => day(new Date(Date.now() - i * 864e5)));
  await Promise.all(list.map(async d => {
    const { blobs } = await hits().list({ prefix: `${d}/` });
    for (const { key } of blobs) {
      const [, step, ad, id] = key.split("/");
      const row = (out[ad] ||= { ad, vue: 0, lecon: 0, paiement: 0, email: 0, vente: 0, ca: 0 });
      row[step]++;
      if (step === "vente") row.ca += Number(id.split("-")[0]) / 100;
    }
  }));
  return Object.values(out).sort((a, b) => b.vente - a.vente || b.vue - a.vue);
}

// ---------- Mini-série e-mail ----------
export const leadKey = email => crypto.createHash("sha256").update(String(email).trim().toLowerCase()).digest("hex");
export const DELAYS = [0, 2, 4]; // jours après l'inscription
const stopLink = l => `${SITE}/api/lead-stop?c=${l.key}&t=${l.token}`;

const C = { blue: "#0A22AE", deep: "#071A8C", cream: "#F4F1EA", dim: "#CFD6F5", orange: "#F0993F", ink: "#16237A" };
const TXT = "'Wix Madefor Text','Helvetica Neue',Helvetica,Arial,sans-serif";
const DSP = "'Wix Madefor Display','Helvetica Neue',Helvetica,Arial,sans-serif";

export const PROMPTS = [
  ["Répondre à une demande de devis", "Tu es mon assistant commercial. Voici une demande de devis que je viens de recevoir : [colle la demande]. Mon activité : [ton activité]. Rédige une réponse de 120 mots maximum, en vouvoyant le client. Remercie, reformule son besoin en une phrase, pose les 3 questions qui me manquent pour chiffrer et propose un appel de 15 minutes. N'annonce aucun prix et n'invente aucune information."],
  ["Relancer un devis sans réponse", "Voici le devis envoyé il y a [nombre] jours à [prénom du client] : [résumé du devis]. Il n'a pas répondu. Rédige une relance de 80 mots maximum, polie et directe. Rappelle le bénéfice principal pour lui, demande s'il a une question et propose deux créneaux pour en parler. Ne t'excuse pas de le relancer."],
  ["Transformer un message vague en besoin clair", "Voici le message d'un client : [colle le message]. Fais-en un résumé en 5 lignes : ce qu'il veut, pour quand, son budget s'il l'indique, ce qui n'est pas clair, et la prochaine question à lui poser. Si une information manque, écris « non précisé » au lieu de deviner."],
  ["Répondre à « c'est trop cher »", "Un client trouve mon devis trop cher. Son message : [colle le message]. Ma prestation comprend : [liste]. Rédige une réponse de 100 mots maximum, calme et sans me justifier. Rappelle ce qui est inclus et propose une version plus légère en retirant un élément, sans baisser le prix du reste."],
  ["Demander un avis après la prestation", "Je viens de terminer [prestation] pour [prénom]. Rédige un message de 60 mots maximum qui le remercie en citant un détail précis : [détail]. Demande-lui un avis sur ma fiche Google avec ce lien : [lien]. Une seule demande, pas de formule toute faite."],
];

// Contenu des 3 e-mails : [objet, aperçu, titre, blocs, bouton]
const SERIES = [
  l => ({
    subject: "Tes 5 prompts pour répondre à tes demandes de devis",
    pre: "À copier dans ChatGPT, Claude ou Gemini.",
    title: "Tes 5 prompts sont là",
    blocks: [
      ["p", `${l.first ? `Bonjour ${l.first}, voici` : "Bonjour, voici"} les 5 prompts promis. Remplace les crochets par tes informations et colle le tout dans ChatGPT, Claude ou Gemini.`],
      ...PROMPTS.map(([t, x], i) => ["prompt", `${i + 1}. ${t}`, x]),
      ["p", "Relis toujours avant d'envoyer : l'IA prépare, c'est toi qui décides. Et ne colle pas de données sensibles de tes clients (coordonnées bancaires, santé, documents d'identité)."],
      ["p", "Si tu veux voir comment faire écrire ce brouillon tout seul à chaque nouvelle demande, la leçon complète est en accès libre sur la page de la formation."],
    ],
    cta: ["Regarder la leçon", `${OFFER}?utm_source=email&utm_content=email-1#lecon`],
  }),
  () => ({
    subject: "La demande de devis que tu as oubliée",
    pre: "Comment ne plus en laisser passer une seule.",
    title: "La demande de devis que tu as oubliée",
    blocks: [
      ["p", "Une demande arrive un mardi chargé. Tu te dis que tu répondras ce soir. Dix jours plus tard, tu retombes dessus."],
      ["p", "Dans l'un des ateliers d'Aria Academy, on règle ça. Chaque lundi à 9 h, une automatisation relit ton tableau de demandes et repère celles que tu n'as pas traitées. À partir de 1 000 €, tu reçois une alerte et tu appelles. En dessous, le client reçoit un message qui lui confirme que tu t'occupes de son devis."],
      ["p", "Tu peux commencer aujourd'hui sans aucun outil : note dans un tableau le nom, le montant, la date et le statut de chaque demande en cours. C'est cette liste que l'automatisation lira."],
      ["p", "Réponds-moi si tu bloques sur ton tableau, je lis tous les messages."],
    ],
    cta: ["Voir les ateliers de la formation", `${OFFER}?utm_source=email&utm_content=email-2#ateliers`],
  }),
  () => ({
    subject: "Ce que tu construis dans Aria Academy",
    pre: "Dernier e-mail de la série, avec le détail et le prix.",
    title: "Ce que tu construis dans Aria Academy",
    blocks: [
      ["p", "C'est le dernier e-mail de cette série. Je te présente la formation, puis je te laisse tranquille."],
      ["p", "Aria Academy, c'est 9 modules et 43 leçons en ligne pour confier tes tâches répétitives à l'IA, sans coder. Tu construis cinq ateliers pas à pas, dont le brouillon de réponse aux demandes de devis, le tri des demandes chaque lundi et un assistant qui réserve tes créneaux."],
      ["p", "Compte environ 15 heures au total, dont 8 heures de pratique sur ton activité. Tu avances à ton rythme et ton accès est à vie, mises à jour comprises."],
      ["p", "Le prix : 97 €, payés une seule fois. Tu reçois tes identifiants par e-mail dès le paiement validé."],
      ["p", "Elle n'est pas faite pour toi si tu veux que quelqu'un s'en occupe à ta place, ou si tu cherches une formation finançable par le CPF."],
    ],
    cta: ["Voir la formation", `${OFFER}?utm_source=email&utm_content=email-3`],
  }),
];

export function leadEmail(l, i) {
  const m = SERIES[i](l), stop = stopLink(l);
  const text = [m.title, ...m.blocks.map(b => b[0] === "prompt" ? `${b[1]}\n${b[2]}` : b[1]), `${m.cta[0]} : ${m.cta[1]}`, "Leïssa\nMaison Aria", `Tu reçois cette série de 3 e-mails parce que tu l'as demandée sur ${SITE.replace(/^https?:\/\//, "")}. Te désinscrire : ${stop}`, LEGAL_FOOTER].join("\n\n");
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escHtml(m.subject)}</title></head>
<body style="margin:0;padding:0;background:${C.cream}"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${escHtml(m.pre)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.cream}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:${C.blue};padding:26px 28px"><img src="${SITE}/logo.png" width="70" height="40" alt="Maison Aria" style="display:block;border:0;margin:0 0 18px"><h1 style="margin:0;font:800 27px/1.15 ${DSP};color:${C.cream}">${escHtml(m.title)}</h1></td></tr>
<tr><td style="padding:26px 28px 10px">${m.blocks.map(b => b[0] === "prompt"
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px;background:${C.cream};border-radius:12px"><tr><td style="padding:16px 18px"><p style="margin:0 0 6px;font:700 16px/1.35 ${DSP};color:${C.blue}">${escHtml(b[1])}</p><p style="margin:0;font:400 15px/1.6 ${TXT};color:${C.ink}">${escHtml(b[2])}</p></td></tr></table>`
    : `<p style="margin:0 0 16px;font:400 16px/1.6 ${TXT};color:${C.ink}">${escHtml(b[1])}</p>`).join("")}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 22px"><tr><td style="border-radius:999px;background:${C.blue}"><a href="${escHtml(m.cta[1])}" style="display:inline-block;padding:14px 26px;font:700 16px/1 ${TXT};color:${C.cream};text-decoration:none;border-radius:999px">${escHtml(m.cta[0])}</a></td></tr></table>
<p style="margin:0 0 16px;font:700 16px/1.5 ${TXT};color:${C.ink}">Leïssa<br><span style="font-weight:400">Maison Aria</span></p></td></tr>
<tr><td style="background:${C.deep};padding:18px 28px"><p style="margin:0 0 6px;font:400 13px/1.5 ${TXT};color:${C.dim}">Tu reçois cette série de 3 e-mails parce que tu l'as demandée. <a href="${escHtml(stop)}" style="color:${C.cream}">Me désinscrire</a></p><p style="margin:0;font:400 11px/1.5 ${TXT};color:${C.dim}">${escHtml(LEGAL_FOOTER)}</p></td></tr>
</table></td></tr></table></body></html>`;
  return { to: l.email, subject: m.subject, text, html, headers: { "List-Unsubscribe": `<${stop}>` } };
}
