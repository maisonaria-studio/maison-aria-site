import Stripe from "stripe";
import { getStore } from "@netlify/blobs";

// ---------- Vente en ligne d'Aria Academy (Stripe Checkout) ----------
// Variables Netlify :
//   STRIPE_SECRET_KEY      clé restreinte rk_… (Checkout Sessions : écriture ; Prices et Products : lecture)
//   STRIPE_WEBHOOK_SECRET  secret de signature whsec_… du webhook /api/stripe-webhook
//   STRIPE_PRICE_ID        prix « Aria Academy » créé dans Stripe (price_…)

export const API_VERSION = "2026-11-18.endive";
// Étiquette visible dans le tableau de bord Stripe pour suivre ce parcours de paiement
export const INTEGRATION_ID = "aria-academy-checkout-qzmtrvkd";

export const SITE = (process.env.URL || "https://maisonaria-studio.com").replace(/\/$/, "");

export const ACADEMY = {
  id: "aria-academy",
  name: "Aria Academy · formation IA en ligne",
  priceCents: Number(process.env.ACADEMY_PRICE_CENTS || 9700), // affichage et contrôle ; le prix facturé est celui de STRIPE_PRICE_ID
};

export const LEGAL_FOOTER = "Leïssa Vedel, entrepreneur individuel (EI) · Maison Aria · SIRET 987 978 418 00034 · TVA non applicable, article 293 B du CGI";

export const euros = cents => (cents / 100).toFixed(2).replace(".", ",") + " €";
export const stripeReady = () => !!(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_ID);

let client;
export function stripe() {
  if (!client) client = new Stripe(process.env.STRIPE_SECRET_KEY, {
    apiVersion: API_VERSION,
    httpClient: Stripe.createFetchHttpClient(),
    maxNetworkRetries: 2,
    appInfo: { name: "MaisonAria-AriaAcademy", url: "https://maisonaria-studio.com" }, // ASCII uniquement : ce nom part dans un en-tête HTTP
  });
  return client;
}

// Tentatives de paiement enregistrées AVANT l'appel à Stripe (même paramètres à chaque nouvel essai)
export const checkouts = () => getStore({ name: "academy-checkouts", consistency: "strong" });

// Paramètres de la page de paiement Stripe pour un achat d'Aria Academy
export function checkoutParams({ name, email, consent, requestId, track, tunnel }) {
  const meta = { produit: ACADEMY.id, nom: name, consentement: consent, demande: requestId };
  // Origine de la vente (nom de la pub, campagne), visible dans Stripe et dans l'e-mail de vente
  for (const [k, v] of [["pub", track?.ad], ["campagne", track?.campaign], ["source", track?.source]]) if (v) meta[k] = v;
  return {
    mode: "payment",
    ui_mode: "hosted_page",
    locale: "fr",
    customer_email: email,
    line_items: [{ price: process.env.STRIPE_PRICE_ID, quantity: 1 }],
    metadata: meta,
    payment_intent_data: { description: ACADEMY.name, metadata: meta },
    invoice_creation: { enabled: true, invoice_data: { description: ACADEMY.name, footer: LEGAL_FOOTER, metadata: meta } },
    allow_promotion_codes: true,
    adaptive_pricing: { enabled: false }, // prix toujours affiché et facturé en euros (CGV et factures en euros)
    integration_identifier: INTEGRATION_ID,
    success_url: `${SITE}/aria-academy/merci/?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: tunnel ? `${SITE}/formation-ia/${track?.ad ? `?utm_content=${encodeURIComponent(track.ad)}` : ""}#acheter` : `${SITE}/?acces=1#cat-formations-ia`,
  };
}
