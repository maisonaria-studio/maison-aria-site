import { json } from "../lib/galeries.mjs";
import { stripeApi, stripeReady, checkoutParams } from "../lib/stripe.mjs";

// Achat d'Aria Academy : POST { name, email, cgv: true, immediat: true } → { url } de la page de paiement Stripe
export default async req => {
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);
  if (!stripeReady()) return json({ error: "Le paiement en ligne n'est pas encore activé.", fallback: true }, 503);
  const b = await req.json().catch(() => ({}));
  const name = String(b.name || "").trim().slice(0, 120);
  const email = String(b.email || "").trim().toLowerCase().slice(0, 160);
  if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Merci d'indiquer ton nom et une adresse e-mail valide." }, 400);
  if (b.cgv !== true) return json({ error: "Merci d'accepter les conditions générales de vente." }, 400);
  if (b.immediat !== true) return json({ error: "Merci de confirmer que tu demandes l'accès immédiat à la formation." }, 400);
  const consent = `CGV acceptées ; accès immédiat demandé avec renonciation au droit de rétractation (art. L221-28 13° C. conso) le ${new Date().toISOString()}`;
  try {
    const s = await stripeApi("checkout/sessions", { params: checkoutParams({ name, email, consent }) });
    return json({ url: s.url });
  } catch (err) {
    console.error("checkout", err.message);
    return json({ error: "Le paiement n'a pas pu démarrer. Réessaie dans un instant ou écris à Maison Aria." }, 502);
  }
};
export const config = { path: "/api/checkout" };
