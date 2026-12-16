import { addHit } from "../lib/funnel.mjs";

// Compteur anonyme du tunnel : { s: étape, c: nom de la pub }. Ni cookie, ni adresse IP, ni identifiant.
// « paiement », « email » et « vente » sont comptés par le serveur, pas par le navigateur.
export default async req => {
  if (req.method !== "POST") return new Response(null, { status: 405 });
  const b = await req.json().catch(() => ({}));
  if (["vue", "lecon"].includes(b.s)) { try { await addHit(b.s, b.c); } catch (e) { console.error("hit", e.message); } }
  return new Response(null, { status: 204 });
};
export const config = { path: "/api/hit" };
