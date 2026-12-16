// Tunnel Aria Academy : compteur anonyme, accord cookies et pixel Meta (chargé seulement avec l'accord du visiteur)
(() => {
  const KEY = "ma-consent", SIX_MONTHS = 182 * 864e5, q = new URLSearchParams(location.search);
  const read = () => { try { const c = JSON.parse(localStorage.getItem(KEY)); return c && Date.now() - c.t < SIX_MONTHS ? c : null; } catch (_) { return null; } };
  const cookie = n => (document.cookie.match(new RegExp("(?:^|; )" + n + "=([^;]*)")) || [])[1] || "";
  const M = window.Mesure = {
    ad: q.get("utm_content") || "", campaign: q.get("utm_campaign") || "", source: q.get("utm_source") || "",
    pixel: null, on: false, queue: [],
    // Étape du tunnel : seulement le nom de l'étape et celui de la pub
    hit(s) { try { navigator.sendBeacon("/api/hit", new Blob([JSON.stringify({ s, c: M.ad || M.source })], { type: "application/json" })); } catch (_) {} },
    // Évènement Meta : mis en attente, envoyé uniquement si l'accord est donné
    event(name, data, id) { if (M.on) fbq("track", name, data || {}, id ? { eventID: id } : undefined); else M.queue.push([name, data, id]); },
    start() {
      if (M.on || !M.pixel) return;
      !function (f, b, e, v, n, t, s) { if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments) }; if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = "2.0"; n.queue = []; t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s) }(window, document, "script", "https://connect.facebook.net/fr_FR/fbevents.js");
      fbq("init", M.pixel); M.on = true; fbq("track", "PageView");
      M.queue.splice(0).forEach(a => M.event(...a));
    },
    save(ads) {
      const old = read() || {};
      try { localStorage.setItem(KEY, JSON.stringify({ ...old, t: Date.now(), ads: !!ads })); } catch (_) {}
      const bar = document.getElementById("accord"); if (bar) bar.hidden = true;
      if (ads) M.start(); else if (M.on) location.reload();
    },
    // Transmis avec la demande de paiement
    track() {
      const t = { ad: M.ad, campaign: M.campaign, source: M.source };
      if (M.on) { const f = q.get("fbclid"); t.ads = true; t.fbp = cookie("_fbp"); t.fbc = cookie("_fbc") || (f ? `fb.1.${Date.now()}.${f}` : ""); }
      return t;
    },
  };
  M.ready = fetch("/api/tracking").then(r => r.ok ? r.json() : {}).catch(() => ({})).then(j => {
    M.pixel = j.pixel || null;
    const c = read(), bar = document.getElementById("accord");
    document.querySelectorAll("[data-accord]").forEach(b => { b.hidden = !M.pixel; b.addEventListener("click", () => { if (bar) bar.hidden = false; }); });
    if (!M.pixel) return;
    if (bar) {
      bar.querySelector("[data-oui]").addEventListener("click", () => M.save(true));
      bar.querySelector("[data-non]").addEventListener("click", () => M.save(false));
    }
    if (c?.ads) M.start(); else if (bar && typeof c?.ads !== "boolean") bar.hidden = false;
  });
})();
