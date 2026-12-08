import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Info, Loader2, Lock, Save, Shield, Users } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ACCESS_AREAS, AREA_HINT, LEVEL_LABEL, type AccessArea, type AccessLevel } from "@/lib/access";
import { useAppRoles, useTeamOverview, type TeamMember } from "@/hooks/use-team";

export const Route = createFileRoute("/_authenticated/configuracoes/permissoes")({
  validateSearch: (s: Record<string, unknown>): { pessoa?: string } => (typeof s.pessoa === "string" ? { pessoa: s.pessoa } : {}),
  head: () => ({
    meta: [
      { title: "Permissões · Social Media Hub" },
      { name: "description", content: "Matriz de papéis por área e ajustes por pessoa." },
    ],
  }),
  component: PermissionsPage,
});

type MatrixRow = { role_key: string; area: AccessArea; level: AccessLevel };
const cellKey = (role: string, area: string) => `${role}:${area}`;

const LEVEL_TONE: Record<AccessLevel, string> = {
  0: "text-muted-foreground",
  1: "text-blue-700",
  2: "text-emerald-700",
};

function LevelSelect({
  value,
  onChange,
  label,
  allowDefault,
  defaultLabel,
}: {
  value: AccessLevel | "default";
  onChange: (v: AccessLevel | "default") => void;
  label: string;
  allowDefault?: boolean;
  defaultLabel?: string;
}) {
  return (
    <Select value={String(value)} onValueChange={(v) => onChange(v === "default" ? "default" : (Number(v) as AccessLevel))}>
      <SelectTrigger className={`h-8 w-[118px] text-xs ${value === "default" ? "" : LEVEL_TONE[value as AccessLevel]}`} aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {allowDefault && <SelectItem value="default">{defaultLabel ?? "Padrão"}</SelectItem>}
        <SelectItem value="0">Nenhum</SelectItem>
        <SelectItem value="1">Ver</SelectItem>
        <SelectItem value="2">Editar</SelectItem>
      </SelectContent>
    </Select>
  );
}

function PermissionsPage() {
  const { hasRole, loading } = useAuth();
  const isAdmin = hasRole("administrator");
  const { pessoa } = Route.useSearch();

  if (!loading && !isAdmin) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6">
        <Card className="max-w-md">
          <CardContent className="flex flex-col items-center gap-2 p-8 text-center">
            <Shield className="h-8 w-8 text-muted-foreground" />
            <h2 className="text-lg font-semibold">Acesso restrito</h2>
            <p className="text-sm text-muted-foreground">Apenas administradores mudam permissões.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Permissões</h1>
          <p className="text-sm text-muted-foreground">
            Cada papel é um modelo (nenhum / ver / editar por área). Ajustes por pessoa valem só para ela. As regras valem
            no banco: esconder a tela não basta, a pessoa também não consegue buscar os dados.
          </p>
        </div>
        <Button variant="outline" asChild>
          <Link to="/configuracoes/equipe">
            <Users className="mr-2 h-4 w-4" /> Equipe
          </Link>
        </Button>
      </div>

      <Tabs defaultValue={pessoa ? "person" : "matrix"}>
        <TabsList>
          <TabsTrigger value="matrix">Papel × área</TabsTrigger>
          <TabsTrigger value="person">Ajustes por pessoa</TabsTrigger>
        </TabsList>
        <TabsContent value="matrix" className="mt-4">
          <RoleMatrix enabled={!loading && isAdmin} />
        </TabsContent>
        <TabsContent value="person" className="mt-4">
          <PersonOverrides enabled={!loading && isAdmin} initialUser={pessoa} />
        </TabsContent>
      </Tabs>

      <Card className="border-dashed">
        <CardContent className="space-y-1 p-4 text-sm text-muted-foreground">
          <p className="flex items-center gap-2 font-medium text-foreground">
            <Lock className="h-4 w-4" /> Sempre só do administrador
          </p>
          <p>
            Excluir cliente ou post, encerrar ou congelar cliente, mudar plano ou valor, pular a revisão interna, enviar
            relatório, revogar links e mudar permissões. Essas ações não dependem da matriz.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function ConfirmSave({
  open,
  onOpenChange,
  count,
  onConfirm,
  who,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  count: number;
  onConfirm: () => void;
  who: string;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            Salvar {count} alteraç{count === 1 ? "ão" : "ões"} de permissão?
          </AlertDialogTitle>
          <AlertDialogDescription>
            Vale na hora para {who}. Cada mudança fica no registro de atividades.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              onConfirm();
            }}
          >
            Salvar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function AreaHead({ area }: { area: (typeof ACCESS_AREAS)[number] }) {
  const hint = AREA_HINT[area.key];
  return (
    <span className="inline-flex items-center gap-1">
      {area.label}
      {"sensitive" in area && area.sensitive && (
        <Badge variant="outline" className="h-4 px-1 text-[10px]">
          sensível
        </Badge>
      )}
      {hint && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Info className="h-3.5 w-3.5 text-muted-foreground" aria-label={hint} />
          </TooltipTrigger>
          <TooltipContent className="max-w-xs">{hint}</TooltipContent>
        </Tooltip>
      )}
    </span>
  );
}

function RoleMatrix({ enabled }: { enabled: boolean }) {
  const qc = useQueryClient();
  const roles = useAppRoles(enabled);
  const team = useTeamOverview(enabled);
  const matrix = useQuery({
    queryKey: ["role-area-access"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("role_area_access" as never).select("role_key,area,level");
      if (error) throw error;
      return (data ?? []) as unknown as MatrixRow[];
    },
  });
  const base = useMemo(() => {
    const m = new Map<string, AccessLevel>();
    (matrix.data ?? []).forEach((r) => m.set(cellKey(r.role_key, r.area), r.level));
    return m;
  }, [matrix.data]);
  const [draft, setDraft] = useState<Map<string, AccessLevel>>(new Map());
  const [confirm, setConfirm] = useState(false);
  const peopleByRole = useMemo(() => {
    const m = new Map<string, number>();
    (team.data ?? []).forEach((p) => p.roles.forEach((r) => m.set(r, (m.get(r) ?? 0) + 1)));
    return m;
  }, [team.data]);

  const save = useMutation({
    mutationFn: async () => {
      const rows = [...draft.entries()].map(([k, level]) => {
        const [role_key, area] = k.split(":");
        return { role_key, area, level, updated_at: new Date().toISOString() };
      });
      const { error } = await supabase.from("role_area_access" as never).upsert(rows as never, { onConflict: "role_key,area" });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Matriz salva");
      setDraft(new Map());
      setConfirm(false);
      qc.invalidateQueries({ queryKey: ["role-area-access"] });
      qc.invalidateQueries({ queryKey: ["my-access"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (matrix.isLoading || roles.isLoading)
    return (
      <div className="flex justify-center p-8">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );

  const list = roles.data ?? [];
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3 pb-3">
        <CardTitle className="text-base">Papel × área</CardTitle>
        <div className="flex items-center gap-2">
          {draft.size > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setDraft(new Map())}>
              Descartar
            </Button>
          )}
          <Button size="sm" disabled={draft.size === 0 || save.isPending} onClick={() => setConfirm(true)}>
            <Save className="mr-1 h-4 w-4" /> Salvar {draft.size > 0 ? `(${draft.size})` : ""}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th className="sticky left-0 bg-muted/40 px-4 py-2 font-medium">Área</th>
              <th className="px-2 py-2 font-medium">Administrador</th>
              {list.map((r) => (
                <th key={r.key} className="px-2 py-2 font-medium">
                  <Tooltip>
                    <TooltipTrigger className="text-left">
                      {r.label}
                      <span className="block font-normal">{peopleByRole.get(r.key) ?? 0} pessoa(s)</span>
                    </TooltipTrigger>
                    {r.description && <TooltipContent className="max-w-xs">{r.description}</TooltipContent>}
                  </Tooltip>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ACCESS_AREAS.map((a) => (
              <tr key={a.key} className="border-b last:border-0">
                <td className="sticky left-0 bg-background px-4 py-2 font-medium">
                  <AreaHead area={a} />
                </td>
                <td className="px-2 py-2 text-xs text-emerald-700">Editar</td>
                {list.map((r) => {
                  const k = cellKey(r.key, a.key);
                  const v = draft.get(k) ?? base.get(k) ?? 0;
                  const changed = draft.has(k) && draft.get(k) !== base.get(k);
                  return (
                    <td key={r.key} className={`px-2 py-1.5 ${changed ? "bg-amber-50" : ""}`}>
                      <LevelSelect
                        value={v}
                        label={`${r.label} · ${a.label}`}
                        onChange={(nv) =>
                          setDraft((d) => {
                            const n = new Map(d);
                            if (nv === "default") return n;
                            if (nv === (base.get(k) ?? 0)) n.delete(k);
                            else n.set(k, nv);
                            return n;
                          })
                        }
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
      <ConfirmSave open={confirm} onOpenChange={setConfirm} count={draft.size} onConfirm={() => save.mutate()} who="todas as pessoas desses papéis" />
    </Card>
  );
}

function PersonOverrides({ enabled, initialUser }: { enabled: boolean; initialUser?: string }) {
  const qc = useQueryClient();
  const team = useTeamOverview(enabled);
  const roles = useAppRoles(enabled);
  const people = (team.data ?? []).filter((p) => !p.is_admin);
  const [userId, setUserId] = useState<string | undefined>(initialUser);
  useEffect(() => {
    if (!userId && people.length) setUserId(people[0].user_id);
  }, [people.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const person: TeamMember | undefined = people.find((p) => p.user_id === userId);

  const matrix = useQuery({
    queryKey: ["role-area-access"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("role_area_access" as never).select("role_key,area,level");
      if (error) throw error;
      return (data ?? []) as unknown as MatrixRow[];
    },
  });
  const roleLevel = (area: AccessArea): AccessLevel => {
    if (!person) return 0;
    const levels = (matrix.data ?? []).filter((r) => person.roles.includes(r.role_key) && r.area === area).map((r) => r.level);
    return (levels.length ? Math.max(...levels) : area === "inicio" ? 1 : 0) as AccessLevel;
  };

  const [draft, setDraft] = useState<Map<AccessArea, AccessLevel | "default">>(new Map());
  const [seeAll, setSeeAll] = useState<boolean | null>(null);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    setDraft(new Map());
    setSeeAll(null);
  }, [userId]);

  const current = (area: AccessArea): AccessLevel | "default" => {
    if (draft.has(area)) return draft.get(area)!;
    const o = person?.overrides?.[area];
    return o === undefined ? "default" : (o as AccessLevel);
  };
  const changes = draft.size + (seeAll !== null && seeAll !== person?.see_all_clients ? 1 : 0);

  const save = useMutation({
    mutationFn: async () => {
      if (!person) return;
      const now = new Date().toISOString();
      const upserts = [...draft.entries()].filter(([, v]) => v !== "default").map(([area, level]) => ({ user_id: person.user_id, area, level, updated_at: now }));
      const removes = [...draft.entries()].filter(([, v]) => v === "default").map(([area]) => area);
      if (upserts.length) {
        const { error } = await supabase.from("member_area_overrides" as never).upsert(upserts as never, { onConflict: "user_id,area" });
        if (error) throw error;
      }
      if (removes.length) {
        const { error } = await supabase.from("member_area_overrides" as never).delete().eq("user_id", person.user_id).in("area", removes);
        if (error) throw error;
      }
      if (seeAll !== null && seeAll !== person.see_all_clients) {
        const { error } = await supabase
          .from("member_access" as never)
          .upsert({ user_id: person.user_id, see_all_clients: seeAll, updated_at: now } as never, { onConflict: "user_id" });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("Ajustes salvos");
      setDraft(new Map());
      setSeeAll(null);
      setConfirm(false);
      qc.invalidateQueries({ queryKey: ["team-overview"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (team.isLoading)
    return (
      <div className="flex justify-center p-8">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  if (!people.length)
    return (
      <Card>
        <CardContent className="p-6 text-sm text-muted-foreground">Nenhuma pessoa da equipe além do administrador.</CardContent>
      </Card>
    );

  const roleNames = (person?.roles ?? []).map((k) => roles.data?.find((r) => r.key === k)?.label ?? k).join(", ") || "Sem papel";
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
        <div className="flex flex-wrap items-center gap-3">
          <Select value={userId} onValueChange={setUserId}>
            <SelectTrigger className="w-64" aria-label="Pessoa">
              <SelectValue placeholder="Escolha a pessoa" />
            </SelectTrigger>
            <SelectContent>
              {people.map((p) => (
                <SelectItem key={p.user_id} value={p.user_id}>
                  {p.name} {p.active ? "" : "(desativada)"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-sm text-muted-foreground">Papel: {roleNames}</span>
        </div>
        <div className="flex items-center gap-2">
          {changes > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setDraft(new Map());
                setSeeAll(null);
              }}
            >
              Descartar
            </Button>
          )}
          <Button size="sm" disabled={changes === 0 || save.isPending} onClick={() => setConfirm(true)}>
            <Save className="mr-1 h-4 w-4" /> Salvar {changes > 0 ? `(${changes})` : ""}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm">
            <span>
              <span className="font-medium">Ver todos os clientes</span>
              <span className="block text-xs text-muted-foreground">Sem isso, só os clientes atribuídos na Equipe.</span>
            </span>
            <Switch checked={seeAll ?? !!person?.see_all_clients} onCheckedChange={setSeeAll} />
          </label>
          <label className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm">
            <span>
              <span className="font-medium">Ver acessos (senhas)</span>
              <span className="block text-xs text-muted-foreground">
                Só dos clientes atribuídos. Cada senha vista fica registrada.
              </span>
            </span>
            <Switch
              checked={(() => {
                const v = current("acessos");
                return (v === "default" ? roleLevel("acessos") : v) >= 1;
              })()}
              onCheckedChange={(on) =>
                setDraft((d) => {
                  const n = new Map(d);
                  n.set("acessos", on ? 1 : roleLevel("acessos") >= 1 ? 0 : "default");
                  return n;
                })
              }
            />
          </label>
        </div>
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Área</th>
                <th className="px-4 py-2 font-medium">Pelo papel</th>
                <th className="px-4 py-2 font-medium">Para esta pessoa</th>
                <th className="px-4 py-2 font-medium">Vale</th>
              </tr>
            </thead>
            <tbody>
              {ACCESS_AREAS.map((a) => {
                const v = current(a.key);
                const effective = v === "default" ? roleLevel(a.key) : v;
                return (
                  <tr key={a.key} className={`border-b last:border-0 ${draft.has(a.key) ? "bg-amber-50" : ""}`}>
                    <td className="px-4 py-2 font-medium">
                      <AreaHead area={a} />
                    </td>
                    <td className={`px-4 py-2 text-xs ${LEVEL_TONE[roleLevel(a.key)]}`}>{LEVEL_LABEL[roleLevel(a.key)]}</td>
                    <td className="px-4 py-1.5">
                      <LevelSelect
                        value={v}
                        allowDefault
                        defaultLabel="Padrão do papel"
                        label={`${person?.name} · ${a.label}`}
                        onChange={(nv) =>
                          setDraft((d) => {
                            const n = new Map(d);
                            const saved = person?.overrides?.[a.key];
                            const savedV = saved === undefined ? "default" : saved;
                            if (nv === savedV) n.delete(a.key);
                            else n.set(a.key, nv);
                            return n;
                          })
                        }
                      />
                    </td>
                    <td className={`px-4 py-2 text-xs font-medium ${LEVEL_TONE[effective]}`}>{LEVEL_LABEL[effective]}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </CardContent>
      <ConfirmSave open={confirm} onOpenChange={setConfirm} count={changes} onConfirm={() => save.mutate()} who={person?.name ?? "a pessoa"} />
    </Card>
  );
}
