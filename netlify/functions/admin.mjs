import { loadEvents, saveEvents, photos, json, isAdmin, slug, files, loadCourse, saveCourse, loadLearners, saveLearners, newCode } from "../lib/galeries.mjs";
import { funnelStats } from "../lib/funnel.mjs";
import { avis, avisKey, avisLink, allAvis, isOffered, askEmail, refusedEmail, liens, allLiens, createLien, sansAvis } from "../lib/avis.mjs";
import { sendMail, mailReady } from "../lib/mail.mjs";

const ligneAvis = l => ({ code: l.code, name: l.name, email: l.email, created: l.created, offert: isOffered(l), acces: l.lien ? "ancien" : l.active === false ? "suspendu" : "actif", lecons: l.lien ? null : (l.done || []).length, demande: l.avisDemande || null, lien: avisLink(l) });

// Actions de l'espace dédié (protégées par ADMIN_PASSWORD)
export default async req => {
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);
  if (!isAdmin(req)) return json({ error: "Mot de passe incorrect" }, 401);
  const url = new URL(req.url);

  // Envoi d'une photo : corps = image JPEG déjà filigranée par le navigateur
  if (url.searchParams.get("action") === "upload") {
    const id = url.searchParams.get("event");
    const events = await loadEvents();
    const ev = events.find(e => e.id === id);
    if (!ev) return json({ error: "Événement introuvable" }, 404);
    const buf = await req.arrayBuffer();
    if (!buf.byteLength || buf.byteLength > 5_000_000) return json({ error: "Fichier vide ou trop lourd" }, 400);
    const n = (ev.next || 1);
    await photos().set(`${ev.id}/${n}`, buf);
    ev.next = n + 1;
    ev.photos.push(n);
    if (!ev.cover) ev.cover = n;
    await saveEvents(events);
    return json({ ok: true, n });
  }

  // Envoi d'une ressource de cours (PDF, image…) : corps = fichier brut
  if (url.searchParams.get("action") === "uploadFile") {
    const buf = await req.arrayBuffer();
    if (!buf.byteLength || buf.byteLength > 5_500_000) return json({ error: "Fichier vide ou trop lourd (5 Mo maximum)" }, 400);
    const name = (url.searchParams.get("name") || "fichier").slice(0, 120);
    const id = `f-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    await files().set(id, buf, { metadata: { name, type: req.headers.get("content-type") || "application/octet-stream" } });
    return json({ ok: true, file: { id, name, size: buf.byteLength } });
  }

  const body = await req.json().catch(() => ({}));
  const events = await loadEvents();

  switch (body.action) {
    case "login":
    case "list":
      return json({ events });

    case "funnel":
      return json({ rows: await funnelStats(Number(body.days) || 14) });

    case "saveEvent": {
      const e = body.event || {};
      if (!e.title) return json({ error: "Le titre est obligatoire" }, 400);
      let ev = e.id && events.find(x => x.id === e.id);
      if (!ev) {
        let id = slug(e.title) || "evenement", k = 2;
        while (events.some(x => x.id === id)) id = `${slug(e.title)}-${k++}`;
        ev = { id, photos: [], next: 1, cover: null, hidden: false };
        events.push(ev);
      }
      Object.assign(ev, {
        title: String(e.title).slice(0, 120),
        lieu: String(e.lieu || "").slice(0, 120),
        date: String(e.date || "").slice(0, 10),
        code: String(e.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6) || "MA",
        hidden: !!e.hidden
      });
      await saveEvents(events);
      return json({ ok: true, event: ev });
    }

    case "deleteEvent": {
      const ev = events.find(x => x.id === body.id);
      if (!ev) return json({ error: "Événement introuvable" }, 404);
      await Promise.all(ev.photos.map(n => photos().delete(`${ev.id}/${n}`)));
      await saveEvents(events.filter(x => x.id !== ev.id));
      return json({ ok: true });
    }

    case "deletePhoto": {
      const ev = events.find(x => x.id === body.id);
      if (!ev) return json({ error: "Événement introuvable" }, 404);
      const n = Number(body.n);
      await photos().delete(`${ev.id}/${n}`);
      ev.photos = ev.photos.filter(p => p !== n);
      if (ev.cover === n) ev.cover = ev.photos[0] || null;
      await saveEvents(events);
      return json({ ok: true });
    }

    case "setCover": {
      const ev = events.find(x => x.id === body.id);
      if (!ev) return json({ error: "Événement introuvable" }, 404);
      ev.cover = Number(body.n);
      await saveEvents(events);
      return json({ ok: true });
    }

    // ----- Formation -----
    case "listLearners":
      return json({ learners: await loadLearners() });

    case "saveLearner": {
      const learners = await loadLearners();
      const e = body.learner || {};
      if (!e.email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e.email)) return json({ error: "Adresse e-mail invalide" }, 400);
      let l = e.code && learners.find(x => x.code === e.code);
      if (!l) {
        if (learners.some(x => x.email.toLowerCase() === e.email.toLowerCase())) return json({ error: "Cet e-mail a déjà un accès" }, 400);
        l = { code: newCode(), created: new Date().toISOString().slice(0, 10), done: [], active: true };
        learners.push(l);
      }
      Object.assign(l, {
        name: String(e.name || "").slice(0, 120),
        email: String(e.email).trim().toLowerCase().slice(0, 160),
        expires: String(e.expires || "").slice(0, 10),
        active: e.active !== false,
        note: String(e.note || "").slice(0, 300)
      });
      await saveLearners(learners);
      return json({ ok: true, learner: l });
    }

    case "deleteLearner": {
      await saveLearners((await loadLearners()).filter(x => x.code !== body.code));
      return json({ ok: true });
    }

    // ----- Avis des élèves -----
    case "listAvis": {
      const rows = await allAvis();
      return json({ avis: rows, eleves: (await sansAvis(rows)).map(ligneAvis) });
    }
    case "addAvisLien": {
      const r = await createLien(body.lien || {});
      return r.error ? json({ error: r.error }, 400) : json({ ok: true, eleve: ligneAvis(r.lien) });
    }
    case "deleteAvisLien":
      await liens().delete(String(body.code || ""));
      return json({ ok: true });
    case "setAvis": {
      const store = avis(), a = await store.get(String(body.id || ""), { type: "json" });
      if (!a) return json({ error: "Avis introuvable" }, 404);
      if (typeof body.offert === "boolean") a.offert = body.offert;
      if (typeof body.proche === "boolean") a.proche = body.proche;
      if (body.statut === "publie") { a.statut = "publie"; a.publie = a.publie || new Date().toISOString(); a.motif = ""; }
      if (body.statut === "refuse") {
        const motif = String(body.motif || "").trim().slice(0, 300);
        if (motif.length < 5) return json({ error: "Indique la raison du refus : elle est envoyée à l'élève." }, 400);
        a.statut = "refuse"; a.motif = motif;
        const l = [...await loadLearners(), ...await allLiens()].find(x => avisKey(x) === a.id);
        if (l && mailReady()) await sendMail(refusedEmail(l, motif));
      }
      await store.setJSON(a.id, a);
      return json({ ok: true, avis: a });
    }
    case "deleteAvis":
      await avis().delete(String(body.id || ""));
      for (const l of await allLiens()) if (avisKey(l) === body.id) await liens().delete(l.code);
      return json({ ok: true });
    case "askAvis": {
      const learners = await loadLearners(), l = learners.find(x => x.code === body.code) || (await allLiens()).find(x => x.code === body.code);
      if (!l) return json({ error: "Élève introuvable" }, 404);
      if (!mailReady()) return json({ error: "L'envoi d'e-mails n'est pas configuré" }, 503);
      await sendMail(askEmail(l));
      l.avisDemande = new Date().toISOString().slice(0, 10);
      if (l.lien) await liens().setJSON(l.code, l); else await saveLearners(learners);
      return json({ ok: true, demande: l.avisDemande });
    }

    case "getCourse":
      return json({ course: await loadCourse() });

    case "saveCourse": {
      const c = body.course;
      if (!c || !Array.isArray(c.modules)) return json({ error: "Cours invalide" }, 400);
      await saveCourse(c);
      return json({ ok: true });
    }

    case "deleteFile":
      await files().delete(String(body.id || ""));
      return json({ ok: true });

    default:
      return json({ error: "Action inconnue" }, 400);
  }
};
export const config = { path: "/api/admin" };
