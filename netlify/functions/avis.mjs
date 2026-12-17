import { json } from "../lib/galeries.mjs";
import { avis, avisKey, readAvis, publicAvis, findAuthor } from "../lib/avis.mjs";
import { sendMail, mailReady } from "../lib/mail.mjs";
import { SITE } from "../lib/stripe.mjs";

// GET  → avis publiés (page de vente)
// L'auteur s'identifie avec { email, code } ou { lien } (ancien élève)
// POST { email, code } → avis déjà écrit par l'élève
// POST { email, code, prenom, metier, note, texte, accord } → envoi, relu avant publication
export default async req => {
  if (req.method === "GET") return json(await publicAvis());
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);
  const b = await req.json().catch(() => ({}));
  const r = await findAuthor(b);
  if (r.error) return json({ error: r.error }, r.status);
  const store = avis(), key = avisKey(r.learner), old = await store.get(key, { type: "json" });
  if (b.texte === undefined) return json({ prenom: old?.prenom || String(r.learner.name || "").trim().split(/\s+/)[0] || "", avis: old ? { metier: old.metier, note: old.note, texte: old.texte, statut: old.statut } : null });
  const c = readAvis(b, r.learner, old);
  if (c.error) return json({ error: c.error }, 400);
  await store.setJSON(key, c.avis);
  if (mailReady()) {
    const a = c.avis;
    await sendMail({ to: process.env.GMAIL_USER, subject: `Nouvel avis à relire : ${a.note}/5 de ${a.prenom}`, text: `${a.prenom}${a.metier ? ", " + a.metier : ""} · ${a.note}/5${a.offert ? " · accès offert" : ""}${a.proche ? " · proche" : ""}\n\n${a.texte}\n\nÀ publier ou refuser dans les 7 jours : ${SITE}/admin/ (onglet Avis)` }).catch(e => console.error("E-mail avis", e?.message));
  }
  return json({ ok: true });
};
export const config = { path: "/api/avis" };
