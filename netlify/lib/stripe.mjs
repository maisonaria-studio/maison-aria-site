import crypto from "node:crypto";

// ---------- Vente en ligne d'Aria Academy (Stripe Checkout) ----------
// Variables Netlify : STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET (et, facultatif, ACADEMY_PRICE_CENTS)

export const SITE = (process.env.URL || "https://maisonaria-studio.com").replace(/\/$/, "");

export const ACADEMY = {
  id: "aria-academy",
  name: "Aria Academy · formation IA en ligne",
  description: "9 modules, 43 leçons, quiz, attestation et communauté Discord. Accès immédiat à l'espace élève.",
  priceCents: Number(process.env.ACADEMY_PRICE_CENTS || 9700),
};

export const LEGAL_FOOTER = "Leïssa Vedel, entrepreneur individuel (EI) · Maison Aria · SIRET 987 978 418 00034 · TVA non applicable, article 293 B du CGI";

export const euros = cents => (cents / 100).toFixed(2).replace(".", ",") + " €";
export const stripeReady = () => !!process.env.STRIPE_SECRET_KEY;

// Encode un objet imbriqué au format attendu par l'API Stripe : line_items[0][price_data][currency]=eur
export function formEncode(obj, prefix = "", out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object") formEncode(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

export async function stripeApi(path, { method = "POST", params } = {}) {
  const headers = { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` };
  let url = `https://api.stripe.com/v1/${path}`, body;
  if (params && method === "GET") url += "?" + formEncode(params);
  else if (params) { body = formEncode(params); headers["Content-Type"] = "application/x-www-form-urlencoded"; }
  const r = await fetch(url, { method, headers, body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || `Stripe a répondu ${r.status}`);
  return j;
}

// Paramètres de la page de paiement Stripe pour un achat d'Aria Academy
export function checkoutParams({ name, email, consent }) {
  const meta = { produit: ACADEMY.id, nom: name, consentement: consent };
  return {
    mode: "payment",
    locale: "fr",
    customer_email: email,
    line_items: [{
      quantity: 1,
      price_data: { currency: "eur", unit_amount: ACADEMY.priceCents, product_data: { name: ACADEMY.name, description: ACADEMY.description } },
    }],
    metadata: meta,
    payment_intent_data: { description: ACADEMY.name, metadata: meta },
    invoice_creation: { enabled: true, invoice_data: { description: ACADEMY.name, footer: LEGAL_FOOTER, metadata: meta } },
    allow_promotion_codes: true,
    success_url: `${SITE}/aria-academy/merci/?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${SITE}/?acces=1#cat-formations-ia`,
  };
}

// Vérifie la signature envoyée par Stripe dans l'en-tête « Stripe-Signature » (t=…,v1=…)
export function verifyStripeSignature(payload, header, secret, toleranceSec = 300, now = Date.now()) {
  if (!header || !secret) return false;
  let t = null; const sigs = [];
  for (const part of String(header).split(",")) {
    const [k, v] = part.split("=");
    if (k === "t") t = v; else if (k === "v1" && v) sigs.push(v);
  }
  if (!t || !sigs.length) return false;
  if (Math.abs(now / 1000 - Number(t)) > toleranceSec) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${t}.${payload}`, "utf8").digest("hex");
  const a = Buffer.from(expected, "hex");
  return sigs.some(s => { const b = Buffer.from(s, "hex"); return b.length === a.length && crypto.timingSafeEqual(a, b); });
}
