import crypto from "node:crypto";
import { json } from "../lib/galeries.mjs";
import { leads, leadKey, leadEmail, addHit, adName } from "../lib/funnel.mjs";
import { sendMail, mailReady } from "../lib/mail.mjs";

// Inscription à la mini-série : POST { email, first, site (piège à robots), ad }
export default async req => {
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);
  const b = await req.json().catch(() => ({}));
  if (b.site) return json({ ok: true }); // champ invisible rempli : robot
  const email = String(b.email || "").trim().toLowerCase().slice(0, 160);
  const first = String(b.first || "").replace(/[<>\r\n]/g, "").trim().slice(0, 40);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Vérifie ton adresse e-mail." }, 400);
  if (!mailReady()) return json({ error: "L'envoi est indisponible pour le moment. Réessaie plus tard." }, 503);

  const store = leads(), key = leadKey(email);
  const old = await store.get(key, { type: "json" });
  if (old && !old.stop) return json({ ok: true, already: true }); // déjà inscrit : jamais deux fois la même série
  const lead = { key, email, first, token: crypto.randomBytes(16).toString("hex"), at: new Date().toISOString(), sent: 0, ad: adName(b.ad),
    consent: "Série de 3 e-mails demandée sur /formation-ia/, le dernier présentant Aria Academy" };
  try {
    await sendMail(leadEmail(lead, 0));
    lead.sent = 1;
    await store.setJSON(key, lead);
  } catch (e) { console.error("lead", e.message); return json({ error: "L'e-mail n'est pas parti. Réessaie dans un instant." }, 502); }
  try { await addHit("email", lead.ad); } catch (e) { console.error("hit", e.message); }
  return json({ ok: true });
};
export const config = { path: "/api/lead" };
