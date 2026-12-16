import { json, loadLearners } from "../lib/galeries.mjs";
import { stripe, stripeReady } from "../lib/stripe.mjs";
import { isPaidAcademy, loginLink } from "../lib/academy-order.mjs";

// Page « merci » : GET ?session_id=cs_… → le code d'accès dès que le webhook a traité le paiement.
// Le numéro de session (long et imprévisible) sert de jeton : il ne donne accès qu'à cette commande.
export default async req => {
  const id = new URL(req.url).searchParams.get("session_id") || "";
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(id)) return json({ error: "Commande introuvable" }, 400);
  if (!stripeReady()) return json({ error: "Paiement en ligne non activé" }, 503);
  let s;
  try { s = await stripe().checkout.sessions.retrieve(id); }
  catch { return json({ error: "Commande introuvable" }, 404); }
  if (!isPaidAcademy(s)) return json({ status: "pending" });
  const l = (await loadLearners()).find(x => x.stripe === s.id);
  if (!l) return json({ status: "processing" });
  return json({ status: "ready", name: l.name, email: l.email, code: l.code, link: loginLink(l), mailed: !!l.mailed, value: (s.amount_total || 0) / 100 });
};
export const config = { path: "/api/order-status" };
