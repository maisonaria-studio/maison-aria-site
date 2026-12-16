import { loadLearners } from "../lib/galeries.mjs";
import { leads, leadEmail, DELAYS } from "../lib/funnel.mjs";
import { sendMail, mailReady } from "../lib/mail.mjs";
import { checkouts } from "../lib/stripe.mjs";

// Toutes les heures en journée : envoie l'e-mail 2 (J+2) puis l'e-mail 3 (J+4) de la mini-série.
// Les personnes qui ont acheté entre-temps ne reçoivent plus rien.
const MAX = 12; // une fonction planifiée dispose de 30 secondes
export async function runSeries(now = Date.now()) {
  if (!mailReady()) return 0;
  const store = leads(), { blobs } = await store.list();
  const buyers = new Set((await loadLearners()).map(l => String(l.email || "").toLowerCase()));
  let n = 0;
  for (const { key } of blobs) {
    if (n >= MAX) break;
    const l = await store.get(key, { type: "json" });
    if (!l || l.stop || l.done || l.sent >= DELAYS.length) continue;
    if (buyers.has(l.email)) { await store.setJSON(key, { ...l, done: "achat" }); continue; }
    if (now - Date.parse(l.at) < DELAYS[l.sent] * 864e5) continue;
    try { await sendMail(leadEmail(l, l.sent)); n++; await store.setJSON(key, { ...l, sent: l.sent + 1 }); }
    catch (e) { console.error("série", e.message); break; } // Gmail indisponible : on reprend à l'heure suivante
  }
  return n;
}
// Durées annoncées dans la politique de confidentialité : inscrits effacés après 1 an,
// données techniques d'un paiement jamais terminé effacées après 30 jours
export async function purge(now = Date.now()) {
  const ls = leads(), cs = checkouts();
  for (const { key } of (await ls.list()).blobs) { const l = await ls.get(key, { type: "json" }); if (l && !l.stop && now - Date.parse(l.at) > 365 * 864e5) await ls.delete(key); }
  for (const { key } of (await cs.list()).blobs) {
    const r = await cs.get(key, { type: "json" });
    if (r?.track?.ads && now - Date.parse(r.at) > 29 * 864e5) { r.track = { ad: r.track.ad, campaign: r.track.campaign, source: r.track.source }; await cs.setJSON(key, r); }
  }
}
export default async () => { await runSeries(); if (new Date().getUTCHours() === 7) await purge(); return new Response("ok"); };
export const config = { schedule: "10 7-17 * * *" };
