"use strict";
// Relie la maquette au registre Melifera. La page qui affiche la maquette
// envoie la liste des bovins présents (message « melifera:registre ») ; chaque
// bovin du registre devient un bovin de la maquette, à la place des 98 bovins
// fictifs. Si le registre change (ajout, sortie, changement d'enclos), la page
// renvoie la liste et la maquette se recharge avec le nouveau troupeau.
//
// Emplacement : un enclos du registre nommé comme un box ou un enclos de la
// maquette (« BG3 », « Box BD1 », « Enclos G2 », « D1 »…) y place ses bovins.
// Sinon, emplacement indicatif par type : veaux dans les box (2 par box),
// bœufs d'engraissement dans les enclos G1 et G2, vaches laitières dans les
// enclos D1 et D2. Les bovins d'un même enclos du registre restent ensemble.
(() => {
  const zones = geometry.zones;
  const byId = Object.fromEntries(zones.map((z) => [z.id, z]));
  const BOX = zones.filter((z) => !z.id.startsWith("P")).map((z) => z.id);
  const PARCS = { boeuf: ["P1", "P2"], vache_laitiere: ["P3A", "P3B"], veau: ["P1"] };
  // Surface utile approximative de chaque parc (m²), pour répartir les lots.
  const SURFACE = { P1: 600, P2: 470, P3A: 450, P3B: 320 };
  const PAR_BOX = 2;
  const TAILLE = { veau: 0.72, boeuf: 0.95, vache_laitiere: 1.0 };

  const signature = (liste) =>
    liste
      .map((b) => [b.id, b.lot_id || "", b.categorie, b.boucle].join(":"))
      .sort()
      .join("|");

  // Nomenclature Melifera : enclos G1, G2 (gauche) et D1, D2 (droite) ; box
  // BG1…BG7 et BD1…BD7. Les anciens noms (A01, B03, Parc 2, P3A) restent compris.
  const ENCLOS = { G1: "P1", G2: "P2", D1: "P3A", D2: "P3B" };
  function zoneNommee(b) {
    const texte = " " + ((b.lot_code || "") + " " + (b.lot || "")).toUpperCase() + " ";
    let m = texte.match(/[^A-Z0-9](?:BOX\s*)?B\s*([GD])\s*([1-7])(?![0-9A-Z])/);
    if (m) return (m[1] === "G" ? "A0" : "B0") + m[2];
    m = texte.match(/[^A-Z0-9](?:ENCLOS\s*)?([GD])\s*([12])(?![0-9A-Z])/);
    if (m) return ENCLOS[m[1] + m[2]];
    m = texte.match(/[^A-Z0-9](?:BOX\s*)?([AB])\s*0?([1-7])(?![0-9A-Z])/);
    if (m) return m[1] + "0" + m[2];
    m = texte.match(/PARC\s*(3\s*[AB]|[12])(?![0-9A-Z])/) || texte.match(/[^A-Z0-9]P(3[AB]|[12])(?![0-9A-Z])/);
    if (m) return "P" + m[1].replace(/\s+/g, "");
    return null;
  }

  function repartir(bovins) {
    const dans = Object.fromEntries(zones.map((z) => [z.id, []]));
    const reste = [];
    for (const b of bovins) {
      const z = zoneNommee(b);
      if (z && byId[z]) dans[z].push(b);
      else reste.push(b);
    }
    // Lots du registre, gardés ensemble ; les plus grands d'abord.
    const lots = new Map();
    for (const b of reste) {
      const k = b.categorie + "|" + (b.lot_id || "sans");
      if (!lots.has(k)) lots.set(k, []);
      lots.get(k).push(b);
    }
    const tri = (a, b) => (a.boucle < b.boucle ? -1 : a.boucle > b.boucle ? 1 : 0);
    const groupes = [...lots.values()].map((g) => g.sort(tri)).sort((a, b) => b.length - a.length);
    const charge = (id) => dans[id].length / SURFACE[id];
    for (const g of groupes) {
      const cat = g[0].categorie;
      if (cat === "veau") {
        for (const b of g) {
          const libre = BOX.find((id) => dans[id].length < PAR_BOX);
          dans[libre || "P1"].push(b);
        }
        continue;
      }
      const choix = PARCS[cat] || ["P1", "P2"];
      const cible = choix.reduce((a, b) => (charge(b) < charge(a) ? b : a));
      dans[cible].push(...g);
    }
    return dans;
  }

  function hash(s) {
    let h = 2166136261;
    for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return h >>> 0;
  }

  // Remplace les bovins fictifs par ceux du registre.
  function construire(bovins) {
    const dans = repartir(bovins);
    const animaux = [];
    placements.length = 0;
    for (const z of zones) {
      const parc = z.id.startsWith("P");
      const signe = z.side ? -1 : 1;
      const gauche = z.poly[0][0];
      const droite = z.poly[parc ? 3 : 1][0];
      const fond = parc ? z.poly.at(-1)[1] : 6.65;
      z.members = [];
      dans[z.id].forEach((b, j) => {
        const h = hash(b.id || b.boucle);
        const r = (n) => ((h >>> (n * 4)) % 1000) / 1000;
        const k = (TAILLE[b.categorie] || 0.95) * (0.93 + 0.12 * r(1));
        let x, y, a;
        if (parc) {
          x = gauche + 2 + r(2) * (droite - gauche - 4);
          y = 8 + r(3) * Math.max(0.5, fond - 9.5);
          a = (r(4) - 0.5) * 2 * Math.PI;
        } else {
          x = (gauche + droite) / 2 + (j - (dans[z.id].length - 1) / 2) * 2.1;
          y = 4.3 - 0.2 * (j % 2);
          a = -1.57 + (r(4) - 0.5) * 0.5;
        }
        const coat = [0, 1, 2, 3, 4, 5, 6][h % 7];
        z.members.push(placements.length);
        placements.push([x, signe * y, signe * a, k, coat]);
        animaux.push({ ...b, zone: z.id });
      });
      z.count = z.members.length;
    }
    window.REGISTRE = { bovins: animaux, recu: new Date() };
  }

  function charger(fichiers, fin) {
    if (!fichiers.length) return fin && fin();
    const s = document.createElement("script");
    s.src = fichiers[0];
    s.onload = () => charger(fichiers.slice(1), fin);
    document.body.appendChild(s);
  }

  const attente = document.getElementById("attente");
  let demarre = false;
  function demarrer(bovins) {
    const sig = signature(bovins);
    if (demarre) {
      // Le troupeau a changé : on recharge la maquette avec la nouvelle liste.
      if (sig !== window.REGISTRE.signature) {
        location.reload();
      }
      return;
    }
    demarre = true;
    construire(bovins);
    window.REGISTRE.signature = sig;
    if (attente) attente.hidden = true;
    charger(["app.js?v=7", "animation.js?v=7"]);
  }

  window.addEventListener("message", (e) => {
    if (e.origin !== location.origin || e.source !== parent) return;
    const m = e.data;
    if (m && m.type === "melifera:registre" && Array.isArray(m.bovins)) demarrer(m.bovins);
  });
  if (parent !== window) parent.postMessage({ type: "melifera:pret" }, location.origin);
  else if (attente) attente.textContent = "Ouvrez la maquette depuis Melifera Suivi Projets pour voir le registre.";
})();
