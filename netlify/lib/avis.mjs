import { getStore } from "@netlify/blobs";
import crypto from "node:crypto";
import { SITE } from "./stripe.mjs";
import { escHtml } from "./mail.mjs";

// ---------- Avis des élèves ----------
// Un avis par élève, écrit avec son code d'accès, relu avant publication, affiché 3 ans au plus.
export const avis = () => getStore({ name: "academy-avis", consistency: "strong" });
export const avisKey = l => crypto.createHash("sha256").update(String(l.code)).digest("hex").slice(0, 24);
export const avisLink = l => `${SITE}/avis/#email=${encodeURIComponent(l.email)}&code=${encodeURIComponent(l.code)}`;
export const MAX_AGE = 3 * 365 * 864e5;
// Accès créé à la main ou commande à 0 € : la mention « accès offert » est obligatoire à côté de l'avis
export const isOffered = l => !(l.paid?.amount > 0);

const clean = (s, n) => String(s || "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

export function readAvis(b, l, old) {
  const a = { prenom: clean(b.prenom, 40), metier: clean(b.metier, 60), note: Math.round(Number(b.note)), texte: clean(b.texte, 800) };
  if (!a.prenom) return { error: "Indique ton prénom." };
  if (!(a.note >= 1 && a.note <= 5)) return { error: "Choisis une note de 1 à 5." };
  if (a.texte.length < 30) return { error: "Écris au moins une phrase : ce que tu as fait, ce qui a changé ou ce qui t'a manqué." };
  if (b.accord !== true) return { error: "Coche la case pour autoriser la publication." };
  const now = new Date().toISOString();
  return { avis: { id: avisKey(l), ...a, offert: old?.offert ?? isOffered(l), proche: old?.proche === true, achat: l.created || now.slice(0, 10), recu: old?.recu || now, maj: old ? now : null, publie: old?.publie || null, statut: "attente", motif: "" } };
}

export async function allAvis() {
  const s = avis(), { blobs } = await s.list();
  const rows = (await Promise.all(blobs.map(x => s.get(x.key, { type: "json" })))).filter(Boolean);
  return rows.sort((a, b) => String(b.publie || b.recu).localeCompare(String(a.publie || a.recu)));
}

// Ce que voit le public : uniquement les avis publiés, sans e-mail ni code
export async function publicAvis() {
  const rows = (await allAvis()).filter(a => a.statut === "publie" && Date.now() - new Date(a.publie) < MAX_AGE);
  // La moyenne ne compte pas les proches de Leïssa : leurs avis sont affichés, avec ce lien indiqué
  const n = rows.length, notes = rows.filter(a => !a.proche).map(a => a.note);
  return { n, notes: notes.length, moyenne: notes.length ? Math.round(notes.reduce((t, x) => t + x, 0) / notes.length * 10) / 10 : null, avis: rows.map(({ prenom, metier, note, texte, offert, proche, achat, publie, maj }) => ({ prenom, metier, note, texte, offert, proche: !!proche, achat, publie: publie.slice(0, 10), maj: maj && maj > publie ? maj.slice(0, 10) : null })) };
}

const page = (titre, corps) => `<div style="background:#F4F1EA;padding:28px 14px;font:16px/1.6 'Helvetica Neue',Arial,sans-serif;color:#071A8C"><div style="max-width:560px;margin:auto;background:#fff;border-radius:14px;padding:28px"><h1 style="font-size:24px;line-height:1.2;margin:0 0 16px">${titre}</h1>${corps}<p style="margin:24px 0 0">Leïssa<br>Maison Aria</p></div></div>`;
const first = n => String(n || "").trim().split(/\s+/)[0] || "";

export function askEmail(l) {
  const link = avisLink(l), p = first(l.name), hi = `Bonjour${p ? " " + p : ""},`;
  return { to: l.email, subject: "Ton avis sur Aria Academy, en 2 minutes",
    text: `${hi}\n\nTu as commencé Aria Academy et j'aimerais savoir ce que tu en penses, en bien comme en moins bien. Ton retour m'aide à améliorer les leçons, et il aide les prochains élèves à se décider.\n\nDonner mon avis : ${link}\n\nUne note, quelques phrases, et c'est fini. Je publie tous les avis sincères, même critiques.\n\nCe lien contient ton code personnel, ne le partage pas.\n\nLeïssa\nMaison Aria`,
    html: page("Qu'est-ce que tu en penses ?", `<p style="margin:0 0 14px">${escHtml(hi)}</p><p style="margin:0 0 14px">Tu as commencé Aria Academy et j'aimerais savoir ce que tu en penses, en bien comme en moins bien. Ton retour m'aide à améliorer les leçons, et il aide les prochains élèves à se décider.</p><p style="margin:22px 0"><a href="${escHtml(link)}" style="background:#0A22AE;color:#fff;text-decoration:none;font-weight:700;padding:14px 22px;border-radius:999px;display:inline-block">Donner mon avis</a></p><p style="margin:0 0 14px">Une note, quelques phrases, et c'est fini. Je publie tous les avis sincères, même critiques.</p><p style="margin:0;font-size:14px;color:#5A648F">Ce lien contient ton code personnel, ne le partage pas.</p>`) };
}
export function refusedEmail(l, motif) {
  const link = avisLink(l), p = first(l.name), hi = `Bonjour${p ? " " + p : ""},`;
  return { to: l.email, subject: "Ton avis sur Aria Academy n'a pas été publié",
    text: `${hi}\n\nMerci d'avoir pris le temps d'écrire. Je n'ai pas pu publier ton avis pour cette raison : ${motif}\n\nTu peux le modifier et le renvoyer ici : ${link}\n\nLeïssa\nMaison Aria`,
    html: page("Ton avis n'a pas été publié", `<p style="margin:0 0 14px">${escHtml(hi)}</p><p style="margin:0 0 14px">Merci d'avoir pris le temps d'écrire. Je n'ai pas pu publier ton avis pour cette raison :</p><p style="margin:0 0 14px"><b>${escHtml(motif)}</b></p><p style="margin:0">Tu peux le modifier et le renvoyer : <a href="${escHtml(link)}" style="color:#0A22AE">ouvrir mon avis</a>.</p>`) };
}
