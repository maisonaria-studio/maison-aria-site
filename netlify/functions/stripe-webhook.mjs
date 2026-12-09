import { verifyStripeSignature } from "../lib/stripe.mjs";
import { isPaidAcademy, fulfillSession, markMailed, accessEmail, saleNotice, giftAttachment } from "../lib/academy-order.mjs";
import { sendMail, mailReady } from "../lib/mail.mjs";

// Stripe appelle cette adresse après chaque paiement : création du code d'accès + e-mail à l'élève.
// En cas d'erreur, on répond 500 : Stripe renvoie l'événement plus tard (sans jamais créer de doublon).
const ok = (msg = "ok") => new Response(msg, { status: 200 });

export default async req => {
  if (req.method !== "POST") return new Response("Méthode non autorisée", { status: 405 });
  const payload = await req.text();
  if (!verifyStripeSignature(payload, req.headers.get("stripe-signature"), process.env.STRIPE_WEBHOOK_SECRET)) {
    return new Response("Signature invalide", { status: 400 });
  }
  let event;
  try { event = JSON.parse(payload); } catch { return new Response("JSON invalide", { status: 400 }); }
  if (!["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(event.type)) return ok("ignoré");
  const s = event.data?.object;
  if (!isPaidAcademy(s)) return ok("ignoré");

  try {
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
    console.error("stripe-webhook", s.id, err.message);
    return new Response("Erreur, à renvoyer", { status: 500 });
  }
};
export const config = { path: "/api/stripe-webhook" };
