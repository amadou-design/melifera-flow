/**
 * Accès à la base partagée des requêtes (Lovable Cloud).
 *
 * Source unique de vérité : la table `requests`. Aucune requête n'est stockée
 * en local ; le magasin d'état ne fait que refléter la base et s'abonner aux
 * changements temps réel.
 */
import { supabase } from "@/integrations/supabase/client";

import type { Request, StatusId, ValidationAdministrative } from "./types";

type Row = {
  id: string;
  reference: string;
  requester_id: string | null;
  requester_name: string;
  business_unit_id: string;
  status: string;
  validation_administrative: string;
  validated_by: string | null;
  validated_at: string | null;
  owner_id: string | null;
  deleted_at: string | null;
  deleted_by: string | null;
  data: Record<string, unknown>;
  created_at: string;
  revision: number;
};

/** Reconstitue une requête métier à partir d'une ligne de base. */
export function rowToRequest(row: Row): Request {
  const data = (row.data ?? {}) as Partial<Request>;
  return {
    ...(data as Request),
    id: row.id,
    reference: row.reference,
    createdAt: row.created_at,
    revision: row.revision,
    requesterId: row.requester_id,
    requester: row.requester_name,
    businessUnitId: row.business_unit_id,
    status: row.status as StatusId,
    ownerId: row.owner_id,
    validationAdministrative: row.validation_administrative as ValidationAdministrative,
    validatedBy: row.validated_by,
    validatedAt: row.validated_at,
    ...(row.deleted_at ? { deletedAt: row.deleted_at } : { deletedAt: undefined }),
    ...(row.deleted_by ? { deletedBy: row.deleted_by } : { deletedBy: undefined }),
    documents: data.documents ?? [],
    opinions: data.opinions ?? [],
    audit: data.audit ?? [],
  };
}

/** Colonnes indexées + charge utile complète, dérivées d'une requête métier. */
function requestToRow(request: Request): Record<string, unknown> {
  const { id: _id, createdAt: _createdAt, ...payload } = request;
  return {
    reference: request.reference,
    requester_id: request.requesterId,
    requester_name: request.requester,
    business_unit_id: request.businessUnitId,
    status: request.status,
    validation_administrative: request.validationAdministrative,
    validated_by: request.validatedBy ?? null,
    validated_at: request.validatedAt ?? null,
    owner_id: request.ownerId,
    deleted_at: request.deletedAt ?? null,
    deleted_by: request.deletedBy ?? null,
    data: payload,
  };
}

export async function fetchRequests(): Promise<Request[]> {
  const rows: Request[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabase.from("requests").select("*").order("created_at", { ascending: false }).order("id").range(offset, offset + 499);
    if (error) throw new Error(error.message);
    const page = (data ?? []) as unknown as Row[];
    rows.push(...page.map(rowToRequest));
    if (page.length < 500) return rows;
  }
}

export async function fetchRequest(id: string): Promise<Request | null> {
  const { data, error } = await supabase.from("requests").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? rowToRequest(data as unknown as Row) : null;
}

/** Prochaine référence disponible, calculée sur l'ensemble de la base. */
export async function nextReference(): Promise<string> {
  const { count, error } = await supabase
    .from("requests")
    .select("id", { count: "exact", head: true });
  if (error) throw new Error(error.message);
  return `REQ-2026-${String((count ?? 0) + 1).padStart(3, "0")}`;
}

export async function insertRequest(request: Request): Promise<Request> {
  const { data, error } = await supabase
    .from("requests")
    .insert(requestToRow(request) as never)
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return rowToRequest(data as unknown as Row);
}

export class ConcurrentDecisionError extends Error {
  constructor() {
    super("Ce dossier a été modifié par un autre utilisateur. Rechargez-le avant de réessayer.");
    this.name = "ConcurrentDecisionError";
  }
}

/**
 * Mutation atomique : relit la ligne en base, applique la transformation puis
 * écrit sous condition. `guard` permet d'exiger un état de départ précis
 * (gestion de la concurrence entre administrateurs).
 */
export async function updateRequest(
  id: string,
  update: (current: Request) => Request,
  guard?: { validationAdministrative?: ValidationAdministrative },
): Promise<Request> {
  const current = await fetchRequest(id);
  if (!current) throw new Error("Requête introuvable.");
  if (
    guard?.validationAdministrative &&
    current.validationAdministrative !== guard.validationAdministrative
  ) {
    throw new ConcurrentDecisionError();
  }
  const next = update(current);
  let query = supabase
    .from("requests")
    .update(requestToRow(next) as never)
    .eq("id", id)
    .eq("revision", current.revision ?? 0);
  if (guard?.validationAdministrative) {
    query = query.eq("validation_administrative", guard.validationAdministrative);
  }
  const { data, error } = await query.select("*");
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Row[];
  if (rows.length === 0) throw new ConcurrentDecisionError();
  const row = rows[0];
  if (!row) throw new ConcurrentDecisionError();
  return rowToRequest(row);
}
