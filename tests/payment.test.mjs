// Tests automatiques du paiement Aria Academy (Stripe et Gmail simulés) : cas limites.
// Lancer : npm install puis npm test
// Le parcours réel avec Stripe est vérifié à part (e2e_pay.py, sandbox Stripe).
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BlobsServer } from "@netlify/blobs/server";
import nodemailer from "nodemailer";

const ROOT = path.resolve(process.argv[2] || ".");
const PRICE = "price_TEST_ACADEMY";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "blobs-"));
const server = new BlobsServer({ directory: dir, token: "tok", port: 0 });
const { port } = await server.start();
process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({ apiURL: `http://localhost:${port}`, edgeURL: `http://localhost:${port}`, uncachedEdgeURL: `http://localhost:${port}`, siteID: "site", token: "tok", deployID: "d" })).toString("base64");
Object.assign(process.env, { STRIPE_SECRET_KEY: "rk_test_x", STRIPE_PRICE_ID: PRICE, STRIPE_WEBHOOK_SECRET: "whsec_test", GMAIL_USER: "maisonaria.contact@gmail.com", GMAIL_APP_PASSWORD: "abcd efgh ijkl mnop", URL: "https://maisonaria-studio.com" });

// Faux Gmail
const sent = []; let failNext = false, failAttach = false;
nodemailer.createTransport = () => ({ sendMail: async m => { if (failNext) { failNext = false; throw new Error("SMTP KO"); } sent.push(m); } });

// Faux Stripe (le SDK passe par fetch)
const calls = []; const sessions = {}; let created = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opt = {}) => {
  const u = String(url);
  if (u.endsWith("/formation/cadeau/Aria-Academy_Cadeau-50-prompts.pdf")) {
    if (failAttach) { failAttach = false; return new Response("absent", { status: 404 }); }
    return new Response(fs.readFileSync(path.join(ROOT, "public/formation/cadeau/Aria-Academy_Cadeau-50-prompts.pdf")));
  }
  if (u.startsWith("https://api.stripe.com/")) {
    const h = new Headers(opt.headers || {});
    calls.push({ url: u, method: opt.method, body: opt.body ? String(opt.body) : "", idem: h.get("idempotency-key"), version: h.get("stripe-version"), auth: h.get("authorization") });
    const j = (o, st = 200) => new Response(JSON.stringify(o), { status: st, headers: { "content-type": "application/json" } });
    if (opt.method === "POST" && u.includes("/v1/checkout/sessions")) { created++; return j({ id: "cs_test_new" + created, object: "checkout.session", url: "https://checkout.stripe.com/c/pay/cs_test_new" + created }); }
    const id = u.split("/v1/checkout/sessions/")[1]?.split("?")[0];
    return sessions[id] ? j(sessions[id]) : j({ error: { type: "invalid_request_error", message: "No such session" } }, 404);
  }
  return realFetch(url, opt);
};

const imp = p => import(path.join(ROOT, p));
const { checkoutParams, stripe } = await imp("netlify/lib/stripe.mjs");
const webhook = (await imp("netlify/functions/stripe-webhook.mjs")).default;
const checkout = (await imp("netlify/functions/checkout.mjs")).default;
const status = (await imp("netlify/functions/order-status.mjs")).default;
const { loadLearners, saveLearners } = await imp("netlify/lib/galeries.mjs");

const sign = payload => stripe().webhooks.generateTestHeaderString({ payload, secret: "whsec_test" });
const hook = (obj, opts = {}) => {
  const payload = JSON.stringify({ id: "evt_" + Math.random().toString(36).slice(2), object: "event", type: opts.type || "checkout.session.completed", data: { object: obj } });
  return webhook(new Request("https://x/api/stripe-webhook", { method: "POST", headers: { "stripe-signature": opts.sig || sign(payload) }, body: payload }));
};
const session = (id, email, extra = {}) => ({
  object: "checkout.session", id, status: "complete", payment_status: "paid", amount_total: 9700, currency: "eur", created: Math.floor(Date.now() / 1000),
  payment_intent: "pi_3Abc123XYZ987", customer_email: email, customer_details: { email, name: "Carte Nom" },
  metadata: { produit: "aria-academy", nom: "Julie Martin", consentement: "CGV acceptées ; accès immédiat…" },
  line_items: { object: "list", data: [{ price: { id: PRICE }, quantity: 1 }] }, ...extra,
});
// Stripe connaît la session ; l'événement peut n'en transporter qu'une copie partielle
const pay = (id, email, extra = {}) => { sessions[id] = session(id, email, extra); return hook({ object: "checkout.session", id }); };
const REQ = "8f3c2a10-4b5d-4e6f-9a7b-1c2d3e4f5a6b";

// 1. Paramètres de paiement
{
  const p = checkoutParams({ name: "Julie", email: "j@x.fr", consent: "ok", requestId: REQ });
  assert.deepEqual(p.line_items, [{ price: PRICE, quantity: 1 }]);
  assert.equal(p.mode, "payment"); assert.equal(p.metadata.produit, "aria-academy"); assert.equal(p.invoice_creation.enabled, true);
  assert.match(p.invoice_creation.invoice_data.footer, /293 B/); assert.match(p.integration_identifier, /^aria-academy-checkout-[a-z]{8}$/);
  assert.equal(p.payment_method_types, undefined, "moyens de paiement dynamiques");
  assert.deepEqual(p.adaptive_pricing, { enabled: false }, "prix en euros uniquement");
  assert.equal(p.success_url, "https://maisonaria-studio.com/aria-academy/merci/?session_id={CHECKOUT_SESSION_ID}");
  console.log("✓ paramètres de la session (prix Stripe, facture, étiquette, moyens de paiement dynamiques)");
}
// 2. /api/checkout : validation, idempotence, version d'API
{
  const post = b => checkout(new Request("https://x/api/checkout", { method: "POST", body: JSON.stringify(b) }));
  assert.equal((await post({ name: "Julie", email: "j@x.fr", cgv: true, immediat: true })).status, 400, "requestId obligatoire");
  assert.equal((await post({ name: "Julie", email: "j@x.fr", cgv: true, requestId: REQ })).status, 400, "renonciation obligatoire");
  const r1 = await post({ name: "Julie Martin", email: "Julie@X.fr ", cgv: true, immediat: true, requestId: REQ });
  assert.equal(r1.status, 200); const u1 = (await r1.json()).url;
  const c1 = calls.at(-1); const consent1 = new URLSearchParams(c1.body).get("metadata[consentement]");
  assert.equal(c1.idem, "aria-academy-checkout-" + REQ); assert.equal(c1.version, "2026-11-18.endive"); assert.equal(c1.auth, "Bearer rk_test_x");
  assert.equal(new URLSearchParams(c1.body).get("customer_email"), "julie@x.fr");
  // Double clic : mêmes paramètres (consentement compris) et même clé d'idempotence
  await new Promise(r => setTimeout(r, 15));
  await post({ name: "Julie Martin", email: "julie@x.fr", cgv: true, immediat: true, requestId: REQ });
  const c2 = calls.at(-1);
  assert.equal(c2.idem, c1.idem); assert.equal(new URLSearchParams(c2.body).get("metadata[consentement]"), consent1);
  assert.equal((await post({ name: "Autre", email: "julie@x.fr", cgv: true, immediat: true, requestId: REQ })).status, 409, "même tentative, autres infos");
  assert.ok(u1.startsWith("https://checkout.stripe.com/"));
  const key = process.env.STRIPE_PRICE_ID; delete process.env.STRIPE_PRICE_ID;
  const r = await post({ name: "a", email: "a@b.fr", cgv: true, immediat: true, requestId: REQ });
  assert.equal(r.status, 503); assert.equal((await r.json()).fallback, true, "repli virement si Stripe pas configuré");
  process.env.STRIPE_PRICE_ID = key;
  console.log("✓ /api/checkout (validation, idempotence au double clic, version d'API, repli virement)");
}
// 3. Webhook : signature, relecture chez Stripe, création unique, e-mails
{
  await saveLearners([{ code: "ARIA-OLD1-OLD1", email: "ancien@x.fr", name: "Ancien", active: false, expires: "2026-01-01", done: ["a1l0"] }]);
  assert.equal((await hook({ id: "cs_test_A" }, { sig: "t=1,v1=00" })).status, 400, "signature refusée");
  // L'événement dit « payé » mais Stripe dit « non payé » : on croit Stripe
  sessions.cs_test_A = session("cs_test_A", "Julie@X.fr", { payment_status: "unpaid", status: "complete" });
  assert.equal(await (await hook({ object: "checkout.session", id: "cs_test_A", payment_status: "paid" })).text(), "ignoré");
  assert.equal(await (await pay("cs_test_W", "w@x.fr", { line_items: { data: [{ price: { id: "price_AUTRE" }, quantity: 1 }] } })).text(), "refusé", "autre prix");
  assert.equal(await (await pay("cs_test_X", "x@x.fr", { metadata: { produit: "autre" } })).text(), "ignoré", "autre produit");
  const r = await pay("cs_test_A", "Julie@X.fr");
  assert.equal(r.status, 200);
  const j = (await loadLearners()).find(x => x.email === "julie@x.fr");
  assert.ok(j && /^ARIA-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(j.code) && j.active && j.mailed && j.stripe === "cs_test_A");
  assert.equal(sent.length, 2);
  assert.equal(sent[0].subject, "Ton accès à vie à Aria Academy + ton cadeau");
  assert.equal(sent[0].attachments?.[0]?.filename, "Aria-Academy_Cadeau-50-prompts.pdf");
  assert.ok(sent[0].text.includes(j.code) && sent[0].text.includes("97,00 €") && sent[0].text.includes("L221-28"));
  assert.match(sent[1].subject, /Nouvelle vente/);
  assert.equal(await (await hook({ object: "checkout.session", id: "cs_test_A" })).text(), "déjà traité");
  assert.equal(sent.length, 2); assert.equal((await loadLearners()).filter(x => x.email === "julie@x.fr").length, 1);
  console.log("✓ webhook : signature, relecture chez Stripe, contrôle du prix, 1 accès + 2 e-mails, aucun doublon");
}
// 4. Code promo à 100 % : accès accordé
{
  const r = await pay("cs_test_F", "free@x.fr", { payment_status: "no_payment_required", amount_total: 0 });
  assert.equal(r.status, 200); assert.ok((await loadLearners()).some(x => x.email === "free@x.fr"));
  console.log("✓ code promo à 100 % : accès créé");
}
// 5. Panne Gmail puis nouvel essai de Stripe ; cadeau injoignable
{
  failNext = true;
  assert.equal((await pay("cs_test_B", "paul@x.fr")).status, 500, "Stripe réessaiera");
  const code = (await loadLearners()).find(x => x.email === "paul@x.fr").code;
  assert.equal((await hook({ object: "checkout.session", id: "cs_test_B" })).status, 200);
  const p = (await loadLearners()).find(x => x.email === "paul@x.fr"); assert.ok(p.mailed); assert.equal(p.code, code);
  assert.equal(sent.filter(m => m.to === "paul@x.fr").length, 1);
  failAttach = true;
  await pay("cs_test_D", "lea@x.fr");
  const m = sent.find(x => x.to === "lea@x.fr"); assert.ok(m && !m.attachments && m.text.includes("Aria-Academy_Cadeau-50-prompts.pdf"));
  console.log("✓ panne d'e-mail : réessai, même code, un seul e-mail ; cadeau injoignable : lien seul");
}
// 6. Ancien élève qui rachète
{
  await pay("cs_test_C", "ancien@x.fr");
  const a = (await loadLearners()).find(x => x.email === "ancien@x.fr");
  assert.equal(a.code, "ARIA-OLD1-OLD1"); assert.equal(a.active, true); assert.equal(a.expires, ""); assert.deepEqual(a.done, ["a1l0"]);
  console.log("✓ ancien élève : accès réactivé avec son code et sa progression");
}
// 7. Paiement différé échoué : Leïssa prévenue, aucun accès
{
  const before = (await loadLearners()).length, n = sent.length;
  const r = await hook(session("cs_test_E", "echec@x.fr", { payment_status: "unpaid" }), { type: "checkout.session.async_payment_failed" });
  assert.equal(r.status, 200); assert.equal((await loadLearners()).length, before);
  assert.match(sent.at(-1).subject, /échoué/); assert.equal(sent.length, n + 1);
  console.log("✓ paiement différé échoué : notification, aucun accès");
}
// 8. Page merci et espace élève
{
  sessions.cs_test_Z = session("cs_test_Z", "z@x.fr", { payment_status: "unpaid" });
  sessions.cs_test_Y = session("cs_test_Y", "y@x.fr");
  const get = async id => (await status(new Request("https://x/api/order-status?session_id=" + id))).json();
  const a = await get("cs_test_A"); assert.equal(a.status, "ready"); assert.match(a.link, /\/formation\/#email=/);
  assert.equal((await get("cs_test_Z")).status, "pending"); assert.equal((await get("cs_test_Y")).status, "processing");
  assert.equal((await status(new Request("https://x/api/order-status?session_id=../../etc"))).status, 400);
  const course = (await imp("netlify/functions/course.mjs")).default;
  const j = (await loadLearners()).find(x => x.email === "julie@x.fr");
  const d = await (await course(new Request("https://x/api/course", { method: "POST", body: JSON.stringify({ email: "JULIE@x.fr", code: j.code.toLowerCase() }) }))).json();
  assert.ok(d.course.modules.flatMap(m => m.lessons).find(l => l.id === "a1l0").resources.some(r => r.url.includes("Cadeau-50-prompts")));
  console.log("✓ page merci (prêt, en attente, en cours, id invalide) ; espace élève avec le cadeau");
}
await server.stop();
console.log("\nTous les tests sont passés.");
