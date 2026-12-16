import { json } from "../lib/galeries.mjs";
import { pixelId } from "../lib/meta.mjs";

// Numéro du pixel Meta, ou null tant qu'il n'est pas configuré (le bandeau publicité ne s'affiche alors pas)
export default async () => json({ pixel: pixelId() });
export const config = { path: "/api/tracking" };
