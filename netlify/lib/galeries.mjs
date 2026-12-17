import { getStore } from "@netlify/blobs";
import { MODULE_1 } from "./academy-m1.mjs";
import { MODULE_2 } from "./academy-m2.mjs";
import { MODULE_3 } from "./academy-m3.mjs";
import { MODULE_4 } from "./academy-m4.mjs";
import { MODULE_5 } from "./academy-m5.mjs";
import { MODULE_6 } from "./academy-m6.mjs";
import { MODULE_7 } from "./academy-m7.mjs";
import { MODULE_8 } from "./academy-m8.mjs";
import { MODULE_9 } from "./academy-m9.mjs";
import { EXTRA_LESSONS } from "./academy-ext.mjs";

export const meta = () => getStore({ name: "galeries", consistency: "strong" });
export const photos = () => getStore({ name: "photos", consistency: "strong" });

export async function loadEvents() {
  return (await meta().get("events", { type: "json" })) || [];
}
export async function saveEvents(events) {
  await meta().setJSON("events", events);
}
export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });

export function isAdmin(req) {
  const expected = process.env.ADMIN_PASSWORD || "";
  const got = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!expected || got.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}
export const slug = s => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

// ---------- Formation en ligne ----------
export const files = () => getStore({ name: "formation-fichiers", consistency: "strong" });

// Programme : automatiser et « processiser » les tâches de l'entreprise grâce à l'IA.
// Chaque leçon est créée en brouillon avec un plan, à compléter et publier depuis l'espace dédié.
export const DEFAULT_COURSE = {
  version: 2,
  title: "Aria Academy",
  intro: "Bienvenue dans Aria Academy ! Ici, tu vas identifier les tâches répétitives de ton entreprise, les transformer en processus clairs, puis les automatiser grâce à l'IA, sans coder. Objectif : au moins un processus qui tourne tout seul à la fin de la formation. Une leçon, une action : fais l'exercice de chaque leçon avant de passer à la suivante, et marque-la comme terminée pour suivre ta progression.",
  groupUrl: "https://discord.gg/6TwQaem8M",
  modules: [
    MODULE_1,
    MODULE_2, MODULE_3, MODULE_4, MODULE_5, MODULE_6, MODULE_7, MODULE_8, MODULE_9
  ]
};

// Ancien programme jamais modifié : remplacé automatiquement par le nouveau
const untouchedV1 = c => !c.version && c.modules?.length === 8 && c.modules.every(m => /^m\d$/.test(m.id) && m.lessons.length === 1 && m.lessons[0].title === "Introduction" && m.lessons[0].body === "Contenu à rédiger." && !m.lessons[0].published);

// Contenus rédigés livrés par mise à jour du site : chaque patch est appliqué une seule fois au programme enregistré.
// Ensuite, tout se modifie normalement depuis l'espace dédié (le numéro contentPatch est conservé à l'enregistrement).
function replaceModule(c, mod) {
  const m = structuredClone(mod), i = c.modules.findIndex(x => x.id === m.id);
  if (i >= 0) {
    // On garde une vidéo déjà renseignée depuis l'espace dédié
    for (const l of m.lessons) { const old = c.modules[i].lessons.find(x => x.id === l.id); if (old?.video) l.video = old.video; }
    c.modules[i] = m;
  } else {
    const after = c.modules.findIndex(x => x.id > m.id);
    after < 0 ? c.modules.push(m) : c.modules.splice(after, 0, m);
  }
}
function setVideos(c, map) {
  for (const m of c.modules) for (const l of m.lessons) if (map[l.id] && !l.video) l.video = map[l.id];
}
// Remplace une vidéo muette par sa version avec voix off (seulement si le lien n'a pas été modifié à la main)
function swapVideos(c, map) {
  for (const m of c.modules) for (const l of m.lessons) if (map[l.id] && (!l.video || l.video === map[l.id][0])) l.video = map[l.id][1];
}
// Vidéos hébergées sur le site (1440p) : remplace les liens YouTube des leçons listées
function hostVideos(c, ids) {
  for (const m of c.modules) for (const l of m.lessons)
    if (ids.includes(l.id) && (!l.video || /youtu\.?be/.test(l.video))) l.video = `/formation/videos/${l.id}.mp4`;
}
// Mistral a renommé Le Chat en Vibe (mai 2026)
const VIBE = [["Le Chat de Mistral", "Vibe (ex-Le Chat) de Mistral"], ["**Le Chat (Mistral AI)**", "**Vibe, ex-Le Chat (Mistral AI)**"], ["Europe → Le Chat)", "Europe → Vibe de Mistral)"], ["**Le Chat (Mistral)**", "**Vibe (Mistral)**"]];
// Nouvelles leçons insérées dans des modules existants (sans renuméroter les modules ni toucher aux leçons existantes)
function insertLessons(c, extra) {
  for (const { module, after, lessons } of extra) {
    const m = c.modules.find(x => x.id === module); if (!m) continue;
    let i = m.lessons.findIndex(l => l.id === after);
    if (i < 0) i = m.lessons.length - 1;
    for (const l of lessons) {
      if (m.lessons.some(x => x.id === l.id)) continue;
      m.lessons.splice(++i, 0, structuredClone(l));
    }
  }
}
// Remplace un texte dans les leçons (seulement s'il est encore présent tel quel)
function replaceText(c, pairs) {
  for (const m of c.modules) for (const l of m.lessons) for (const [a, b] of pairs) if (l.body?.includes(a)) l.body = l.body.split(a).join(b);
}
const WELCOME_QUIZ = [["## Tu n'es pas seul·e", "## Valider tes acquis et obtenir ton attestation\n\nÀ la fin de chaque module, un **quiz de 6 à 10 questions** te permet de vérifier ce que tu as retenu (70 % pour le valider, autant d'essais que tu veux, avec l'explication de chaque réponse). Quand toutes les leçons sont terminées et les quiz validés, l'**évaluation finale** (75 % requis) débloque ton **attestation de réussite Aria Academy**, à télécharger en PDF, avec un numéro vérifiable en ligne.\n\n## Tu n'es pas seul·e"]];
// Démonstrations vidéo réelles (enregistrements d'écran) ajoutées en tête de leçons existantes
const DEMOS = {
  a1l0: ["## Le tour de la plateforme en vidéo", "!video[Se connecter, suivre les leçons, télécharger les fiches, passer les quiz et obtenir ton attestation (3 min 45).](https://youtu.be/MBDNA5CLAJI)"],
  a6l2: ["## La visite guidée de n8n en vidéo", "!video[L'accueil, le canevas, l'intérieur d'une étape, le menu des applications, le test et la mise en service (4 min 20).](https://youtu.be/QY3_7p5pLww)"],
};
function addDemos(c, map) {
  for (const m of c.modules) for (const l of m.lessons) {
    const d = map[l.id]; if (!d || (l.body || "").includes(d[1])) continue;
    l.body = d.join("\n\n") + "\n\n" + (l.body || "");
  }
}
// Fiches PDF ajoutées aux leçons existantes (sans doublon)
const NEW_RES = {"a1l2": [{"name": "Check-list sécurité et RGPD (fiche PDF)", "url": "/formation/ressources/Aria-Academy_Check-list-securite-RGPD.pdf"}], "a3l2": [{"name": "Ma bibliothèque de modèles (fiche PDF)", "url": "/formation/ressources/Aria-Academy_Ma-bibliotheque-de-modeles.pdf"}], "a4l1": [{"name": "Comparatif des assistants IA et grille de test (fiche PDF)", "url": "/formation/ressources/Aria-Academy_Comparatif-assistants-IA.pdf"}], "a5l1": [{"name": "Choisir mon premier assistant (fiche PDF)", "url": "/formation/ressources/Aria-Academy_Choisir-mon-premier-assistant.pdf"}], "a5l3": [{"name": "Fiche d'utilisation d'un assistant partagé (PDF)", "url": "/formation/ressources/Aria-Academy_Fiche-d-utilisation-assistant.pdf"}], "a8l3": [{"name": "Plan d'adoption pour l'équipe (fiche PDF)", "url": "/formation/ressources/Aria-Academy_Plan-d-adoption-equipe.pdf"}], "a9l2": [{"name": "La boîte mail sous contrôle (fiche PDF)", "url": "/formation/ressources/Aria-Academy_Boite-mail-sous-controle.pdf"}], "a9l3": [{"name": "Mon reporting hebdomadaire (fiche PDF)", "url": "/formation/ressources/Aria-Academy_Reporting-hebdomadaire.pdf"}]};
function addResources(c, map) {
  for (const m of c.modules) for (const l of m.lessons) for (const r of map[l.id] || []) {
    l.resources = l.resources || [];
    if (!l.resources.some(x => x.url === r.url)) l.resources.push(r);
  }
}
// Leçons ajoutées : met à jour titre, contenu et ressources (version la plus récente des fichiers src/academy)
function refreshLessons(c, extra) {
  for (const { lessons } of extra) for (const nl of lessons) for (const m of c.modules) {
    const l = m.lessons.find(x => x.id === nl.id); if (!l) continue;
    l.title = nl.title; l.body = nl.body;
    addResources(c, { [nl.id]: nl.resources });
  }
}
// Démos hébergées sur YouTube (non répertoriées, sous-titres incrustés) au lieu du site
const DEMOS_YT = [["(/formation/videos/demos/demo-a6l4.mp4)", "(https://youtu.be/D0JOuGbFVXs)"], ["(/formation/videos/demos/demo-import.mp4)", "(https://youtu.be/pw3knp5r980)"], ["(/formation/videos/demos/demo-a6l5.mp4)", "(https://youtu.be/X9Te55tSsTg)"], ["(/formation/videos/demos/demo-a7l4.mp4)", "(https://youtu.be/SqFPax88WiE)"], ["(/formation/videos/demos/demo-a7l5.mp4)", "(https://youtu.be/7FS0ZxB9-xM)"], ["(/formation/videos/demos/demo-plateforme.mp4)", "(https://youtu.be/MBDNA5CLAJI)"], ["(/formation/videos/demos/demo-tour-n8n.mp4)", "(https://youtu.be/QY3_7p5pLww)"]];
// Démos réenregistrées en 1440p (version nette) : remplace les anciennes vidéos YouTube
const DEMOS_HD = [["!video[Télécharger le modèle, l'importer dans n8n et le brancher sur tes outils (1 min 20).](https://youtu.be/-rwSFxllaLA)", "!video[Télécharger le modèle, l'importer dans n8n et le brancher sur tes outils (1 min 50).](https://youtu.be/pw3knp5r980)"], ["!video[Toute l'automatisation construite en direct, du canevas vide au tableau rempli (4 min 20).](https://youtu.be/vp5AS471GWQ)", "!video[Toute l'automatisation construite en direct, du canevas vide au tableau rempli (6 min 55).](https://youtu.be/D0JOuGbFVXs)"], ["!video[Le workflow ouvert étape par étape, testé en direct, puis modifié (3 min 30).](https://youtu.be/_VW0mdjoYW4)", "!video[Le workflow ouvert étape par étape, testé en direct, puis modifié (5 min 50).](https://youtu.be/X9Te55tSsTg)"], ["!video[L'étape IA, le modèle et l'e-mail, puis un test avec une vraie demande (2 min 55).](https://youtu.be/pkcK1FJXBlE)", "!video[L'étape IA, le modèle et l'e-mail, puis un test avec une vraie demande (4 min 20).](https://youtu.be/SqFPax88WiE)"], ["!video[L'agent, ses outils, puis une conversation complète avec une cliente (3 min).](https://youtu.be/3bTHOVRZVio)", "!video[L'agent, ses outils, puis une conversation complète avec une cliente (4 min 30).](https://youtu.be/7FS0ZxB9-xM)"], ["!video[Se connecter, suivre les leçons, télécharger les fiches, passer les quiz et obtenir ton attestation (2 min 20).](https://youtu.be/5kbJOgScqrE)", "!video[Se connecter, suivre les leçons, télécharger les fiches, passer les quiz et obtenir ton attestation (3 min 45).](https://youtu.be/MBDNA5CLAJI)"], ["!video[L'accueil, le canevas, l'intérieur d'une étape, le menu des applications, le test et la mise en service (3 min).](https://youtu.be/3jE9CKxc0MM)", "!video[L'accueil, le canevas, l'intérieur d'une étape, le menu des applications, le test et la mise en service (4 min 20).](https://youtu.be/QY3_7p5pLww)"], ["(https://youtu.be/5kbJOgScqrE)", "(https://youtu.be/MBDNA5CLAJI)"], ["(https://youtu.be/3jE9CKxc0MM)", "(https://youtu.be/QY3_7p5pLww)"], ["(https://youtu.be/-rwSFxllaLA)", "(https://youtu.be/pw3knp5r980)"], ["(https://youtu.be/vp5AS471GWQ)", "(https://youtu.be/D0JOuGbFVXs)"], ["(https://youtu.be/_VW0mdjoYW4)", "(https://youtu.be/X9Te55tSsTg)"], ["(https://youtu.be/pkcK1FJXBlE)", "(https://youtu.be/SqFPax88WiE)"], ["(https://youtu.be/3bTHOVRZVio)", "(https://youtu.be/7FS0ZxB9-xM)"]];
const PATCHES = [
  [1, c => { replaceModule(c, MODULE_1); c.intro = DEFAULT_COURSE.intro; }],
  [2, c => setVideos(c, Object.fromEntries(MODULE_1.lessons.map(l => [l.id, l.video])))],
  [3, c => [MODULE_2, MODULE_3, MODULE_4, MODULE_5, MODULE_6, MODULE_7, MODULE_8, MODULE_9].forEach(m => replaceModule(c, m))],
  [4, c => setVideos(c, Object.fromEntries([MODULE_2, MODULE_3, MODULE_4, MODULE_5, MODULE_6, MODULE_7, MODULE_8, MODULE_9].flatMap(m => m.lessons.map(l => [l.id, l.video]))))],
  [5, c => swapVideos(c, { a1l0: ["https://youtu.be/a4Hi01-mDd8", "https://youtu.be/pSF4MpnOnvA"] })],
  [6, c => swapVideos(c, { a1l0: ["https://youtu.be/pSF4MpnOnvA", "https://youtu.be/jPlo5x-L4Zw"] })],
  [7, c => swapVideos(c, { a1l1: ["https://youtu.be/3FuFhbJkNSg", "https://youtu.be/lCH0m43GXkc"], a1l2: ["https://youtu.be/mnRO-VcgFz4", "https://youtu.be/g_wzvHAqoqw"], a1l3: ["https://youtu.be/rH_jsPnpUsI", "https://youtu.be/pJT3cSiGCp8"], a2l1: ["https://youtu.be/N7bdHqCMJEY", "https://youtu.be/JuAb7ypkE5s"], a2l2: ["https://youtu.be/Nzn0WPWroBI", "https://youtu.be/shhtvrdp9MM"], a2l3: ["https://youtu.be/ZvJt-r9TtZk", "https://youtu.be/XLIQJILNin8"], a3l1: ["https://youtu.be/k5wwzxNDGWk", "https://youtu.be/j7lxZ2hlico"] })],
  [8, c => swapVideos(c, { a3l2: ["https://youtu.be/Hm2v1bAXkRA", "https://youtu.be/C-TGFKYpWOE"], a3l3: ["https://youtu.be/1C1uaExyEcE", "https://youtu.be/kroH_xDbxxA"], a4l1: ["https://youtu.be/raKDvJmMaOA", "https://youtu.be/NhFGi7jKgAs"], a4l2: ["https://youtu.be/gumvg04NpdY", "https://youtu.be/Je0ZnDJCy3s"], a4l3: ["https://youtu.be/Ad23bcGZxIA", "https://youtu.be/HSkETcCZIj4"], a5l1: ["https://youtu.be/7qucy56SLuo", "https://youtu.be/e58UwF9PUDM"] })],
  [9, c => swapVideos(c, { a5l2: ["https://youtu.be/ffDGsveMql0", "https://youtu.be/Kd_zoeV-7yU"], a5l3: ["https://youtu.be/7YcYKpLWUec", "https://youtu.be/8YgPFIlCdEw"], a6l1: ["https://youtu.be/GWzv_vP1ntw", "https://youtu.be/aiT3U06BGkI"], a6l2: ["https://youtu.be/YM0Soz0hpuA", "https://youtu.be/v9RwiB9cXJ4"], a6l3: ["https://youtu.be/flfR2xb4cPQ", "https://youtu.be/xs13nT8oMsg"] })],
  [10, c => swapVideos(c, { a7l1: ["https://youtu.be/b1FD4oTv9HE", "https://youtu.be/_yWMeqUl22k"], a7l2: ["https://youtu.be/dgKcq1pExi4", "https://youtu.be/eT5ekplaQW4"], a7l3: ["https://youtu.be/a6Dq1m9OUdo", "https://youtu.be/c_dfp3kZxr4"], a8l1: ["https://youtu.be/byD26146J10", "https://youtu.be/G_0zLn6RrpM"], a8l2: ["https://youtu.be/eW6-XJp9ncQ", "https://youtu.be/wiKYHnOP79Q"], a8l3: ["https://youtu.be/_SkhChSv8Y0", "https://youtu.be/eCv84qUtyB4"] })],
  [11, c => swapVideos(c, { a9l1: ["https://youtu.be/cKaFazcdjyo", "https://youtu.be/3Dm61Zm_hf4"], a9l2: ["https://youtu.be/YesYTXZeMOM", "https://youtu.be/zCW2Kqj-TsE"], a9l3: ["https://youtu.be/075jIuPdHz4", "https://youtu.be/UHnRRN_ONbw"] })],
  [12, c => swapVideos(c, { a9l4: ["https://youtu.be/2wxMj7djo3g", "https://youtu.be/v6ydN0bNA7Q"] })],
  [13, c => { insertLessons(c, EXTRA_LESSONS); replaceText(c, VIBE); }],
  [14, c => { insertLessons(c, EXTRA_LESSONS); refreshLessons(c, EXTRA_LESSONS); addResources(c, NEW_RES); if (!JSON.stringify(c).includes("## Valider tes acquis")) replaceText(c, WELCOME_QUIZ); addDemos(c, DEMOS); }],
  [15, c => { setVideos(c, Object.fromEntries(EXTRA_LESSONS.flatMap(x => x.lessons.map(l => [l.id, l.video])).filter(x => x[1]))); replaceText(c, DEMOS_YT); }],
  [16, c => replaceText(c, DEMOS_HD)],
  [17, c => replaceText(c, [["[CNIL · le RGPD pour les TPE/PME](https://www.cnil.fr/fr/professionnels)", "[CNIL · le RGPD pour les TPE et PME](https://www.cnil.fr/fr/tpe-et-pme)"]])],
  [18, c => swapVideos(c, {"a1l4": ["https://youtu.be/AvK_51UyDAo", "https://youtu.be/Cg2tRydrT1E"], "a1l5": ["https://youtu.be/NaZvh28X9zs", "https://youtu.be/6B1GHNA3YLI"], "a1l6": ["https://youtu.be/d3TcxxNCGe8", "https://youtu.be/mpYZnbxAx24"], "a1l7": ["https://youtu.be/48ja4bRXXEQ", "https://youtu.be/GLVWocsgciM"], "a4l4": ["https://youtu.be/A_xifj3XOHY", "https://youtu.be/Ut7jhhe8m4Y"], "a4l5": ["https://youtu.be/PvpIYwFxSJI", "https://youtu.be/S0GGKBi8sh0"], "a4l6": ["https://youtu.be/nQeZk8ZakQQ", "https://youtu.be/HSENLZixQYQ"], "a4l7": ["https://youtu.be/OVJ8mDDs2I8", "https://youtu.be/Ebfuux0fzCw"], "a4l8": ["https://youtu.be/9BiS_miJaac", "https://youtu.be/CkRTh4FjaJU"], "a6l4": ["https://youtu.be/zgjyiLZPBAQ", "https://youtu.be/3wVWHE60H9Q"], "a6l5": ["https://youtu.be/QAbmmc_t6cA", "https://youtu.be/5du0IVU57_Q"], "a6l6": ["https://youtu.be/M3HiDXrfK8M", "https://youtu.be/ozPU4RNoxEg"], "a7l4": ["https://youtu.be/Zl7idML0NB8", "https://youtu.be/itocGOP_or0"], "a7l5": ["https://youtu.be/Z8YvahtBpY0", "https://youtu.be/ni-TbUKRv00"]})],
  [19, c => addResources(c, { a1l0: [{ name: "Ton cadeau : les 50 prompts qui font gagner du temps (PDF)", url: "/formation/cadeau/Aria-Academy_Cadeau-50-prompts.pdf" }] })],
];
function applyPatches(c) {
  const todo = PATCHES.filter(([v]) => v > (c.contentPatch || 0));
  todo.forEach(([v, fn]) => { fn(c); c.contentPatch = v; });
  return todo.length > 0;
}

export async function loadCourse() {
  let c = await meta().get("course", { type: "json" });
  if (!c) c = structuredClone(DEFAULT_COURSE);
  else if (untouchedV1(c)) c = { ...structuredClone(DEFAULT_COURSE), groupUrl: c.groupUrl || DEFAULT_COURSE.groupUrl };
  if (!c.groupUrl) c.groupUrl = DEFAULT_COURSE.groupUrl;
  if (applyPatches(c)) await saveCourse(c);
  return c;
}
export async function saveCourse(c) { await meta().setJSON("course", c); }
export async function loadLearners() { return (await meta().get("learners", { type: "json" })) || []; }
export async function saveLearners(l) { await meta().setJSON("learners", l); }

export function newCode() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const s = [...bytes].map(b => abc[b % abc.length]).join("");
  return `ARIA-${s.slice(0, 4)}-${s.slice(4)}`;
}
export const normCode = c => String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

// Retrouve un élève valide à partir de son e-mail et de son code
// ancien : accès suspendu ou expiré accepté (donner son avis), jamais pour ouvrir la formation
export async function findLearner(email, code, { ancien = false } = {}) {
  const learners = await loadLearners();
  const l = learners.find(x => x.email.toLowerCase() === String(email || "").trim().toLowerCase() && normCode(x.code) === normCode(code));
  if (!l) return { error: "E-mail ou code d'accès incorrect.", status: 401 };
  if (ancien) return { learner: l, learners };
  if (!l.active) return { error: "Ton accès est suspendu. Contacte Maison Aria.", status: 403 };
  if (l.expires && new Date(l.expires + "T23:59:59") < new Date()) return { error: "Ton accès a expiré. Contacte Maison Aria pour le prolonger.", status: 403 };
  return { learner: l, learners };
}
