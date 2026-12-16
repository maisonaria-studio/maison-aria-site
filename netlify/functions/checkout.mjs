import { json } from "../lib/galeries.mjs";
import { stripe, stripeReady, checkoutParams, checkouts } from "../lib/stripe.mjs";
import { readTrack } from "../lib/meta.mjs";
import { addHit } from "../lib/funnel.mjs";

// Achat d'Aria Academy : POST { name, email, cgv: true, immediat: true, requestId, tunnel?, track? } → { url } de la page de paiement Stripe
// requestId est tiré au hasard par le navigateur à l'ouverture du formulaire : un double clic ou un nouvel essai
// réutilise la même tentative (mêmes paramètres, même clé d'idempotence), donc la même page de paiement.
export default async req => {
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);
  if (!stripeReady()) return json({ error: "Le paiement en ligne n'est pas encore activé.", fallback: true }, 503);
  const b = await req.json().catch(() => ({}));
  const name = String(b.name || "").trim().slice(0, 120);
  const email = String(b.email || "").trim().toLowerCase().slice(0, 160);
  const requestId = String(b.requestId || "");
  if (!/^[A-Za-z0-9-]{16,64}$/.test(requestId)) return json({ error: "Recharge la page et réessaie." }, 400);
  if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Merci d'indiquer ton nom et une adresse e-mail valide." }, 400);
  if (b.cgv !== true) return json({ error: "Merci d'accepter les conditions générales de vente." }, 400);
  if (b.immediat !== true) return json({ error: "Merci de confirmer que tu demandes l'accès immédiat à la formation." }, 400);

  try {
    // 1. On enregistre la tentative avant d'appeler Stripe (le consentement est horodaté une seule fois)
    const store = checkouts();
    let rec = await store.get(requestId, { type: "json" });
    if (!rec) {
      rec = { name, email, consent: `CGV acceptées ; accès immédiat demandé avec renonciation au droit de rétractation (art. L221-28 13° C. conso) le ${new Date().toISOString()}`, at: new Date().toISOString(), tunnel: b.tunnel === true, track: readTrack(b, req) };
      await store.setJSON(requestId, rec);
      if (rec.tunnel) { try { await addHit("paiement", rec.track.ad || rec.track.source); } catch (e) { console.error("hit", e.message); } }
    } else if (rec.name !== name || rec.email !== email) {
      return json({ error: "Tes informations ont changé : recharge la page et réessaie." }, 409);
    }
    // 2. Même tentative = mêmes paramètres + même clé d'idempotence → Stripe renvoie la même session
    const s = await stripe().checkout.sessions.create(
      checkoutParams({ name: rec.name, email: rec.email, consent: rec.consent, requestId, track: rec.track, tunnel: rec.tunnel }),
      { idempotencyKey: `aria-academy-checkout-${requestId}` }
    );
    if (rec.session !== s.id) { rec.session = s.id; await store.setJSON(requestId, rec); }
    return json({ url: s.url });
  } catch (err) {
    console.error("checkout", err.type || "", err.message);
    return json({ error: "Le paiement n'a pas pu démarrer. Réessaie dans un instant ou écris à Maison Aria." }, 502);
  }
};
export const config = { path: "/api/checkout" };
