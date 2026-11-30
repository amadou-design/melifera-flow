/**
 * Doublure locale de l'API Supabase pour les tests de bout en bout.
 *
 * Elle ne reproduit que ce que l'application utilise : connexion par mot
 * de passe (comptes de auth.users), session, appels de fonctions
 * (/rest/v1/rpc/*) et, pour les requêtes d'achat, un sous-ensemble de
 * l'accès direct aux tables. Chaque appel s'exécute dans PostgreSQL avec le rôle
 * `authenticated` et l'identifiant de la personne : ce sont donc les vraies
 * politiques RLS de la migration qui décident. Ne sert qu'aux tests.
 *
 *   SUIVI_TEST_DB=postgres://postgres@localhost:54329/suivi_test bun tests/e2e/fake-supabase.ts
 */
import { createHmac, randomUUID } from "node:crypto";

import postgres from "postgres";

const sql = postgres(
  process.env.SUIVI_TEST_DB ?? "postgres://postgres@localhost:54329/suivi_test",
  { max: 8, onnotice: () => {} },
);
const SECRET = "test-secret-local-uniquement";
const PORT = Number(process.env.FAKE_SUPABASE_PORT ?? 54321);
const refreshTokens = new Map<string, string>();

const b64 = (s: string | Buffer) => Buffer.from(s).toString("base64url");
function sign(payload: Record<string, unknown>): string {
  const head = b64(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64(JSON.stringify(payload));
  const sig = createHmac("sha256", SECRET).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${sig}`;
}
function verify(token: string | null): Record<string, unknown> | null {
  if (!token) return null;
  const [h, b, s] = token.split(".");
  if (!h || !b || !s) return null;
  if (createHmac("sha256", SECRET).update(`${h}.${b}`).digest("base64url") !== s) return null;
  const claims = JSON.parse(Buffer.from(b, "base64url").toString()) as Record<string, unknown>;
  if (typeof claims.exp === "number" && claims.exp < Date.now() / 1000) return null;
  return claims;
}

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS",
  "access-control-expose-headers": "content-range",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...cors },
  });

async function session(userId: string) {
  const [u] = await sql`select id, email, raw_user_meta_data from auth.users where id = ${userId}`;
  const now = Math.floor(Date.now() / 1000);
  const user = {
    id: u!.id,
    aud: "authenticated",
    role: "authenticated",
    email: u!.email,
    user_metadata: u!.raw_user_meta_data,
    app_metadata: { provider: "email" },
    created_at: new Date().toISOString(),
  };
  const access = sign({
    sub: u!.id,
    role: "authenticated",
    aud: "authenticated",
    email: u!.email,
    iat: now,
    exp: now + 3600,
    session_id: randomUUID(),
  });
  const refresh = randomUUID();
  refreshTokens.set(refresh, u!.id as string);
  return {
    access_token: access,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: now + 3600,
    refresh_token: refresh,
    user,
  };
}

const argTypes = new Map<string, Map<string, string>>();
async function typesOf(fn: string): Promise<Map<string, string>> {
  const cached = argTypes.get(fn);
  if (cached) return cached;
  const rows =
    await sql`select unnest(proargnames) as name, unnest(proargtypes::regtype[]::text[]) as type from pg_proc where proname = ${fn} and pronamespace = 'public'::regnamespace`;
  const m = new Map(rows.map((r) => [r.name as string, r.type as string]));
  argTypes.set(fn, m);
  return m;
}

const TABLES = new Set(["requests", "app_settings", "achats_utilisateurs"]);
const ident = (x: string) => {
  if (!/^[a-z_]+$/.test(x)) throw new Error(`identifiant refusé : ${x}`);
  return `"${x}"`;
};

/** Sous-ensemble de PostgREST : select, filtres eq/neq/is, tri, pagination, insert, upsert, update. */
async function table(
  req: Request,
  url: URL,
  name: string,
  claims: Record<string, unknown> | null,
): Promise<Response> {
  const params: unknown[] = [];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  const where: string[] = [];
  let order = "";
  let limit = "";
  let offset = "";
  let cols = "*";
  for (const [k, v] of url.searchParams) {
    if (k === "select")
      cols =
        v === "*"
          ? "*"
          : v
              .split(",")
              .map((c) => ident(c.trim()))
              .join(", ");
    else if (k === "order")
      order = ` order by ${v
        .split(",")
        .map((o) => {
          const [c, dir] = o.split(".");
          return `${ident(c!)} ${dir === "desc" ? "desc" : "asc"}`;
        })
        .join(", ")}`;
    else if (k === "limit") limit = ` limit ${Number(v)}`;
    else if (k === "offset") offset = ` offset ${Number(v)}`;
    else if (k === "on_conflict" || k === "columns") continue;
    else {
      const m = v.match(/^(eq|neq|is)\.(.*)$/);
      if (!m) continue;
      if (m[1] === "is") where.push(`${ident(k)} is ${m[2] === "null" ? "null" : "not null"}`);
      else where.push(`${ident(k)}::text ${m[1] === "eq" ? "=" : "<>"} ${p(m[2])}`);
    }
  }
  const w = where.length ? ` where ${where.join(" and ")}` : "";
  const prefer = req.headers.get("prefer") ?? "";
  const tbl = `public.${ident(name)}`;
  let q: string;
  if (req.method === "GET" || req.method === "HEAD") {
    q = `select ${cols} from ${tbl}${w}${order}${limit}${offset}`;
  } else if (req.method === "POST") {
    const body = (await req.json()) as Record<string, unknown> | Record<string, unknown>[];
    const rows = Array.isArray(body) ? body : [body];
    const keys = Object.keys(rows[0] ?? {}).map(ident);
    const src = `select ${keys.join(", ")} from json_populate_recordset(null::${tbl}, ${p(rows)}::json)`;
    q = `insert into ${tbl} (${keys.join(", ")}) ${src}`;
    const conflict = url.searchParams.get("on_conflict");
    if (conflict && prefer.includes("merge-duplicates")) {
      const sets = keys.filter((k) => k !== ident(conflict)).map((k) => `${k} = excluded.${k}`);
      q += ` on conflict (${ident(conflict)}) do update set ${sets.join(", ")}`;
    }
    q += " returning *";
  } else if (req.method === "PATCH") {
    const body = (await req.json()) as Record<string, unknown>;
    const keys = Object.keys(body).map(ident);
    q = `update ${tbl} set (${keys.join(", ")}) = (select ${keys.join(", ")} from json_populate_record(null::${tbl}, ${p(body)}::json))${w} returning *`;
  } else return json({ message: "méthode non prise en charge" }, 405);

  try {
    const rows = await sql.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify(claims ?? { role: "anon" })}, true)`;
      await tx.unsafe(claims ? "set local role authenticated" : "set local role anon");
      const full = q.startsWith("select")
        ? `select coalesce(json_agg(t), '[]'::json) as r from (${q}) t`
        : `with x as (${q}) select coalesce(json_agg(x), '[]'::json) as r from x`;
      return tx.unsafe(full, params as never[]);
    });
    const data = (rows[0]?.r ?? []) as unknown[];
    const headers: Record<string, string> = { "content-type": "application/json", ...cors };
    if (prefer.includes("count=exact"))
      headers["content-range"] = `0-${Math.max(data.length - 1, 0)}/${data.length}`;
    if (req.method === "HEAD") return new Response(null, { status: 200, headers });
    if (req.method !== "GET" && !prefer.includes("return=representation"))
      return new Response(null, { status: 201, headers });
    if ((req.headers.get("accept") ?? "").includes("vnd.pgrst.object")) {
      if (data.length !== 1)
        return json(
          { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" },
          406,
        );
      return new Response(JSON.stringify(data[0]), { status: 200, headers });
    }
    return new Response(JSON.stringify(data), { status: 200, headers });
  } catch (e) {
    const err = e as { code?: string; message: string; detail?: string; hint?: string };
    return json(
      { code: err.code, message: err.message, details: err.detail ?? null, hint: err.hint ?? null },
      err.code === "42501" ? 403 : 400,
    );
  }
}

Bun.serve({
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const bearer = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? null;

    if (url.pathname === "/auth/v1/token") {
      const body = (await req.json()) as Record<string, string>;
      if (url.searchParams.get("grant_type") === "password") {
        const [u] =
          await sql`select id from auth.users where email = ${body.email ?? ""} and encrypted_password = crypt(${body.password ?? ""}, encrypted_password)`;
        if (!u)
          return json(
            {
              error: "invalid_grant",
              error_description: "Invalid login credentials",
              code: "invalid_credentials",
              msg: "Invalid login credentials",
            },
            400,
          );
        return json(await session(u.id as string));
      }
      const uid = refreshTokens.get(body.refresh_token ?? "");
      if (!uid) return json({ error: "invalid_grant", msg: "Invalid Refresh Token" }, 400);
      return json(await session(uid));
    }
    if (url.pathname === "/auth/v1/user") {
      const c = verify(bearer);
      if (!c) return json({ msg: "invalid JWT" }, 401);
      const [u] =
        await sql`select id, email, raw_user_meta_data from auth.users where id = ${c.sub as string}`;
      // Comme Supabase : un compte supprimé rend la session invalide.
      if (!u)
        return json(
          { code: "user_not_found", msg: "User from sub claim in JWT does not exist" },
          403,
        );
      return json({
        id: u!.id,
        aud: "authenticated",
        role: "authenticated",
        email: u!.email,
        user_metadata: u!.raw_user_meta_data,
        app_metadata: {},
      });
    }
    if (url.pathname === "/auth/v1/logout")
      return new Response(null, { status: 204, headers: cors });

    const m = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/);
    if (m && req.method === "POST") {
      const fn = m[1]!;
      const args = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const claims = verify(bearer);
      const types = await typesOf(fn);
      const keys = Object.keys(args);
      const call = `select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}::${types.get(k) ?? "text"}`).join(", ")}) as r`;
      try {
        const out = await sql.begin(async (q) => {
          await q`select set_config('request.jwt.claims', ${JSON.stringify(claims ?? { role: "anon" })}, true)`;
          await q.unsafe(claims ? "set local role authenticated" : "set local role anon");
          return q.unsafe(
            call,
            keys.map((k) =>
              args[k] === null || args[k] === undefined
                ? null
                : types.get(k) === "jsonb" || types.get(k) === "json"
                  ? args[k]
                  : Array.isArray(args[k])
                    ? `{${(args[k] as unknown[]).map(String).join(",")}}`
                    : String(args[k]),
            ) as never[],
          );
        });
        return json(out[0]?.r ?? null);
      } catch (e) {
        const err = e as { code?: string; message: string; detail?: string; hint?: string };
        const status = err.code === "42501" ? 403 : 400;
        return json(
          {
            code: err.code,
            message: err.message,
            details: err.detail ?? null,
            hint: err.hint ?? null,
          },
          status,
        );
      }
    }
    // Tables lues et écrites directement par l'app Achats.
    const t = url.pathname.match(/^\/rest\/v1\/([a-z_]+)$/);
    if (t && TABLES.has(t[1]!)) return table(req, url, t[1]!, verify(bearer));
    if (url.pathname.startsWith("/rest/v1/"))
      return new Response("[]", {
        status: 200,
        headers: { "content-type": "application/json", "content-range": "0-0/0", ...cors },
      });
    return json({ message: "not found" }, 404);
  },
});
console.log(`Doublure Supabase prête sur http://localhost:${PORT}`);
