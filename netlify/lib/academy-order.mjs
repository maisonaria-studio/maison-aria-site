import { loadLearners, saveLearners, newCode } from "./galeries.mjs";
import { ACADEMY, SITE, LEGAL_FOOTER, euros } from "./stripe.mjs";
import { escHtml } from "./mail.mjs";

// Une session Stripe payée et qui concerne bien Aria Academy
export const isPaidAcademy = s => s?.object === "checkout.session" && s.payment_status === "paid" && s.metadata?.produit === ACADEMY.id;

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

// E-mail envoyé à l'élève : identifiants + confirmation de commande (support durable, art. L221-13 du Code de la consommation)
export function accessEmail(l, s) {
  const hi = firstName(l.name) ? `Bonjour ${firstName(l.name)},` : "Bonjour,";
  const date = new Date(l.paid?.at || Date.now()).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });
  const ref = String(s.payment_intent || s.id).slice(-10).toUpperCase();
  const amount = euros(s.amount_total ?? ACADEMY.priceCents);
  const link = loginLink(l);
  const subject = "Ton accès à Aria Academy";

  const text = `${hi}

Merci pour ton achat et bienvenue dans Aria Academy !

Tes identifiants
E-mail : ${l.email}
Code d'accès : ${l.code}

Accéder à ma formation : ${link}

Plus tard, connecte-toi sur ${SITE}/formation/ avec ton e-mail et ce code. Garde bien ce message.

Par où commencer ? Ouvre la leçon de bienvenue du module 1 : elle te montre comment suivre les leçons, télécharger les fiches, passer les quiz et rejoindre la communauté Discord.

Récapitulatif de ta commande
- ${ACADEMY.name} : ${amount} (TVA non applicable, article 293 B du CGI)
- Date : ${date} · Référence : ${ref}
- Tu as demandé l'accès immédiat à la formation et reconnu perdre ton droit de rétractation dès cet accès (article L221-28, 13° du Code de la consommation).
- Conditions générales de vente : ${SITE}/#cgv

Une question ? Réponds simplement à cet e-mail.

Leïssa
Maison Aria

${LEGAL_FOOTER}`;

  const p = 'style="margin:0 0 14px;font:15px/1.6 Arial,Helvetica,sans-serif;color:#16237A"';
  const html = `<!doctype html><html lang="fr"><body style="margin:0;padding:24px;background:#F4F1EA">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:14px;padding:28px">
<p style="margin:0 0 18px;font:700 13px Arial,Helvetica,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#0A22AE">Aria Academy · Maison Aria</p>
<p ${p}>${escHtml(hi)}</p>
<p ${p}>Merci pour ton achat et bienvenue dans <b>Aria Academy</b> !</p>
<div style="margin:0 0 18px;padding:16px 18px;background:#F4F1EA;border-radius:10px;font:15px/1.7 Arial,Helvetica,sans-serif;color:#16237A">
<b>Tes identifiants</b><br>E-mail : ${escHtml(l.email)}<br>Code d'accès : <b style="font-size:17px;letter-spacing:.04em">${escHtml(l.code)}</b></div>
<p style="margin:0 0 20px"><a href="${escHtml(link)}" style="display:inline-block;background:#0A22AE;color:#F4F1EA;text-decoration:none;font:700 15px Arial,Helvetica,sans-serif;padding:13px 22px;border-radius:999px">Accéder à ma formation ↗</a></p>
<p ${p}>Plus tard, connecte-toi sur <a href="${SITE}/formation/" style="color:#0A22AE">${SITE.replace(/^https?:\/\//, "")}/formation</a> avec ton e-mail et ce code. Garde bien ce message.</p>
<p ${p}><b>Par où commencer ?</b> Ouvre la leçon de bienvenue du module 1 : elle te montre comment suivre les leçons, télécharger les fiches, passer les quiz et rejoindre la communauté Discord.</p>
<p style="margin:22px 0 8px;font:700 14px Arial,Helvetica,sans-serif;color:#16237A">Récapitulatif de ta commande</p>
<ul style="margin:0 0 16px;padding-left:18px;font:14px/1.6 Arial,Helvetica,sans-serif;color:#16237A">
<li>${escHtml(ACADEMY.name)} : <b>${amount}</b> (TVA non applicable, article 293 B du CGI)</li>
<li>Date : ${date} · Référence : ${ref}</li>
<li>Tu as demandé l'accès immédiat à la formation et reconnu perdre ton droit de rétractation dès cet accès (article L221-28, 13° du Code de la consommation).</li>
<li><a href="${SITE}/#cgv" style="color:#0A22AE">Conditions générales de vente</a></li></ul>
<p ${p}>Une question ? Réponds simplement à cet e-mail.</p>
<p ${p}>Leïssa<br>Maison Aria</p>
<p style="margin:18px 0 0;font:12px/1.5 Arial,Helvetica,sans-serif;color:#6b7280">${escHtml(LEGAL_FOOTER)}</p>
</div></body></html>`;
  return { to: l.email, subject, text, html };
}

// Petit e-mail pour Leïssa à chaque vente
export function saleNotice(l, s) {
  const subject = `Nouvelle vente Aria Academy : ${l.name || l.email} (${euros(s.amount_total ?? ACADEMY.priceCents)})`;
  const text = `Nouvelle inscription payée en ligne.

Nom : ${l.name || "-"}
E-mail : ${l.email}
Code créé : ${l.code}
Montant : ${euros(s.amount_total ?? ACADEMY.priceCents)}
Session Stripe : ${s.id}
${s.invoice ? "Facture Stripe : " + s.invoice : ""}

L'élève a reçu son code par e-mail. Retrouve-le dans ton espace dédié, rubrique Formation.`;
  return { to: process.env.NOTIFY_EMAIL || process.env.GMAIL_USER, subject, text };
}
