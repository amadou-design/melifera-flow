import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Opt-in authenticated Data API tests. Invalid fallback inputs ensure an
// unexpected authorization regression cannot create any live dossier.
const enabled = process.env["SUIVI_LIVE_TESTS"] === "true";
const suite = enabled ? describe : describe.skip;
const url = process.env["VITE_SUPABASE_URL"];
const key = process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
const chantier = "c0000000-0000-4000-8000-000000000003";
let president: SupabaseClient | undefined;
let dg: SupabaseClient | undefined;
beforeAll(async () => {
  if (!enabled) return;
  if (!url || !key) throw new Error("Cloud test configuration is missing");
  president = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  dg = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  for (const [client, email] of [[president, "president@demo.melifera.test"], [dg, "dg@demo.melifera.test"]] as const) {
    const { error } = await client.auth.signInWithPassword({ email, password: "Pilote-2026!" });
    if (error) throw new Error(`Demo sign-in failed: ${error.code}`);
  }
});
afterAll(async () => {
  await president?.auth.signOut({ scope: "local" });
  await dg?.auth.signOut({ scope: "local" });
});
function clients() {
  if (!president || !dg) throw new Error("Test clients are not signed in");
  return { president, dg };
}

suite("Organisation réelle appliquée à Cloud", () => {
  test("le compte Président a uniquement le rôle president", async () => {
    const { data, error } = await clients().president.rpc("suivi_moi");
    expect(error).toBeNull();
    expect(data.roles).toEqual(["president"]);
  });

  test("deux activations simultanées préservent le profil Président existant", async () => {
    const p = clients().president;
    const responses = await Promise.all([p.rpc("suivi_activer_compte"), p.rpc("suivi_activer_compte")]);
    for (const response of responses) {
      expect(response.error).toBeNull();
      expect(response.data).toBe(false);
    }
    const moi = await p.rpc("suivi_moi");
    expect(moi.error).toBeNull();
    expect(moi.data.roles).toEqual(["president"]);
  });

  test("le Président voit tous les chantiers et les sept activités", async () => {
    const { president, dg } = clients();
    const p = await president.rpc("suivi_chantiers");
    const d = await dg.rpc("suivi_chantiers");
    const a = await president.rpc("suivi_activites_responsables");
    expect(p.error).toBeNull();
    expect(d.error).toBeNull();
    expect(a.error).toBeNull();
    expect(d.data.length).toBeGreaterThan(0);
    expect(p.data.map((c: { id: string }) => c.id)).toEqual(d.data.map((c: { id: string }) => c.id));
    expect(a.data.map((a: { id: string }) => a.id)).toEqual([
      "valorisation", "embouche", "genie_civil", "immobilier", "finance", "logistique", "autres",
    ]);
  });

  test("le Président ne peut pas créer un chantier", async () => {
    const { error } = await clients().president.rpc("suivi_creer_chantier", { p_nom: "", p_objectif: "", p_activite: "valorisation", p_directeur: null, p_date_fin: null });
    expect(error?.code).toBe("42501");
    expect(error?.message).toContain("Seule la Direction générale");
  });

  test("le Président ne peut pas ajouter une tâche", async () => {
    const { error } = await clients().president.rpc("suivi_ajouter_tache", { p_chantier: chantier, p_nom: "", p_responsable: "", p_livrable: "", p_echeance: null });
    expect(error?.code).toBe("42501");
    expect(error?.message).toContain("Seul le directeur");
  });

  test("le Président ne peut pas enregistrer une pesée", async () => {
    const { error } = await clients().president.rpc("suivi_enregistrer_pesee", { p_id: crypto.randomUUID(), p_site: "b0000000-0000-4000-8000-000000000001", p_boucle: "", p_poids: 0, p_date: "2026-11-30" });
    expect(error?.code).toBe("42501");
    expect(error?.message).toContain("chef de ce site");
  });

  test("les adresses des invitations restent privées même pour la DG", async () => {
    const { error } = await clients().dg.from("suivi_invitations").select("email");
    expect(error?.code).toBe("42501");
  });
});