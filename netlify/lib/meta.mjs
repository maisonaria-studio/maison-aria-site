import crypto from "node:crypto";
import { SITE } from "./stripe.mjs";

// ---------- Mesure des publicités Instagram (Meta) ----------
// Le pixel se charge seulement après l'accord donné dans le bandeau cookies. Variables Netlify :
//   META_PIXEL_ID     (facultatif) autre numéro d'ensemble de données ; par défaut, PIXEL_PAR_DEFAUT ci-dessous
//   META_CAPI_TOKEN   jeton d'accès de l'API Conversions, généré au même endroit
//   META_TEST_CODE    code de test (TEST12345), seulement pendant une vérification
// Rien ne part chez Meta sans l'accord donné dans le bandeau cookies.

// Pixel « Maison Aria · site web » (portefeuille Maison Aria | Visuals, relié au compte publicitaire 1326329656240945).
// Ce numéro n'est pas secret : il s'affiche dans le code de toute page qui charge le pixel. META_PIXEL_ID le remplace s'il est défini.
export const PIXEL_PAR_DEFAUT = "2259671104958940";
export const pixelId = () => { const v = process.env.META_PIXEL_ID || PIXEL_PAR_DEFAUT; return /^\d{10,20}$/.test(v) ? v : null; };
const VERSION = process.env.META_API_VERSION || "v26.0";
const hash = s => crypto.createHash("sha256").update(String(s).trim().toLowerCase()).digest("hex");

// Vente envoyée de serveur à serveur. Même event_id que le pixel de la page merci : Meta ne compte la vente qu'une fois.
export async function sendPurchase(s, track) {
  const id = pixelId(), token = process.env.META_CAPI_TOKEN;
  if (!id || !token || !track?.ads) return false;
  const email = s.customer_details?.email || s.customer_email;
  const user = { client_user_agent: track.ua || undefined, client_ip_address: track.ip || undefined, fbp: track.fbp || undefined, fbc: track.fbc || undefined, em: email ? [hash(email)] : undefined };
  const body = {
    data: [{ event_name: "Purchase", event_time: Math.floor(Date.now() / 1000), event_id: s.id, action_source: "website", event_source_url: `${SITE}/formation-ia/`, user_data: user,
      custom_data: { currency: "EUR", value: (s.amount_total || 0) / 100, content_name: "Aria Academy" } }],
    ...(process.env.META_TEST_CODE ? { test_event_code: process.env.META_TEST_CODE } : {}),
  };
  const r = await fetch(`https://graph.facebook.com/${VERSION}/${id}/events?access_token=${encodeURIComponent(token)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`Meta ${r.status} ${(await r.text()).slice(0, 200)}`);
  return true;
}

// Ce que le navigateur transmet avec la demande de paiement (nettoyé). Les données Meta ne sont gardées qu'avec l'accord.
export function readTrack(b, req) {
  const t = b?.track || {}, short = (v, n) => String(v || "").slice(0, n);
  const out = { ad: short(t.ad, 80), campaign: short(t.campaign, 80), source: short(t.source, 40) };
  if (t.ads === true && pixelId()) {
    out.ads = true;
    out.ua = short(req.headers.get("user-agent"), 400);
    out.ip = short(req.headers.get("x-nf-client-connection-ip"), 60);
    if (/^fb\.\d\.\d+\.\d+$/.test(t.fbp || "")) out.fbp = t.fbp;
    if (/^fb\.\d\.\d+\.[\w-]{5,480}$/.test(t.fbc || "")) out.fbc = t.fbc;
  }
  return out;
}
