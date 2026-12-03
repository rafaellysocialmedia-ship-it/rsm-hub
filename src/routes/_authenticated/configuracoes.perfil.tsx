import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Loader2,
  Save,
  Upload,
  Trash2,
  Bell,
  Building2,
  User as UserIcon,
  Palette,
  CircleDollarSign,
  CreditCard,
  ShieldCheck,
} from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useTheme } from "@/components/theme-provider";
import { useFinanceAccess, usePaymentMethods } from "@/hooks/use-finance";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/_authenticated/configuracoes/perfil")({
  head: () => ({
    meta: [
      { title: "Configurações · RSM Gestão de Marketing" },
      { name: "description", content: "Ajuste perfil, workspace, financeiro, notificações e aparência." },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole("administrator");

  return (
    <div className="flex flex-col gap-6 p-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Perfil</h1>
        <p className="text-sm text-muted-foreground">Seus dados, foto, senha, notificações e aparência.</p>
      </header>

      <Tabs defaultValue="profile" className="w-full">
        <TabsList className="flex h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="profile"><UserIcon className="mr-1.5 h-3.5 w-3.5" /> Perfil</TabsTrigger>
          {isAdmin && <TabsTrigger value="workspace"><Building2 className="mr-1.5 h-3.5 w-3.5" /> Espaço de trabalho</TabsTrigger>}
          {isAdmin && <TabsTrigger value="finance"><CircleDollarSign className="mr-1.5 h-3.5 w-3.5" /> Financeiro</TabsTrigger>}
          <TabsTrigger value="notifications"><Bell className="mr-1.5 h-3.5 w-3.5" /> Notificações</TabsTrigger>
          <TabsTrigger value="appearance"><Palette className="mr-1.5 h-3.5 w-3.5" /> Aparência</TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="mt-4"><ProfileTab /></TabsContent>
        {isAdmin && <TabsContent value="workspace" className="mt-4"><WorkspaceTab /></TabsContent>}
        {isAdmin && <TabsContent value="finance" className="mt-4"><FinanceSettingsTab /></TabsContent>}
        <TabsContent value="notifications" className="mt-4"><NotificationsTab /></TabsContent>
        <TabsContent value="appearance" className="mt-4"><AppearanceTab /></TabsContent>
      </Tabs>
    </div>
  );
}

function ProfileTab() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { data: profile } = useQuery({
    queryKey: ["profile", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("*").eq("id", user!.id).single();
      if (error) throw error;
      return data;
    },
    enabled: !!user,
  });

  const [form, setForm] = useState({ name: "", cargo: "", phone: "", company: "", avatar_url: "" });
  useEffect(() => {
    if (profile) {
      setForm({
        name: profile.name ?? "",
        cargo: profile.cargo ?? "",
        phone: profile.phone ?? "",
        company: profile.company ?? "",
        avatar_url: profile.avatar_url ?? "",
      });
    }
  }, [profile]);

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("profiles").update({ ...form, avatar_url: form.avatar_url || null }).eq("id", user!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Perfil atualizado");
      qc.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const fileRef = useRef<HTMLInputElement>(null);
  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (!file.type.startsWith("image/")) throw new Error("Escolha uma imagem (PNG, JPG ou WebP).");
      if (file.size > 2 * 1024 * 1024) throw new Error("A foto pode ter no máximo 2 MB.");
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
      const path = `${user!.id}/avatar-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from("avatars").upload(path, file, { contentType: file.type, upsert: true });
      if (error) throw error;
      const url = supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
      const { error: e2 } = await supabase.from("profiles").update({ avatar_url: url }).eq("id", user!.id);
      if (e2) throw e2;
      return url;
    },
    onSuccess: (url) => {
      setForm((f) => ({ ...f, avatar_url: url }));
      toast.success("Foto atualizada");
      qc.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const removePhoto = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("profiles").update({ avatar_url: null }).eq("id", user!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      setForm((f) => ({ ...f, avatar_url: "" }));
      toast.success("Foto removida");
      qc.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const [newPassword, setNewPassword] = useState("");
  const changePwd = useMutation({
    mutationFn: async () => {
      if (newPassword.length < 6) throw new Error("Mínimo 6 caracteres");
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Senha alterada");
      setNewPassword("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Perfil pessoal</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-4">
          <Avatar className="h-16 w-16">
            {form.avatar_url && <AvatarImage src={form.avatar_url} />}
            <AvatarFallback>{(form.name || user?.email || "?").slice(0, 2).toUpperCase()}</AvatarFallback>
          </Avatar>
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="sr-only"
              aria-label="Escolher foto de perfil"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) upload.mutate(file);
                e.target.value = "";
              }}
            />
            <Button type="button" variant="outline" className="gap-2" onClick={() => fileRef.current?.click()} disabled={upload.isPending}>
              {upload.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Enviar foto
            </Button>
            {form.avatar_url && (
              <Button type="button" variant="ghost" className="gap-2" onClick={() => removePhoto.mutate()} disabled={removePhoto.isPending}>
                <Trash2 className="h-4 w-4" /> Remover foto
              </Button>
            )}
            <p className="w-full text-xs text-muted-foreground">PNG, JPG ou WebP, até 2 MB.</p>
          </div>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Nome"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="E-mail"><Input value={user?.email ?? ""} disabled /></Field>
          <Field label="Cargo"><Input value={form.cargo} onChange={(e) => setForm({ ...form, cargo: e.target.value })} /></Field>
          <Field label="Telefone"><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <Field label="Empresa"><Input value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} /></Field>
        </div>
        <div className="flex justify-end">
          <Button onClick={() => save.mutate()} disabled={save.isPending} className="gap-2">
            {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Salvar perfil
          </Button>
        </div>
        <div className="border-t pt-4">
          <p className="mb-2 text-sm font-medium">Alterar senha</p>
          <div className="flex gap-2">
            <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Nova senha (mín. 6)" />
            <Button variant="outline" onClick={() => changePwd.mutate()} disabled={changePwd.isPending || newPassword.length < 6}>Alterar senha</Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function WorkspaceTab() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { data: ws } = useQuery({
    queryKey: ["workspace-settings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("workspace_settings").select("*").eq("id", 1).single();
      if (error) throw error;
      return data;
    },
  });

  const [form, setForm] = useState({ name: "", logo_url: "", timezone: "America/Sao_Paulo", primary_color: "" });
  useEffect(() => {
    if (ws) {
      setForm({
        name: ws.name ?? "",
        logo_url: ws.logo_url ?? "",
        timezone: ws.timezone ?? "America/Sao_Paulo",
        primary_color: ws.primary_color ?? "",
      });
    }
  }, [ws]);

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("workspace_settings")
        .update({ ...form, updated_by: user?.id ?? null })
        .eq("id", 1);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Espaço de trabalho atualizado");
      qc.invalidateQueries({ queryKey: ["workspace-settings"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Espaço de trabalho</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Nome do espaço de trabalho"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="URL do logo"><Input value={form.logo_url} onChange={(e) => setForm({ ...form, logo_url: e.target.value })} placeholder="https://..." /></Field>
          <Field label="Fuso horário">
            <Select value={form.timezone} onValueChange={(v) => setForm({ ...form, timezone: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="America/Sao_Paulo">São Paulo (BRT)</SelectItem>
                <SelectItem value="America/Manaus">Manaus (AMT)</SelectItem>
                <SelectItem value="America/Rio_Branco">Rio Branco (ACT)</SelectItem>
                <SelectItem value="America/New_York">Nova York (EST)</SelectItem>
                <SelectItem value="Europe/Lisbon">Lisboa (WET)</SelectItem>
                <SelectItem value="UTC">UTC</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Cor primária (hex)"><Input value={form.primary_color} onChange={(e) => setForm({ ...form, primary_color: e.target.value })} placeholder="#42145D" /></Field>
        </div>
        <div className="flex justify-end">
          <Button onClick={() => save.mutate()} disabled={save.isPending} className="gap-2">
            {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Salvar espaço de trabalho
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function FinanceSettingsTab() {
  const access = useFinanceAccess();
  const { data: methods = [] } = usePaymentMethods();
  const defaultMethod = methods.find((m) => m.is_default);

  const permissions: [string, boolean][] = [
    ["Visualizar financeiro", access.canView],
    ["Criar cobranças", access.canCreate],
    ["Editar e registrar pagamentos", access.canEdit],
    ["Cancelar cobranças", access.canCancel],
    ["Configurar formas de pagamento", access.canConfigure],
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CreditCard className="h-4 w-4 text-primary" /> Cobrança e pagamentos
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Forma padrão</span>
            <span className="font-medium">{defaultMethod?.label ?? "Não definida"}</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Formas ativas</span>
            <span className="font-medium">{methods.filter((m) => m.is_active).length}</span>
          </div>
          <p className="text-xs text-muted-foreground">
            As formas de pagamento não aparecem mais no menu do Financeiro. Elas ficam centralizadas aqui.
          </p>
          {access.canConfigure && (
            <Button asChild variant="outline" size="sm">
              <Link to="/configuracoes/formas-de-pagamento">Gerenciar formas de pagamento</Link>
            </Button>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4 text-primary" /> Permissões financeiras
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {permissions.map(([label, ok]) => (
            <div key={label} className="flex items-center justify-between text-sm">
              <span>{label}</span>
              <Badge variant="outline" className={ok ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-600" : "text-muted-foreground"}>
                {ok ? "Liberado" : "Bloqueado"}
              </Badge>
            </div>
          ))}
          <Button asChild variant="outline" size="sm" className="mt-2">
            <Link to="/configuracoes/permissoes">Gerenciar permissões</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function NotificationsTab() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { data: prefs } = useQuery({
    queryKey: ["notif-prefs", user?.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("notification_preferences")
        .select("*")
        .eq("user_id", user!.id)
        .maybeSingle();
      return data ?? {
        notify_approvals: true,
        notify_comments: true,
        notify_tasks: true,
        notify_publish: true,
        notify_files: true,
      };
    },
    enabled: !!user,
  });

  const [form, setForm] = useState({
    notify_approvals: true,
    notify_comments: true,
    notify_tasks: true,
    notify_publish: true,
    notify_files: true,
  });

  useEffect(() => {
    if (prefs) {
      setForm({
        notify_approvals: prefs.notify_approvals,
        notify_comments: prefs.notify_comments,
        notify_tasks: prefs.notify_tasks,
        notify_publish: prefs.notify_publish,
        notify_files: prefs.notify_files,
      });
    }
  }, [prefs]);

  const save = useMutation({
    mutationFn: async (patch: Partial<typeof form>) => {
      const next = { ...form, ...patch };
      setForm(next);
      const { error } = await supabase
        .from("notification_preferences")
        .upsert({ user_id: user!.id, ...next });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notif-prefs"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const items: [keyof typeof form, string, string][] = [
    ["notify_approvals", "Aprovações", "Quando um cliente aprova, rejeita ou pede alterações"],
    ["notify_comments", "Comentários", "Novos comentários em publicações"],
    ["notify_tasks", "Tarefas", "Novas atribuições e prazos"],
    ["notify_publish", "Publicações", "Quando um post é agendado ou publicado"],
    ["notify_files", "Arquivos", "Novos arquivos na biblioteca"],
  ];

  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Notificações</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {items.map(([k, label, desc]) => (
          <div key={k} className="flex items-center justify-between rounded-lg border border-border/60 p-3">
            <div>
              <p className="text-sm font-medium">{label}</p>
              <p className="text-xs text-muted-foreground">{desc}</p>
            </div>
            <Switch checked={form[k]} onCheckedChange={(v) => save.mutate({ [k]: v } as never)} />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function AppearanceTab() {
  const { theme, setTheme } = useTheme();
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Aparência</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between rounded-lg border border-border/60 p-3">
          <div>
            <p className="text-sm font-medium">Tema</p>
            <p className="text-xs text-muted-foreground">Escolha entre claro, escuro ou seguir o sistema</p>
          </div>
          <Select value={theme} onValueChange={(v) => setTheme(v as "light" | "dark" | "system")}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="light">Claro</SelectItem>
              <SelectItem value="dark">Escuro</SelectItem>
              <SelectItem value="system">Sistema</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardContent>
    </Card>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label className="text-xs">{label}</Label>{children}</div>;
}
