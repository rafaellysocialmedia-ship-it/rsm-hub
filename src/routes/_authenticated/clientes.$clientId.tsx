import { MetaAdsPanel } from "@/components/traffic/meta-ads-panel";
import { currentClientOrigin } from "@/lib/brand";
import { PageSkeleton } from "@/components/skeletons";
import { ClientSwitcher } from "@/components/navigation/client-switcher";
import { Deliveries } from "@/components/workspace/deliveries";
import { toast } from "sonner";
import { InstagramConnectionCard } from "@/components/instagram/instagram-connection";
import { FacebookPageCard } from "@/components/instagram/facebook-page-card";
import { MeetingInviteButton } from "@/components/whatsapp/meeting-invite-button";
import { ClientResultsSummary } from "@/components/instagram/client-results-summary";
import { ClientCalendarPage } from "@/components/workspace/client-calendar";
import { ClientPortal } from "@/components/workspace/client-approvals";
import { AccountHeaderFacts } from "@/components/workspace/account-header-facts";
import { useFinanceAccess } from "@/hooks/use-finance";
import { ExitDetails } from "@/components/clients/exit-details";
import { ClientRequests } from "@/components/workspace/client-requests";
import { ClientOnboarding } from "@/components/workspace/client-onboarding";
import { FeedPreview } from "@/components/workspace/feed-preview";
import { ClientHoursCard } from "@/components/time/client-hours-card";
import { ClientReportHistory } from "@/components/reports/client-report-history";
import { RetentionWorkspace } from "@/components/retention/retention-workspace";
import { AccountActivity } from "@/components/workspace/account-activity";
import { ContractsCard } from "@/components/clients/contracts-card";
import { ChurnCard } from "@/components/clients/churn-card";
import { useState, type ReactNode } from "react";
import { ClientAlertChips } from "@/components/clients/client-alerts";
import { useStartViewAs } from "@/components/view-as";
import { ClientSetupChecklist } from "@/components/clients/client-setup-checklist";
import { useClientAlerts } from "@/hooks/use-client-alerts";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Plus,
  Pencil,
  Video,
  MoreHorizontal,
  FilePlus2,
  CreditCard,
  CalendarClock,
  Send,
  Copy,
  Eye,
  DoorOpen,
  Snowflake,
} from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import type { Client } from "@/lib/clients";

import { AccountOverview } from "@/components/workspace/account-overview";
import {
  AccountContents,
  AccountMeetings,
  AccountFiles,
  QueryState,
} from "@/components/workspace/account-panels";
import { AccountStrategy } from "@/components/workspace/account-strategy";
import { useAccountSync } from "@/hooks/use-account-workspace";
import { PortalSettingsCard } from "@/components/clients/portal-settings-card";
import { ClientFormDialog } from "@/components/clients/client-form-dialog";
import { PostEditorSheet } from "@/components/posts/post-editor-sheet";
import { TaskDialog } from "@/components/tasks/task-dialog";
import { MeetingDialog } from "@/components/meetings/meeting-dialog";
import { Card, CardContent } from "@/components/ui/card";
import type { Task } from "@/lib/tasks";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { JourneyCard } from "@/components/clients/journey-card";
import { InfoTab } from "@/components/management/info-tab";
import { ServicesTab } from "@/components/management/services-tab";
import { TeamTab } from "@/components/management/team-tab";
import { usePermissions } from "@/hooks/use-permissions";
import type { AccessArea } from "@/lib/access";
import { DocumentsTab } from "@/components/management/documents-tab";
import { DriveFolderCard } from "@/components/clients/drive-folder-card";
import { AccountsTab } from "@/components/management/accounts-tab";
import { IntegrationsTab } from "@/components/management/integrations-tab";
import { DigitalAssetsTab } from "@/components/management/digital-assets-tab";
import { TimelineTab } from "@/components/management/timeline-tab";
import { InternalChatTab } from "@/components/management/internal-chat-tab";
import { VaultPanel } from "@/components/vault/vault-panel";
import { ClientBriefingsTab } from "@/components/management/client-briefings-tab";
import { ClientFinanceTab } from "@/components/finance/client-finance-tab";
import { Client360Header } from "@/components/clients/client-360-header";
import { OnboardingChecklistCard } from "@/components/clients/onboarding-checklist-card";
import { EndContractDialog, ExitCard } from "@/components/clients/client-exit";
import { BrandIdentityCard } from "@/components/clients/brand-identity-card";
import { ClientContactsTab } from "@/components/clients/client-contacts-tab";
import { openExitOf, openFreezeOf, useClientExits, useClientFreezes } from "@/hooks/use-client-lifecycle";
import { FreezeCard, FreezeDialog, useCanFreeze } from "@/components/clients/client-freeze";
import { NegotiationTimeline } from "@/components/clients/negotiation-timeline";
import { useClientMargins } from "@/hooks/use-client-facts";
import { clientSituation, dateBR, EXIT_REASONS } from "@/lib/client-lifecycle";
import { pct } from "@/lib/profit";

export const Route = createFileRoute("/_authenticated/clientes/$clientId")({
  // Só ids de cliente (UUID) abrem a ficha; qualquer outro trecho (ex.: um endereço
  // antigo ou digitado errado) volta para a lista em vez de virar "cliente não encontrado".
  beforeLoad: ({ params }) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.clientId))
      throw redirect({ to: "/clientes", replace: true });
  },
  validateSearch: (
    search: Record<string, unknown>,
  ): { tab?: string; secao?: string; ig?: string; motivo?: string; fb?: string; fbstate?: string } => ({
    tab: typeof search.tab === "string" ? search.tab : undefined,
    secao: typeof search.secao === "string" ? search.secao : undefined,
    ig: typeof search.ig === "string" ? search.ig : undefined,
    motivo: typeof search.motivo === "string" ? search.motivo : undefined,
    fb: typeof search.fb === "string" ? search.fb : undefined,
    fbstate: typeof search.fbstate === "string" ? search.fbstate : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Cliente · RSM Gestão de Marketing" },
      {
        name: "description",
        content:
          "Cadastro mestre do cliente: informações, serviços, briefings, equipe, documentos, acessos e histórico.",
      },
    ],
  }),
  component: ClientMasterRoute,
  errorComponent: ({ error }) => (
    <div className="px-6 py-16 text-center text-sm text-muted-foreground">{error.message}</div>
  ),
  notFoundComponent: () => (
    <div className="px-6 py-16 text-center text-sm text-muted-foreground">
      Cliente não encontrado
    </div>
  ),
});

function ClientMasterRoute() {
  const { clientId } = Route.useParams();
  return <ClientMasterPage key={clientId} />;
}
/**
 * Ficha 360°: 8 abas (+ Cadastro). Cada aba agrupa as seções antigas, então os links
 * antigos (?tab=calendar, ?tab=finance…) continuam abrindo o lugar certo.
 */
const FICHA_TABS: { key: string; label: string; adminOnly?: boolean; items: [string, string][] }[] = [
  {
    key: "overview",
    label: "Visão geral",
    items: [
      ["overview", "Resumo"],
      ["demands", "Tarefas"],
      ["support", "Solicitações"],
      ["meetings", "Reuniões"],
      ["retention", "Saúde da conta"],
      ["history", "Histórico"],
    ],
  },
  {
    key: "content",
    label: "Conteúdo",
    items: [
      ["contents", "Produção"],
      ["calendar", "Calendário"],
      ["approvals", "Aprovações"],
      ["feed", "Prévia do feed"],
      ["onboarding", "Onboarding do portal"],
    ],
  },
  { key: "results", label: "Resultados", items: [["reports", "Relatórios e métricas"]] },
  { key: "strategy", label: "Estratégia", items: [["strategy", "Estratégia e identidade visual"]] },
  {
    key: "access",
    label: "Acessos",
    items: [
      ["accesses", "Cofre de senhas"],
      ["accounts", "Contas e redes"],
      ["integrations", "Instagram e integrações"],
      ["assets", "Ativos digitais"],
    ],
  },
  {
    key: "finance",
    label: "Financeiro",
    adminOnly: true,
    items: [
      ["finance", "Cobranças"],
      ["contract", "Contrato"],
      ["services", "Serviços e vencimentos"],
      ["hours", "Horas e margem"],
    ],
  },
  { key: "contacts", label: "Contatos", items: [["contacts", "Contatos"]] },
  { key: "files", label: "Arquivos", items: [["files", "Arquivos"]] },
  {
    key: "register",
    label: "Cadastro",
    items: [
      ["settings", "Dados do cadastro"],
      ["team", "Equipe atribuída"],
      ["portal", "Painel do cliente"],
      ["chat", "Chat interno"],
    ],
  },
];
/** Lote 16: itens da ficha que dependem de uma área (quem não tem, não vê a aba). */
const ITEM_AREA: Record<string, AccessArea> = {
  retention: "retencao",
  contents: "conteudo",
  calendar: "conteudo",
  feed: "conteudo",
  approvals: "aprovacoes",
  reports: "resultados",
  accesses: "acessos",
  meetings: "reunioes",
};
const LEGACY_SECTIONS = ["accounts", "assets", "integrations", "services", "team", "portal", "chat"];

function ClientMasterPage() {
  const { clientId } = Route.useParams();
  const { hasRole } = useAuth();
  const financeAccess = useFinanceAccess();
  const canEdit = hasRole("administrator") || hasRole("team");
  const isAdmin = hasRole("administrator");
  const viewAs = useStartViewAs();
  const { tab: requestedTab, secao, ig: igResult, motivo: igReason, fb: fbResult, fbstate: fbState } = Route.useSearch();
  const navigate = Route.useNavigate();
  // Compatibilidade com links antigos: ?tab=settings&secao=integrations, ?tab=documents…
  const tab =
    requestedTab === "settings" && secao && LEGACY_SECTIONS.includes(secao)
      ? secao
      : requestedTab === "documents"
        ? "files"
        : requestedTab || "overview";
  const setTab = (value: string) => {
    void navigate({ search: { tab: value }, replace: true });
  };
  const { level } = usePermissions();
  // Lote 16: botões de ação seguem a mesma regra do banco
  const canEditClient = isAdmin || level("clientes") >= 2;
  const canEditContent = isAdmin || level("conteudo") >= 2;
  const tabs = FICHA_TABS.filter((g) => !g.adminOnly || isAdmin)
    .map((g) => ({ ...g, items: g.items.filter(([v]) => !ITEM_AREA[v] || level(ITEM_AREA[v]) >= 1) }))
    .filter((g) => g.items.length > 0);
  const group = tabs.find((g) => g.items.some(([v]) => v === tab)) ?? tabs[0];
  const [editOpen, setEditOpen] = useState(false);
  const [postOpen, setPostOpen] = useState(false);
  const [meetingOpen, setMeetingOpen] = useState(false);
  const [taskOpen, setTaskOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const [freezeOpen, setFreezeOpen] = useState(false);
  const canFreeze = useCanFreeze();
  const openSettings = (section: string) => setTab(section === "info" ? "settings" : section);
  const openBillingSettings = () => setTab(isAdmin ? "services" : "settings");
  useAccountSync(canEdit ? clientId : undefined);
  const clientAlerts = useClientAlerts(clientId);
  const headerAlerts = clientAlerts.byClient.get(clientId)?.alerts ?? [];
  const exits = useClientExits(canEdit);
  const freezes = useClientFreezes(canEdit);
  const margins = useClientMargins();

  const { data: client, isLoading } = useQuery({
    queryKey: ["clients", clientId],
    enabled: canEdit,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clients")
        .select("*")
        .eq("id", clientId)
        .maybeSingle();
      if (error) throw error;
      return data as Client | null;
    },
  });

  if (!canEdit)
    return (
      <div className="p-8 text-sm text-muted-foreground">Esta área é exclusiva da equipe RSM.</div>
    );

  if (isLoading) {
    return <PageSkeleton />;
  }
  if (!client) {
    return (
      <div className="px-6 py-16 text-center">
        <p className="text-sm text-muted-foreground">Cliente não encontrado.</p>
        <Button asChild variant="outline" className="mt-4">
          <Link to="/clientes">Voltar</Link>
        </Button>
      </div>
    );
  }

  const journeyStage =
    (
      client as unknown as {
        journey_stage?: "closing" | "kickoff" | "onboarding" | "ongoing" | "renewal" | "offboarded";
      }
    ).journey_stage ?? "closing";
  const openExit = openExitOf(exits.data, client.id);
  const openFreeze = openFreezeOf(freezes.data, client.id);
  const situation =
    clientAlerts.ready && !exits.isLoading && !freezes.isLoading
      ? clientSituation(client, headerAlerts, openExit, openFreeze)
      : null;
  const lastExit = (exits.data ?? []).find((e) => e.client_id === client.id);
  const contactInfo = {
    id: client.id,
    name: client.name,
    responsible: client.responsible,
    email: client.email,
    whatsapp: client.whatsapp,
    phone: client.phone,
  };
  const margin = margins.map.get(client.id);

  const actions = (
    <>
      {!client.churned && (
        <>
          {tab !== "contents" && level("conteudo") >= 2 && (
            <Button size="sm" onClick={() => setPostOpen(true)}>
              <Plus className="mr-2 h-4 w-4" />
              Adicionar conteúdo
            </Button>
          )}
          {level("tarefas") >= 2 && (
            <Button size="sm" variant="outline" onClick={() => setTaskOpen(true)}>
              Nova demanda
            </Button>
          )}
        </>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="outline" aria-label="Abrir outras ações do cliente">
            <MoreHorizontal className="mr-2 h-4 w-4" />
            Mais ações
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          {!client.churned && (
            <>
              {isAdmin && financeAccess.canEdit && (
                <DropdownMenuItem onSelect={() => setTab("finance")}>
                  <CreditCard className="mr-2 h-4 w-4" />
                  Registrar pagamento
                </DropdownMenuItem>
              )}
              {isAdmin && (
                <DropdownMenuItem onSelect={openBillingSettings}>
                  <CalendarClock className="mr-2 h-4 w-4" />
                  Serviços e vencimentos
                </DropdownMenuItem>
              )}
              {Math.max(level("conteudo"), level("clientes")) >= 2 && (
                <DropdownMenuItem onSelect={() => setTab("files")}>
                  <FilePlus2 className="mr-2 h-4 w-4" />
                  Adicionar arquivo
                </DropdownMenuItem>
              )}
              {level("aprovacoes") >= 2 && (
                <DropdownMenuItem onSelect={() => setTab("contents")}>
                  <Send className="mr-2 h-4 w-4" />
                  Enviar para aprovação
                </DropdownMenuItem>
              )}
              {level("reunioes") >= 2 && (
                <DropdownMenuItem onSelect={() => setMeetingOpen(true)}>
                  <Video className="mr-2 h-4 w-4" />
                  Agendar reunião
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
            </>
          )}
          {isAdmin && (
            <DropdownMenuItem
              disabled={!client.user_id || !!viewAs.pending}
              onSelect={() => void viewAs.run({ clientId: client.id, key: client.id })}
            >
              <Eye className="mr-2 h-4 w-4" />
              {client.user_id ? "Ver como o cliente" : "Ver como o cliente (sem login vinculado)"}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            onSelect={() => {
              void navigator.clipboard.writeText(`${currentClientOrigin()}/portal`).then(
                () =>
                  toast.success(
                    "Link do portal copiado. O cliente deve entrar com seu próprio acesso.",
                  ),
                () => toast.error("Não foi possível copiar o link."),
              );
            }}
          >
            <Copy className="mr-2 h-4 w-4" />
            Copiar acesso ao portal
          </DropdownMenuItem>
          {level("clientes") >= 2 && (
            <DropdownMenuItem onSelect={() => setEditOpen(true)}>
              <Pencil className="mr-2 h-4 w-4" />
              Editar cliente
            </DropdownMenuItem>
          )}
          {!client.churned && !openExit && !openFreeze && !client.is_internal && canFreeze && (
            <DropdownMenuItem onSelect={() => setFreezeOpen(true)}>
              <Snowflake className="mr-2 h-4 w-4" />
              Congelar cliente
            </DropdownMenuItem>
          )}
          {!client.churned && !openExit && !openFreeze && !client.is_internal && isAdmin && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setEndOpen(true)}>
                <DoorOpen className="mr-2 h-4 w-4" />
                Encerrar contrato
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-5 sm:px-6 sm:py-6">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Link
          to="/clientes"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Clientes
        </Link>
        <ClientSwitcher id={client.id} name={client.name} tab={tab} />
      </div>
      <Client360Header client={client} situation={situation} actions={actions} onTab={setTab} reviewDate={openFreeze?.review_date ?? null} />

      <nav
        aria-label="Abas da ficha"
        className="sticky top-12 z-20 -mx-4 mt-3 border-b bg-background/95 px-4 backdrop-blur sm:-mx-6 sm:px-6"
      >
        <div className="relative flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist">
          {tabs.map((g) => {
            const active = g.key === group.key;
            return (
              <button
                key={g.key}
                type="button"
                role="tab"
                aria-selected={active}
                ref={(el) => {
                  // Só rola a barra de abas na horizontal (nunca a página).
                  const bar = el?.parentElement;
                  if (!active || !el || !bar) return;
                  if (el.offsetLeft < bar.scrollLeft || el.offsetLeft + el.offsetWidth > bar.scrollLeft + bar.clientWidth)
                    bar.scrollLeft = el.offsetLeft - 16;
                }}
                onClick={() => setTab(g.items[0][0])}
                className={`shrink-0 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  active
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {g.label}
              </button>
            );
          })}
        </div>
      </nav>
      {group.items.length > 1 && (
        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]" aria-label={`Seções de ${group.label}`}>
          {group.items.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-current={tab === value ? "page" : undefined}
              onClick={() => setTab(value)}
              className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                tab === value
                  ? "border-primary/40 bg-primary/10 text-primary"
                  : "bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <Tabs value={tab} onValueChange={setTab} className="mt-4">
        <TabsContent value="overview" className="mt-0 space-y-4">
          {openFreeze && <FreezeCard freeze={openFreeze} clientName={client.name} canManage={canFreeze} />}
          {openExit && <ExitCard exit={openExit} client={contactInfo} />}
          {client.onboarding_open && !client.churned && <OnboardingChecklistCard client={contactInfo} />}
          {!client.churned && tab === "overview" && headerAlerts.length > 0 && (
            <ClientAlertChips alerts={headerAlerts} max={6} />
          )}
          <ClientSetupChecklist
            client={client}
            compact
            onEdit={() => setEditOpen(true)}
            onSection={openSettings}
            onOpen={() => setTab("settings")}
          />
          <AccountOverview
            client={client}
            onTab={setTab}
            onConfigureBilling={openBillingSettings}
          />
          <OverviewSection
            title="Entregas por formato"
            hint="Distribuição do plano por formato e o que já foi produzido no mês"
          >
            <Deliveries clientId={client.id} canEdit={canEditContent && !client.churned} />
          </OverviewSection>
          <OverviewSection
            title="Jornada do cliente"
            hint={`Etapa atual: ${JOURNEY_LABELS[journeyStage]}`}
          >
            <JourneyCard clientId={client.id} currentStage={journeyStage} />
          </OverviewSection>
          <OverviewSection title="Mais detalhes da conta" hint="Responsável, contato, cliente desde, término do contrato">
            <AccountHeaderFacts client={client} onConfigureBilling={openBillingSettings} />
          </OverviewSection>
          {client.churned && (
            <OverviewSection
              title="Encerramento"
              hint={`${client.churn_date ? `Encerrado em ${dateBR(client.churn_date)}` : "Encerrado"}${client.churn_reason ? ` · ${client.churn_reason}` : ""}`}
            >
              <div className="space-y-4">
                {lastExit && lastExit.status === "closed" && (
                  <p className="text-sm text-muted-foreground">
                    Pedido em {dateBR(lastExit.requested_on)} · data final {dateBR(lastExit.end_date)} · motivo{" "}
                    {EXIT_REASONS[lastExit.reason]}
                    {lastExit.reason_text ? ` (${lastExit.reason_text})` : ""}
                  </p>
                )}
                <ChurnCard clientId={client.id} />
                <ExitDetails clientId={client.id} />
              </div>
            </OverviewSection>
          )}
        </TabsContent>
        <TabsContent value="support" className="mt-0">
          <ClientRequests clientId={client.id} canEdit={canEditClient || canEditContent} />
        </TabsContent>
        <TabsContent value="retention" className="mt-0">
          <RetentionWorkspace clientId={client.id} />
        </TabsContent>
        <TabsContent value="strategy" className="mt-0 space-y-4">
          <BrandIdentityCard clientId={client.id} clientName={client.name} logoPath={client.logo_url} canEdit={canEditClient || canEditContent} />
          <AccountStrategy clientId={client.id} canEdit={canEditClient || canEditContent} />
          <ClientBriefingsTab clientId={client.id} />
        </TabsContent>
        <TabsContent value="contents" className="mt-0">
          <AccountContents client={client} canEdit={canEditContent && !client.churned} />
        </TabsContent>
        <TabsContent value="calendar" className="mt-0">
          <ClientCalendarPage clientId={client.id} />
        </TabsContent>
        <TabsContent value="feed" className="mt-0">
          <FeedPreview clientId={client.id} name={client.name} logo={client.logo_url} />
        </TabsContent>
        <TabsContent value="onboarding" className="mt-0">
          <ClientOnboarding clientId={client.id} canEdit={canEditClient && !client.churned} />
        </TabsContent>
        <TabsContent value="approvals" className="mt-0">
          <ClientPortal clientId={client.id} />
        </TabsContent>
        <TabsContent value="demands" className="mt-0">
          <AccountDemands client={client} />
        </TabsContent>
        {isAdmin && (
          <>
            <TabsContent value="finance" className="mt-0 space-y-4">
              {openFreeze && <FreezeCard freeze={openFreeze} clientName={client.name} canManage={canFreeze} />}
              <NegotiationTimeline clientId={client.id} freezeId={openFreeze?.id ?? null} />
              <ClientFinanceTab clientId={client.id} onTab={setTab} />
            </TabsContent>
            <TabsContent value="contract" className="mt-0">
              <ContractsCard clientId={client.id} />
            </TabsContent>
            <TabsContent value="services" className="mt-0">
              <ServicesTab clientId={client.id} canEdit={isAdmin || level("financeiro") >= 2} />
            </TabsContent>
            <TabsContent value="hours" className="mt-0 space-y-4">
              <Card>
                <CardContent className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
                  <span className="text-muted-foreground">Margem do mês (horas, custos diretos e rateio dos fixos)</span>
                  <span className={`text-lg font-semibold ${margin != null && margin < 0 ? "text-red-600" : ""}`}>
                    {margins.isLoading ? "…" : pct(margin)}
                  </span>
                </CardContent>
              </Card>
              <ClientHoursCard
                clientId={client.id}
                internal={!!client.is_internal}
                plannedOverride={client.planned_hours_month ?? null}
              />
            </TabsContent>
          </>
        )}
        <TabsContent value="reports" className="mt-0 space-y-5">
          <MetaAdsPanel clientId={client.id} />
          <ClientResultsSummary clientId={client.id} onConnect={() => setTab("integrations")} />
          <ClientReportHistory clientId={client.id} />
          <h3 className="text-base font-medium">Arquivos de relatórios</h3>
          <AccountFiles clientId={client.id} reportsOnly />
        </TabsContent>
        <TabsContent value="meetings" className="mt-0 space-y-3">
          {(isAdmin || level("reunioes") >= 2) && !client.churned && (
            <div className="flex justify-end">
              <MeetingInviteButton clientId={client.id} clientName={client.name} />
            </div>
          )}
          <AccountMeetings
            clientId={client.id}
            clientName={client.name}
            canEdit={(isAdmin || level("reunioes") >= 2) && !client.churned}
          />
        </TabsContent>
        <TabsContent value="files" className="mt-0 space-y-4">
          <DriveFolderCard clientId={client.id} clientName={client.name} canEdit={canEditClient} />
          <AccountFiles clientId={client.id} />
          <DocumentsTab clientId={client.id} />
        </TabsContent>
        <TabsContent value="accesses" className="mt-0">
          <VaultPanel scope={{ clientId: client.id }} />
        </TabsContent>
        <TabsContent value="accounts" className="mt-0">
          <AccountsTab clientId={client.id} canEdit={canEditClient} />
        </TabsContent>
        <TabsContent value="assets" className="mt-0">
          <DigitalAssetsTab clientId={client.id} canEdit={canEditClient} />
        </TabsContent>
        <TabsContent value="integrations" className="mt-0 space-y-4">
          <InstagramConnectionCard clientId={client.id} clientName={client.name} igResult={igResult} igReason={igReason} />
          <FacebookPageCard clientId={client.id} fbResult={fbResult} fbReason={igReason} fbState={fbState} />
          <IntegrationsTab clientId={client.id} />
        </TabsContent>
        <TabsContent value="contacts" className="mt-0">
          <ClientContactsTab clientId={client.id} canEdit={canEditClient} fallback={contactInfo} />
        </TabsContent>
        <TabsContent value="history" className="mt-0 space-y-5">
          <AccountActivity clientId={client.id} />
          <TimelineTab clientId={client.id} />
        </TabsContent>
        <TabsContent value="settings" className="mt-0 space-y-4">
          <ClientSetupChecklist client={client} onEdit={() => setEditOpen(true)} onSection={openSettings} />
          {client.churned && <ChurnCard clientId={client.id} />}
          <InfoTab client={client} canEdit={canEditClient} />
        </TabsContent>
        <TabsContent value="team" className="mt-0">
          <TeamTab clientId={client.id} canEdit={isAdmin} />
        </TabsContent>
        <TabsContent value="portal" className="mt-0">
          <PortalSettingsCard clientId={client.id} />
        </TabsContent>
        <TabsContent value="chat" className="mt-0">
          <InternalChatTab clientId={client.id} />
        </TabsContent>
      </Tabs>
      <ClientFormDialog client={client} open={editOpen} onOpenChange={setEditOpen} />
      <EndContractDialog open={endOpen} onOpenChange={setEndOpen} clientId={client.id} clientName={client.name} />
      <FreezeDialog open={freezeOpen} onOpenChange={setFreezeOpen} clientId={client.id} clientName={client.name} />
      <PostEditorSheet
        clients={[client]}
        post={null}
        initial={{ client_id: client.id }}
        open={postOpen}
        onOpenChange={setPostOpen}
      />
      <MeetingDialog
        clients={[{ id: client.id, name: client.name }]}
        meeting={null}
        defaultClientId={client.id}
        open={meetingOpen}
        onOpenChange={setMeetingOpen}
      />
      <TaskDialog
        clients={[client]}
        task={null}
        defaultClientId={client.id}
        open={taskOpen}
        onOpenChange={setTaskOpen}
      />
    </div>
  );
}

const JOURNEY_LABELS = {
  closing: "Fechamento",
  kickoff: "Kickoff",
  onboarding: "Onboarding",
  ongoing: "Acompanhamento",
  renewal: "Renovação",
  offboarded: "Encerrado",
} as const;

/** Bloco secundário da visão geral: fica recolhido para a página não virar uma lista longa. */
function OverviewSection({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <details className="rsm-account-details group rounded-xl border bg-card">
      <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-4 py-3 hover:bg-muted/50">
        <span className="text-sm font-semibold">{title}</span>
        {hint && <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{hint}</span>}
        <svg
          className="ml-auto size-4 shrink-0 text-muted-foreground transition-transform"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <div className="border-t p-3 sm:p-4">{children}</div>
    </details>
  );
}

function AccountDemands({ client }: { client: Client }) {
  const [editing, setEditing] = useState<Task | null>(null);
  const query = useQuery({
    queryKey: ["tasks", "client", client.id, "all"],
    refetchInterval: 30000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tasks")
        .select("*")
        .eq("client_id", client.id)
        .order("due_date", { ascending: true, nullsFirst: false });
      if (error) throw error;
      return (data ?? []) as Task[];
    },
  });
  return (
    <>
      <QueryState
        loading={query.isLoading}
        error={query.error}
        empty={!query.data?.length}
        emptyState={{
          title: "Nenhuma tarefa para este cliente",
          description: "Tarefas da equipe ligadas a esta conta aparecem aqui.",
          actions: [{ label: "Ver tarefas da equipe", render: <Link to="/tarefas" search={{ de: "equipe" }}>Ver tarefas da equipe</Link> }],
        }}
      >
        <div className="space-y-3">
          {query.data?.map((task) => (
            <Card key={task.id}>
              <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <p className="font-medium">{task.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {
                      {
                        todo: "A fazer",
                        production: "Produção",
                        waiting_client: "Aguardando cliente",
                        review: "Revisão",
                        done: "Concluída",
                      }[task.status]
                    }{" "}
                    ·{" "}
                    {task.due_date
                      ? new Date(task.due_date).toLocaleDateString("pt-BR")
                      : "Prazo a definir"}
                  </p>
                </div>
                <Button variant="outline" onClick={() => setEditing(task)}>
                  Abrir demanda
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      </QueryState>
      <TaskDialog
        clients={[client]}
        task={editing}
        open={!!editing}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      />
    </>
  );
}
