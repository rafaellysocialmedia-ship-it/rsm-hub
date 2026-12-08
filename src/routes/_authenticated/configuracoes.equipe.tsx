import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Mail, Shield, SlidersHorizontal, UserMinus, UserPlus, UserCheck, Users } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import { TeamCostsCard } from "@/components/time/team-costs";
import { inviteMember, setMemberActive } from "@/lib/team.functions";
import { useAppRoles, useTeamOverview, type RoleRow, type TeamMember } from "@/hooks/use-team";

export const Route = createFileRoute("/_authenticated/configuracoes/equipe")({
  head: () => ({
    meta: [
      { title: "Equipe · Social Media Hub" },
      { name: "description", content: "Pessoas da equipe, papéis, clientes atribuídos e último acesso." },
    ],
  }),
  component: TeamPage,
});

type ClientRow = { id: string; name: string; trade_name: string | null; churned: boolean };

function useClientList(enabled = true) {
  return useQuery({
    queryKey: ["clients", "team-assign"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("clients").select("id,name,trade_name,churned").order("name");
      if (error) throw error;
      return (data ?? []) as ClientRow[];
    },
  });
}

const clientLabel = (c: ClientRow) => c.trade_name || c.name;
const lastAccess = (d: string | null) =>
  d ? format(new Date(d), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR }) : "Nunca entrou";

function TeamPage() {
  const qc = useQueryClient();
  const { hasRole, loading, user } = useAuth();
  const isAdmin = hasRole("administrator");
  const team = useTeamOverview(!loading && isAdmin);
  const roles = useAppRoles(!loading && isAdmin);
  const clients = useClientList(!loading && isAdmin);
  const roleLabel = useMemo(() => new Map((roles.data ?? []).map((r) => [r.key, r.label])), [roles.data]);
  const clientById = useMemo(() => new Map((clients.data ?? []).map((c) => [c.id, c])), [clients.data]);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [assignFor, setAssignFor] = useState<TeamMember | null>(null);
  const [roleChange, setRoleChange] = useState<{ member: TeamMember; roleKey: string } | null>(null);
  const [activeChange, setActiveChange] = useState<TeamMember | null>(null);
  const setActive = useServerFn(setMemberActive);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["team-overview"] });
    qc.invalidateQueries({ queryKey: ["activity-log"] });
  };

  const roleMut = useMutation({
    mutationFn: async ({ member, roleKey }: { member: TeamMember; roleKey: string }) => {
      const del = await supabase.from("user_app_roles").delete().eq("user_id", member.user_id);
      if (del.error) throw del.error;
      const ins = await supabase.from("user_app_roles").insert({ user_id: member.user_id, role_key: roleKey, assigned_by: user?.id });
      if (ins.error) throw ins.error;
    },
    onSuccess: () => {
      toast.success("Papel alterado");
      setRoleChange(null);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const activeMut = useMutation({
    mutationFn: async (m: TeamMember) => setActive({ data: { userId: m.user_id, active: !m.active } }),
    onSuccess: (_d, m) => {
      toast.success(m.active ? "Pessoa desativada: o acesso foi bloqueado na hora" : "Pessoa reativada");
      setActiveChange(null);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!loading && !isAdmin) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6">
        <Card className="max-w-md">
          <CardContent className="flex flex-col items-center gap-2 p-8 text-center">
            <Shield className="h-8 w-8 text-muted-foreground" />
            <h2 className="text-lg font-semibold">Acesso restrito</h2>
            <p className="text-sm text-muted-foreground">Apenas administradores gerenciam a equipe.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const members = team.data ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Equipe</h1>
          <p className="text-sm text-muted-foreground">
            Papel, clientes atribuídos e último acesso. Quem não é administrador só vê os clientes em que está atribuído.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <Link to="/configuracoes/permissoes">
              <SlidersHorizontal className="mr-2 h-4 w-4" /> Permissões
            </Link>
          </Button>
          <Button onClick={() => setInviteOpen(true)}>
            <UserPlus className="mr-2 h-4 w-4" /> Convidar pessoa
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="h-4 w-4" /> Pessoas ({members.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {team.isLoading ? (
            <div className="flex justify-center p-8">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : team.error ? (
            <p role="alert" className="p-6 text-sm text-destructive">Não foi possível carregar a equipe.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 font-medium">Pessoa</th>
                    <th className="px-4 py-2 font-medium">Papel</th>
                    <th className="px-4 py-2 font-medium">Clientes atribuídos</th>
                    <th className="px-4 py-2 font-medium">Último acesso</th>
                    <th className="px-4 py-2 font-medium">Situação</th>
                    <th className="px-4 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {members.map((m) => {
                    const self = m.user_id === user?.id;
                    const assigned = m.client_ids.map((id) => clientById.get(id)).filter(Boolean) as ClientRow[];
                    const custom = Object.keys(m.overrides ?? {}).length;
                    return (
                      <tr key={m.user_id} className={`border-b last:border-0 ${m.active ? "" : "opacity-60"}`}>
                        <td className="px-4 py-3">
                          <p className="font-medium">
                            {m.name} {self && <span className="text-xs text-muted-foreground">(você)</span>}
                          </p>
                          <p className="text-xs text-muted-foreground">{m.email}</p>
                        </td>
                        <td className="px-4 py-3">
                          {m.is_admin ? (
                            <Badge variant="outline" className="border-brand-accent/30 bg-brand-accent/10 text-brand-accent">
                              Administrador
                            </Badge>
                          ) : (
                            <div className="space-y-1">
                              <Select
                                value={m.roles[0] ?? ""}
                                onValueChange={(v) => setRoleChange({ member: m, roleKey: v })}
                              >
                                <SelectTrigger className="h-8 w-44" aria-label={`Papel de ${m.name}`}>
                                  <SelectValue placeholder="Sem papel" />
                                </SelectTrigger>
                                <SelectContent>
                                  {(roles.data ?? []).map((r) => (
                                    <SelectItem key={r.key} value={r.key}>
                                      {r.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              {custom > 0 && (
                                <Link
                                  to="/configuracoes/permissoes"
                                  search={{ pessoa: m.user_id } as never}
                                  className="block text-xs text-primary underline"
                                >
                                  {custom} ajuste{custom > 1 ? "s" : ""} por pessoa
                                </Link>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {m.is_admin ? (
                            <span className="text-muted-foreground">Todos</span>
                          ) : (
                            <button
                              type="button"
                              className="text-left hover:underline"
                              onClick={() => setAssignFor(m)}
                            >
                              {m.see_all_clients ? (
                                <span>Todos os clientes</span>
                              ) : assigned.length ? (
                                <span>
                                  {assigned.slice(0, 3).map(clientLabel).join(", ")}
                                  {assigned.length > 3 && ` +${assigned.length - 3}`}
                                </span>
                              ) : (
                                <span className="text-muted-foreground">Nenhum · atribuir</span>
                              )}
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{lastAccess(m.last_sign_in_at)}</td>
                        <td className="px-4 py-3">
                          {m.active ? (
                            <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700">Ativo</Badge>
                          ) : (
                            <Badge variant="outline">Desativado</Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {!m.is_admin && !self && (
                            <Button variant="ghost" size="sm" onClick={() => setActiveChange(m)}>
                              {m.active ? (
                                <>
                                  <UserMinus className="mr-1 h-4 w-4" /> Desativar
                                </>
                              ) : (
                                <>
                                  <UserCheck className="mr-1 h-4 w-4" /> Reativar
                                </>
                              )}
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <TeamCostsCard
        ownerId={user?.id}
        members={members.map((m) => ({ id: m.user_id, name: m.name || "Sem nome", isAdmin: m.is_admin }))}
      />

      <Card className="border-dashed">
        <CardContent className="flex items-start gap-3 p-4 text-sm text-muted-foreground">
          <Mail className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Convidados recebem um e-mail para definir a senha e já entram com o papel e os clientes escolhidos.
            Desativar bloqueia o acesso na hora e mantém o histórico da pessoa.
          </p>
        </CardContent>
      </Card>

      <InviteDialog
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        roles={roles.data ?? []}
        clients={(clients.data ?? []).filter((c) => !c.churned)}
        onDone={refresh}
      />

      {assignFor && (
        <AssignDialog
          member={assignFor}
          clients={(clients.data ?? []).filter((c) => !c.churned || assignFor.client_ids.includes(c.id))}
          onClose={() => setAssignFor(null)}
          onDone={refresh}
        />
      )}

      <AlertDialog open={!!roleChange} onOpenChange={(o) => !o && setRoleChange(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mudar o papel de {roleChange?.member.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Passa a ser {roleLabel.get(roleChange?.roleKey ?? "") ?? ""}. O que a pessoa vê muda na hora; ajustes por
              pessoa continuam valendo. Fica no registro de atividades.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={roleMut.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (roleChange) roleMut.mutate(roleChange);
              }}
            >
              Mudar papel
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!activeChange} onOpenChange={(o) => !o && setActiveChange(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {activeChange?.active ? `Desativar ${activeChange?.name}?` : `Reativar ${activeChange?.name}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {activeChange?.active
                ? "A pessoa perde o acesso na hora: não entra mais e não vê nenhum dado. Tarefas, horas e histórico continuam guardados."
                : "A pessoa volta a entrar com o mesmo papel e os mesmos clientes de antes."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={activeMut.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (activeChange) activeMut.mutate(activeChange);
              }}
              className={activeChange?.active ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : ""}
            >
              {activeChange?.active ? "Desativar" : "Reativar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function ClientChecklist({
  clients,
  selected,
  onToggle,
  disabled,
}: {
  clients: ClientRow[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  disabled?: boolean;
}) {
  const [q, setQ] = useState("");
  const shown = clients.filter((c) => clientLabel(c).toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className={`space-y-2 ${disabled ? "pointer-events-none opacity-50" : ""}`}>
      <Input placeholder="Buscar cliente" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar cliente" />
      <div className="max-h-64 space-y-1 overflow-y-auto rounded-md border p-2">
        {shown.length === 0 && <p className="p-2 text-sm text-muted-foreground">Nenhum cliente.</p>}
        {shown.map((c) => (
          <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted">
            <Checkbox checked={selected.has(c.id)} onCheckedChange={() => onToggle(c.id)} />
            <span>{clientLabel(c)}</span>
            {c.churned && <span className="text-xs text-muted-foreground">(encerrado)</span>}
          </label>
        ))}
      </div>
    </div>
  );
}

function InviteDialog({
  open,
  onOpenChange,
  roles,
  clients,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  roles: RoleRow[];
  clients: ClientRow[];
  onDone: () => void;
}) {
  const invite = useServerFn(inviteMember);
  const [email, setEmail] = useState("");
  const [roleKey, setRoleKey] = useState("social_media");
  const [seeAll, setSeeAll] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const isAdminRole = roleKey === "administrator";
  const mut = useMutation({
    mutationFn: async () =>
      invite({ data: { email, roleKey, seeAllClients: seeAll, clientIds: isAdminRole || seeAll ? [] : [...selected] } }),
    onSuccess: () => {
      toast.success("Convite enviado por e-mail");
      onOpenChange(false);
      setEmail("");
      setSelected(new Set());
      setSeeAll(false);
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Convidar pessoa</DialogTitle>
          <DialogDescription>A pessoa recebe um e-mail e já entra com o papel e os clientes escolhidos.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="invite-email">E-mail</Label>
            <Input id="invite-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="pessoa@exemplo.com" />
          </div>
          <div className="space-y-1.5">
            <Label>Papel</Label>
            <Select value={roleKey} onValueChange={setRoleKey}>
              <SelectTrigger aria-label="Papel">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="administrator">Administrador (tudo)</SelectItem>
                {roles.map((r) => (
                  <SelectItem key={r.key} value={r.key}>
                    {r.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {isAdminRole ? "Vê e faz tudo, inclusive financeiro e permissões." : roles.find((r) => r.key === roleKey)?.description}
            </p>
          </div>
          {!isAdminRole && (
            <>
              <label className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm">
                <span>
                  <span className="font-medium">Ver todos os clientes</span>
                  <span className="block text-xs text-muted-foreground">Sem isso, só vê os clientes marcados abaixo.</span>
                </span>
                <Switch checked={seeAll} onCheckedChange={setSeeAll} />
              </label>
              <div className="space-y-1.5">
                <Label>Clientes atribuídos</Label>
                <ClientChecklist
                  clients={clients}
                  selected={selected}
                  disabled={seeAll}
                  onToggle={(id) =>
                    setSelected((s) => {
                      const n = new Set(s);
                      if (n.has(id)) n.delete(id);
                      else n.add(id);
                      return n;
                    })
                  }
                />
              </div>
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button disabled={!email.includes("@") || mut.isPending} onClick={() => mut.mutate()}>
            {mut.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Enviar convite
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AssignDialog({
  member,
  clients,
  onClose,
  onDone,
}: {
  member: TeamMember;
  clients: ClientRow[];
  onClose: () => void;
  onDone: () => void;
}) {
  const { user } = useAuth();
  // atribuições vindas da ficha (responsável de atendimento/social/tráfego)
  const fromProfile = useQuery({
    queryKey: ["clients", "managed-by", member.user_id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clients")
        .select("id")
        .or(`account_manager_id.eq.${member.user_id},social_manager_id.eq.${member.user_id},traffic_manager_id.eq.${member.user_id}`);
      if (error) throw error;
      return new Set((data ?? []).map((c) => c.id));
    },
  });
  const managed = fromProfile.data ?? new Set<string>();
  const [seeAll, setSeeAll] = useState(member.see_all_clients);
  const [selected, setSelected] = useState<Set<string>>(new Set(member.client_ids));
  const [confirm, setConfirm] = useState(false);

  const mut = useMutation({
    mutationFn: async () => {
      const before = new Set(member.client_ids.filter((id) => !managed.has(id)));
      const after = new Set([...selected].filter((id) => !managed.has(id)));
      const add = [...after].filter((id) => !before.has(id));
      const remove = [...before].filter((id) => !after.has(id));
      if (remove.length) {
        const { error } = await supabase.from("client_team_members").delete().eq("user_id", member.user_id).in("client_id", remove);
        if (error) throw error;
      }
      if (add.length) {
        const { error } = await supabase
          .from("client_team_members")
          .insert(add.map((client_id) => ({ client_id, user_id: member.user_id, role_label: "Equipe", created_by: user?.id })));
        if (error) throw error;
      }
      if (seeAll !== member.see_all_clients) {
        const { error } = await supabase
          .from("member_access" as never)
          .upsert({ user_id: member.user_id, see_all_clients: seeAll, updated_by: user?.id, updated_at: new Date().toISOString() } as never, {
            onConflict: "user_id",
          });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("Clientes atribuídos atualizados");
      onDone();
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Clientes de {member.name}</DialogTitle>
          <DialogDescription>
            Só estes clientes aparecem para a pessoa: lista, calendário, busca, tarefas, notificações e IA.
          </DialogDescription>
        </DialogHeader>
        <label className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm">
          <span>
            <span className="font-medium">Ver todos os clientes</span>
            <span className="block text-xs text-muted-foreground">Inclui os clientes novos que entrarem.</span>
          </span>
          <Switch checked={seeAll} onCheckedChange={setSeeAll} />
        </label>
        <ClientChecklist
          clients={clients}
          selected={selected}
          disabled={seeAll}
          onToggle={(id) => {
            if (managed.has(id)) {
              toast.info("Esta pessoa é responsável na ficha do cliente. Troque o responsável lá para remover.");
              return;
            }
            setSelected((s) => {
              const n = new Set(s);
              if (n.has(id)) n.delete(id);
              else n.add(id);
              return n;
            });
          }}
        />
        {managed.size > 0 && (
          <p className="text-xs text-muted-foreground">
            {managed.size} cliente{managed.size > 1 ? "s vêm" : " vem"} da ficha (responsável de atendimento, social media ou tráfego).
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={mut.isPending} onClick={() => setConfirm(true)}>
            Salvar
          </Button>
        </DialogFooter>
        <AlertDialog open={confirm} onOpenChange={setConfirm}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Salvar os clientes de {member.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                O que a pessoa vê muda na hora. A mudança fica no registro de atividades.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Voltar</AlertDialogCancel>
              <AlertDialogAction
                onClick={(e) => {
                  e.preventDefault();
                  setConfirm(false);
                  mut.mutate();
                }}
              >
                Salvar
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
}
