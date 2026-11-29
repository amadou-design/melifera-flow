import { useId, useState } from "react";
import { Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DOCUMENT_CATEGORIES } from "@/lib/melifera/procurement";
import type { DocumentCategory } from "@/lib/melifera/types";

export type DocumentInput = { name: string; category: DocumentCategory; dataUrl?: string; version?: string; comment?: string; projectStepKey?: number };

export function DocumentComposer({ onAdd, project = false }: { onAdd: (doc: DocumentInput) => Promise<boolean>; project?: boolean }) {
  const id = useId();
  const [file, setFile] = useState<File | null>(null);
  const [category, setCategory] = useState<DocumentCategory>("demande");
  const [version, setVersion] = useState("1");
  const [comment, setComment] = useState("");
  const [step, setStep] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    if (!file || busy) return;
    setBusy(true); setError("");
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Lecture impossible."));
        reader.onerror = () => reject(new Error("Lecture du fichier impossible."));
        reader.readAsDataURL(file);
      });
      const ok = await onAdd({ name: file.name, category, dataUrl, version, comment, ...(step ? { projectStepKey: Number(step) } : {}) });
      if (ok) { setFile(null); setComment(""); }
    } catch (e) { setError(e instanceof Error ? e.message : "Ajout impossible."); }
    finally { setBusy(false); }
  };
  return <div className="grid gap-3 border-t border-border py-4 sm:grid-cols-2">
    <div><Label htmlFor={`${id}-file`}>Fichier justificatif</Label><Input id={`${id}-file`} type="file" className="mt-1.5" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
    <div><Label htmlFor={`${id}-category`}>Catégorie du document</Label><Select value={category} onValueChange={(v) => setCategory(v as DocumentCategory)}><SelectTrigger id={`${id}-category`} className="mt-1.5"><SelectValue /></SelectTrigger><SelectContent>{DOCUMENT_CATEGORIES.map((c) => <SelectItem key={c.id} value={c.id}>{c.label}</SelectItem>)}</SelectContent></Select></div>
    <div><Label htmlFor={`${id}-version`}>Version</Label><Input id={`${id}-version`} value={version} onChange={(e) => setVersion(e.target.value)} /></div>
    {project ? <div><Label htmlFor={`${id}-step`}>Étape projet associée</Label><Select value={step || "aucune"} onValueChange={(v) => setStep(v === "aucune" ? "" : v)}><SelectTrigger id={`${id}-step`}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="aucune">Dossier général</SelectItem>{Array.from({ length: 18 }, (_, i) => <SelectItem key={i} value={String(i + 1)}>Étape {i + 1}</SelectItem>)}</SelectContent></Select></div> : null}
    <div className="sm:col-span-2"><Label htmlFor={`${id}-comment`}>Commentaire du document</Label><Textarea id={`${id}-comment`} value={comment} onChange={(e) => setComment(e.target.value)} rows={2} /></div>
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    <div className="sm:col-span-2 flex justify-end"><Button variant="outline" disabled={!file || busy} onClick={submit}><Paperclip className="size-4" />{busy ? "Enregistrement…" : "Joindre le fichier"}</Button></div>
  </div>;
}