import { leads } from "../lib/funnel.mjs";

// Désinscription en un clic depuis l'e-mail : l'adresse est effacée, seule reste l'empreinte pour ne plus écrire
export default async req => {
  const q = new URL(req.url).searchParams, key = q.get("c") || "", token = q.get("t") || "";
  if (/^[a-f0-9]{64}$/.test(key)) {
    const store = leads(), l = await store.get(key, { type: "json" });
    if (l && !l.stop && l.token === token) await store.setJSON(key, { key, stop: true, at: new Date().toISOString() });
  }
  return new Response(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Désinscription</title></head>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0A22AE;color:#F4F1EA;font:17px/1.6 'Helvetica Neue',Arial,sans-serif"><main style="max-width:34rem;padding:24px"><h1 style="font-size:30px;line-height:1.15">C'est fait, tu ne recevras plus d'e-mail.</h1><p>Ton adresse a été effacée de la liste. Si c'était une erreur, tu peux te réinscrire depuis la page de la formation.</p><p><a href="/formation-ia/" style="color:#F0993F">Retourner à la page</a></p></main></body></html>`,
    { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
};
export const config = { path: "/api/lead-stop" };
