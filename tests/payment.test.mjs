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
const calls = []; const metaCalls = []; const sessions = {}; let created = 0;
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
  if (u.startsWith("https://graph.facebook.com/")) { metaCalls.push({ url: u, body: JSON.parse(opt.body) }); return new Response("{}"); }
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
// Tunnel : origine de la vente, compteur, Meta seulement avec l'accord, mini-série e-mail
{
  const lead = (await imp("netlify/functions/lead.mjs")).default, stopFn = (await imp("netlify/functions/lead-stop.mjs")).default, hit = (await imp("netlify/functions/hit.mjs")).default;
  const { runSeries, purge } = await imp("netlify/functions/lead-emails.mjs");
  const { funnelStats, leads, leadKey } = await imp("netlify/lib/funnel.mjs");
  const { checkouts } = await imp("netlify/lib/stripe.mjs");
  const H = { "user-agent": "Test/1.0", "x-nf-client-connection-ip": "203.0.113.9" };
  const buy = (requestId, track) => checkout(new Request("https://x/api/checkout", { method: "POST", headers: H, body: JSON.stringify({ name: "Nina", email: "nina@x.fr", cgv: true, immediat: true, requestId, tunnel: true, track }) }));
  const TR = { ad: "Réel Devis", campaign: "academy", source: "instagram", ads: true, fbp: "fb.1.1700000000000.123456", fbc: "fb.1.1700000000000.AbC-d_1" };
  const paid = (id, req) => pay(id, id.toLowerCase() + "@x.fr", { metadata: { produit: "aria-academy", nom: "Nina", demande: req, pub: "Réel Devis", source: "instagram" } });

  // Pixel par défaut = celui du compte publicitaire ; META_PIXEL_ID="off" le coupe
  const { pixelId } = await imp("netlify/lib/meta.mjs");
  assert.equal(pixelId(), "2259671104958940");
  process.env.META_PIXEL_ID = "off"; assert.equal(pixelId(), null);
  // Pixel coupé : aucune donnée Meta gardée, même si le navigateur en envoie
  assert.equal((await buy("tunnel-0000-0000-0001", TR)).status, 200);
  const p1 = new URLSearchParams(calls.at(-1).body);
  assert.equal(p1.get("metadata[pub]"), "Réel Devis"); assert.equal(p1.get("cancel_url"), "https://maisonaria-studio.com/formation-ia/?utm_content=R%C3%A9el%20Devis#acheter");
  assert.equal((await checkouts().get("tunnel-0000-0000-0001", { type: "json" })).track.ads, undefined);
  await paid("cs_test_T1", "tunnel-0000-0000-0001"); assert.equal(metaCalls.length, 0);

  // Pixel configuré, accord refusé : rien ne part chez Meta
  Object.assign(process.env, { META_PIXEL_ID: "1234567890123456", META_CAPI_TOKEN: "tok" });
  await buy("tunnel-0000-0000-0002", { ...TR, ads: false }); await paid("cs_test_T2", "tunnel-0000-0000-0002"); assert.equal(metaCalls.length, 0);

  // Accord donné : une vente, même numéro que le pixel, e-mail haché, données techniques effacées ensuite
  await buy("tunnel-0000-0000-0003", TR); await paid("cs_test_T3", "tunnel-0000-0000-0003"); await paid("cs_test_T3", "tunnel-0000-0000-0003");
  assert.equal(metaCalls.length, 1);
  const ev = metaCalls[0].body.data[0];
  assert.equal(ev.event_name, "Purchase"); assert.equal(ev.event_id, "cs_test_T3"); assert.equal(ev.custom_data.value, 97); assert.match(ev.user_data.em[0], /^[a-f0-9]{64}$/); assert.equal(ev.user_data.fbc, TR.fbc);
  const left = await checkouts().get("tunnel-0000-0000-0003", { type: "json" });
  assert.deepEqual(Object.keys(left.track), ["ad", "campaign", "source"]);
  assert.match(sent.filter(m => /^Nouvelle vente/.test(m.subject)).at(-1).text, /Origine : instagram \/ Réel Devis/);

  await hit(new Request("https://x/api/hit", { method: "POST", body: JSON.stringify({ s: "vue", c: "Réel Devis" }) }));
  await hit(new Request("https://x/api/hit", { method: "POST", body: JSON.stringify({ s: "vente", c: "triche" }) }));
  const row = (await funnelStats(7)).find(r => r.ad === "reel-devis");
  assert.deepEqual({ vue: row.vue, paiement: row.paiement, vente: row.vente, ca: row.ca }, { vue: 1, paiement: 3, vente: 3, ca: 291 });
  assert.ok(!(await funnelStats(7)).some(r => r.ad === "triche"), "une vente ne peut pas être déclarée par le navigateur");
  console.log("✓ tunnel : origine de la vente, compteur par pub, Meta uniquement avec accord, effacement");

  const sub = b => lead(new Request("https://x/api/lead", { method: "POST", body: JSON.stringify(b) }));
  const n0 = sent.length;
  assert.equal((await sub({ email: "pas-un-mail" })).status, 400);
  await sub({ email: "robot@x.fr", site: "http://spam" }); assert.equal(sent.length, n0, "robot ignoré");
  await sub({ email: "Hugo@x.fr", ad: "Réel Devis" }); await sub({ email: "hugo@x.fr" }); assert.equal(sent.length, n0 + 1, "jamais deux inscriptions");
  assert.match(sent.at(-1).headers["List-Unsubscribe"], /lead-stop/); assert.match(sent.at(-1).text, /1\. Répondre à une demande de devis/);
  await sub({ email: "cs_test_t1@x.fr" }); await sub({ email: "stop@x.fr" });
  const n1 = sent.length, D = 864e5;
  assert.equal(await runSeries(Date.now() + D), 0, "rien avant J+2");
  const l = await leads().get(leadKey("stop@x.fr"), { type: "json" });
  await stopFn(new Request(`https://x/api/lead-stop?c=${l.key}&t=mauvais`)); assert.ok(!(await leads().get(l.key, { type: "json" })).stop);
  await stopFn(new Request(`https://x/api/lead-stop?c=${l.key}&t=${l.token}`));
  const gone = await leads().get(l.key, { type: "json" }); assert.equal(gone.stop, true); assert.equal(gone.email, undefined);
  assert.equal(await runSeries(Date.now() + 2.1 * D), 1, "Hugo seulement : ni l'acheteur, ni la personne désinscrite");
  assert.equal(sent.at(-1).to, "hugo@x.fr"); assert.equal(await runSeries(Date.now() + 2.2 * D), 0);
  assert.equal(await runSeries(Date.now() + 4.1 * D), 1); assert.equal(await runSeries(Date.now() + 9 * D), 0, "3 e-mails, pas un de plus");
  assert.equal(sent.length, n1 + 2);
  await purge(Date.now() + 366 * D); assert.equal(await leads().get(leadKey("hugo@x.fr"), { type: "json" }), null); assert.equal((await leads().get(l.key, { type: "json" })).stop, true);
  console.log("✓ mini-série : 3 e-mails, désinscription, acheteurs exclus, effacement après un an");
}
// Avis des élèves : seulement avec un code valide, relus avant publication, mention « accès offert » automatique
{
  const avisFn = (await imp("netlify/functions/avis.mjs")).default, adminFn = (await imp("netlify/functions/admin.mjs")).default;
  process.env.ADMIN_PASSWORD = "mdp-test";
  const post = b => avisFn(new Request("https://x/api/avis", { method: "POST", body: JSON.stringify(b) })), pub = async () => (await avisFn(new Request("https://x/api/avis"))).json();
  const adm = b => adminFn(new Request("https://x/api/admin", { method: "POST", headers: { authorization: "Bearer mdp-test" }, body: JSON.stringify(b) }));
  const ls = await loadLearners();
  ls.push({ code: "ARIA-AAAA-1111", name: "Inès Roux", email: "ines@x.fr", created: "2026-12-01", active: true, done: [], paid: { amount: 9700 } }, { code: "ARIA-BBBB-2222", name: "Marc Petit", email: "marc@x.fr", created: "2026-12-05", active: true, done: [] });
  await saveLearners(ls);
  const ok = { email: "ines@x.fr", code: "aria aaaa 1111", prenom: "Inès", metier: "Fleuriste", note: 4, texte: "J'ai monté l'atelier devis en une matinée, il m'a manqué un exemple pour le mariage.", accord: true };
  assert.equal((await post({ ...ok, code: "ARIA-FAUX-0000" })).status, 401);
  for (const bad of [{ note: 6 }, { texte: "Top" }, { accord: false }, { prenom: " " }]) assert.equal((await post({ ...ok, ...bad })).status, 400);
  const avant = sent.length;
  assert.equal((await post(ok)).status, 200); assert.equal(sent.length, avant + 1); assert.match(sent.at(-1).subject, /4\/5 de Inès/);
  assert.equal((await pub()).n, 0); // pas en ligne avant relecture
  assert.equal((await adminFn(new Request("https://x/api/admin", { method: "POST", body: JSON.stringify({ action: "listAvis" }) }))).status, 401);
  let L = await (await adm({ action: "listAvis" })).json(); const id = L.avis[0].id;
  assert.equal(L.avis[0].offert, false); assert.ok(L.eleves.some(e => e.email === "marc@x.fr" && e.offert && e.lien.includes("/avis/#email=marc%40x.fr")));
  await adm({ action: "setAvis", id, statut: "publie" });
  let P = await pub(); assert.equal(P.n, 1); assert.equal(P.moyenne, 4); assert.equal(P.avis[0].achat, "2026-12-01"); assert.ok(!JSON.stringify(P).includes("ines@x.fr") && !JSON.stringify(P).includes("AAAA"));
  assert.equal((await post({ ...ok, note: 5 })).status, 200); assert.equal((await pub()).n, 0); // modifié : relu de nouveau, toujours un seul avis
  await adm({ action: "setAvis", id, statut: "publie" }); assert.equal((await pub()).n, 1);
  assert.equal((await adm({ action: "setAvis", id, statut: "refuse" })).status, 400); // refus sans raison impossible
  await adm({ action: "setAvis", id, statut: "refuse", motif: "Le texte cite un client par son nom." }); assert.equal(sent.at(-1).to, "ines@x.fr"); assert.match(sent.at(-1).text, /cite un client/); assert.equal((await pub()).n, 0);
  await adm({ action: "askAvis", code: "ARIA-BBBB-2222" }); assert.equal(sent.at(-1).to, "marc@x.fr"); assert.match(sent.at(-1).text, /ARIA-BBBB-2222/);
  await post({ ...ok, email: "marc@x.fr", code: "ARIA-BBBB-2222", prenom: "Marc", note: 2 }); L = await (await adm({ action: "listAvis" })).json(); const m = L.avis.find(a => a.prenom === "Marc"); assert.equal(m.offert, true);
  await adm({ action: "setAvis", id: m.id, statut: "publie" }); P = await pub(); assert.equal(P.avis[0].offert, true); assert.equal(P.moyenne, 2);
  await adm({ action: "setAvis", id: m.id, proche: true }); P = await pub(); assert.equal(P.n, 1); assert.equal(P.avis[0].proche, true); assert.equal(P.notes, 0); assert.equal(P.moyenne, null); // proche : affiché, hors moyenne
  await post({ ...ok, email: "marc@x.fr", code: "ARIA-BBBB-2222", prenom: "Marc", note: 3 }); await adm({ action: "setAvis", id: m.id, statut: "publie" }); assert.equal((await pub()).avis[0].proche, true); // modifié par son auteur : la mention reste
  // Anciens élèves : accès coupé ou fiche supprimée, ils donnent leur avis avec un lien personnel qui n'ouvre pas la formation
  const courseFn = (await imp("netlify/functions/course.mjs")).default;
  const l2 = await loadLearners(); l2.push({ code: "ARIA-CCCC-3333", name: "Léa Blanc", email: "lea@x.fr", created: "2026-11-20", active: false, done: [] }, { code: "ARIA-DDDD-4444", name: "Tom Vidal", email: "tom@x.fr", created: "2026-11-02", active: true, expires: "2026-12-01", done: [] }); await saveLearners(l2);
  assert.equal((await post({ ...ok, email: "lea@x.fr", code: "ARIA-CCCC-3333", prenom: "Léa" })).status, 200, "accès suspendu : avis possible");
  assert.equal((await post({ email: "tom@x.fr", code: "ARIA-DDDD-4444" })).status, 200, "accès expiré : avis possible");
  L = await (await adm({ action: "listAvis" })).json(); assert.ok(L.eleves.some(e => e.email === "tom@x.fr"));
  for (const bad of [{ email: "pas-un-mail" }, { name: " " }, { achat: "hier" }]) assert.equal((await adm({ action: "addAvisLien", lien: { name: "Nora Sy", email: "nora@x.fr", achat: "2026-11", offert: true, ...bad } })).status, 400);
  assert.equal((await adm({ action: "addAvisLien", lien: { name: "Inès Roux", email: "INES@x.fr", achat: "2026-12", offert: false } })).status, 400, "déjà dans la liste : pas de second avis");
  let N = await (await adm({ action: "addAvisLien", lien: { name: "Nora Sy", email: "Nora@x.fr", achat: "2026-11", offert: true } })).json(); const tk = N.eleve.lien.split("#lien=")[1];
  assert.ok(tk.length >= 16); assert.equal(N.eleve.offert, true); assert.ok(!N.eleve.lien.includes("nora"));
  assert.equal((await adm({ action: "addAvisLien", lien: { name: "Nora", email: "nora@x.fr", achat: "2026-11", offert: true } })).status, 400, "un seul lien par personne");
  assert.equal((await post({ lien: "x".repeat(16) })).status, 401); assert.equal((await post({ lien: "../../academy" })).status, 401);
  assert.equal((await (await post({ lien: tk })).json()).prenom, "Nora");
  assert.notEqual((await courseFn(new Request("https://x/api/course", { method: "POST", body: JSON.stringify({ action: "login", email: "nora@x.fr", code: tk }) }))).status, 200, "le lien n'ouvre pas la formation");
  await adm({ action: "askAvis", code: tk }); assert.equal(sent.at(-1).to, "nora@x.fr"); assert.match(sent.at(-1).text, /Tu as suivi Aria Academy/); assert.ok(sent.at(-1).text.includes(N.eleve.lien)); assert.ok(!/code personnel/.test(sent.at(-1).text));
  const { email: _e, code: _c, ...sans } = ok; assert.equal((await post({ ...sans, lien: tk, prenom: "Nora", note: 4 })).status, 200);
  L = await (await adm({ action: "listAvis" })).json(); const o = L.avis.find(x => x.prenom === "Nora"); assert.equal(o.offert, true); assert.equal(o.achat, "2026-11-01"); assert.ok(!L.eleves.some(e => e.email === "nora@x.fr"));
  await adm({ action: "setAvis", id: o.id, statut: "refuse", motif: "Le texte cite une autre personne." }); assert.equal(sent.at(-1).to, "nora@x.fr"); assert.ok(sent.at(-1).text.includes(N.eleve.lien));
  await adm({ action: "setAvis", id: o.id, statut: "publie" }); P = await pub(); assert.ok(P.avis.some(x => x.prenom === "Nora") && !JSON.stringify(P).includes(tk) && !JSON.stringify(P).includes("nora@x.fr"));
  await adm({ action: "deleteAvis", id: o.id }); assert.equal((await post({ lien: tk })).status, 401, "avis retiré : le lien et l'e-mail sont effacés aussi");
  N = await (await adm({ action: "addAvisLien", lien: { name: "Gaël", email: "gael@x.fr", achat: "2026-10", offert: false } })).json(); const tp = N.eleve.code;
  const { liens } = await imp("netlify/lib/avis.mjs"); const vieux = await liens().get(tp, { type: "json" }); vieux.cree = new Date(Date.now() - 91 * 864e5).toISOString(); await liens().setJSON(tp, vieux);
  assert.equal((await post({ lien: tp })).status, 401, "lien valable 90 jours"); await adm({ action: "listAvis" }); assert.equal(await liens().get(tp, { type: "json" }), null, "lien oublié : effacé");
  N = await (await adm({ action: "addAvisLien", lien: { name: "Zoé", email: "zoe@x.fr", achat: "2026-10", offert: false } })).json(); await adm({ action: "deleteAvisLien", code: N.eleve.code }); assert.equal((await post({ lien: N.eleve.code })).status, 401);
  console.log("✓ anciens élèves : lien d'avis personnel, sans accès à la formation, un seul avis, 90 jours, effaçable");
  console.log("✓ avis : code d'élève obligatoire, relecture, refus motivé, accès offert signalé, aucune donnée privée publiée");
}

await server.stop();
console.log("\nTous les tests sont passés.");
