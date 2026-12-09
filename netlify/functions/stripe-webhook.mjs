import { stripe } from "../lib/stripe.mjs";
import { isPaidAcademy, matchesAcademyPrice, fulfillSession, markMailed, accessEmail, saleNotice, failedNotice, giftAttachment } from "../lib/academy-order.mjs";
import { sendMail, mailReady } from "../lib/mail.mjs";

// Stripe appelle cette adresse après chaque paiement : création du code d'accès + e-mail à l'élève.
// En cas d'erreur, on répond 500 : Stripe renvoie l'événement plus tard (sans jamais créer de doublon).
const ok = (msg = "ok") => new Response(msg, { status: 200 });
const FULFILL = ["checkout.session.completed", "checkout.session.async_payment_succeeded"];

export default async req => {
  if (req.method !== "POST") return new Response("Méthode non autorisée", { status: 405 });
  const payload = await req.text();
  let event;
  try { event = stripe().webhooks.constructEvent(payload, req.headers.get("stripe-signature") || "", process.env.STRIPE_WEBHOOK_SECRET || ""); }
  catch { return new Response("Signature invalide", { status: 400 }); }

  if (event.type === "checkout.session.async_payment_failed") {
    const s = event.data.object;
    if (s?.metadata?.produit === "aria-academy" && mailReady()) { try { await sendMail(failedNotice(s)); } catch (e) { console.error("notification échec", e.message); } }
    return ok("échec signalé");
  }
  if (!FULFILL.includes(event.type)) return ok("ignoré");

  try {
    // On relit la session chez Stripe (état à jour, lignes de commande) plutôt que de se fier au contenu de l'événement
    const s = await stripe().checkout.sessions.retrieve(event.data.object.id, { expand: ["line_items"] });
    if (!isPaidAcademy(s)) return ok("ignoré");
    if (!matchesAcademyPrice(s)) { console.error("stripe-webhook : session sans le prix Aria Academy", s.id); return ok("refusé"); }

    const { learner, learners } = await fulfillSession(s);
    if (learner.mailed) return ok("déjà traité");
    if (!mailReady()) throw new Error("GMAIL_USER ou GMAIL_APP_PASSWORD manquant");
    const gift = await giftAttachment();
    if (!gift) console.error("cadeau PDF injoignable : e-mail envoyé avec le lien seulement");
    await sendMail({ ...accessEmail(learner, s), attachments: gift ? [gift] : undefined });
    await markMailed(learners, learner);
    try { await sendMail(saleNotice(learner, s)); } catch (e) { console.error("notification", e.message); }
    return ok();
  } catch (err) {
    console.error("stripe-webhook", event.data?.object?.id, err.message);
    return new Response("Erreur, à renvoyer", { status: 500 });
  }
};
export const config = { path: "/api/stripe-webhook" };
