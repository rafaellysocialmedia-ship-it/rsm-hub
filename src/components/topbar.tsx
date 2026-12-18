import { useBrand } from "@/hooks/use-brand";
import { TopbarTimeActions } from "@/components/time/quick-log";
import { areaForPath, portalNavigation } from "@/lib/navigation";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { Eye, LogOut, Settings, User as UserIcon } from "lucide-react";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ThemeToggle } from "@/components/theme-toggle";
import { NotificationsMenu } from "@/components/notifications-menu";
import { useAuth } from "@/hooks/use-auth";
import { useState } from "react";
import { ViewAsDialog } from "@/components/view-as";

const roleLabel: Record<string, string> = {
  administrator: "Administrador",
  team: "Equipe",
  client: "Cliente",
};

export function AccountMenu({ compact = false }: { compact?: boolean }) {
  const { profile, roles, signOut, user, hasRole } = useAuth();
  const isStaff = hasRole("administrator") || hasRole("team");
  const isAdmin = hasRole("administrator");
  const navigate = useNavigate();
  const initials = (profile?.name ?? user?.email ?? "?")
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const primaryRole = roles[0];
  const [viewAsOpen, setViewAsOpen] = useState(false);

  const handleLogout = async () => {
    await signOut();
    navigate({ to: "/auth" });
  };

  return (
    <div className={compact ? "flex flex-col items-start gap-1" : "flex items-center gap-1"}>
      <ThemeToggle />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" aria-label="Menu do perfil" className="h-11 gap-2 px-2">
            <Avatar className="h-7 w-7">
              <AvatarImage src={profile?.avatar_url ?? undefined} alt={profile?.name ?? ""} />
              <AvatarFallback className="text-xs">{initials}</AvatarFallback>
            </Avatar>
            {!compact && (
              <span className="max-w-32 truncate text-sm font-medium">
                {profile?.name ?? user?.email}
              </span>
            )}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="flex flex-col">
            <span className="text-sm font-medium">{profile?.name ?? "Sem nome"}</span>
            <span className="text-xs font-normal text-muted-foreground">{user?.email}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {/* Cliente só usa o portal; perfil e configurações são da equipe. */}
          {isStaff && (
            <>
              <DropdownMenuItem onClick={() => navigate({ to: "/configuracoes/perfil" })}>
                <UserIcon className="mr-2 h-4 w-4" /> Perfil
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate({ to: "/configuracoes/perfil" })}>
                <Settings className="mr-2 h-4 w-4" /> Configurações
              </DropdownMenuItem>
            </>
          )}
          {isAdmin && (
            <DropdownMenuItem onClick={() => setViewAsOpen(true)}>
              <Eye className="mr-2 h-4 w-4" /> Ver como cliente ou equipe
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />

          <DropdownMenuItem
            onClick={handleLogout}
            className="text-destructive focus:text-destructive"
          >
            <LogOut className="mr-2 h-4 w-4" /> Sair
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {isAdmin && <ViewAsDialog open={viewAsOpen} onOpenChange={setViewAsOpen} />}
    </div>
  );
}

export function Topbar() {
  const loc = useRouterState({ select: (s) => s.location });
  const { hasRole } = useAuth();
  const staff = hasRole("administrator") || hasRole("team");
  const brand = useBrand();
  const tab = String((loc.search as Record<string, unknown>).tab ?? "home");
  const label = staff
    ? areaForPath(loc.pathname)?.label
    : (portalNavigation.find(([, t]) => t === tab)?.[0] ??
      (["approvals", "calendar", "feed"].includes(tab) ? "Conteúdos" : "Portal do cliente"));
  return (
    <header className="sticky top-0 z-30 flex h-12 items-center gap-3 border-b border-border/70 bg-background px-4">
      <SidebarTrigger aria-label="Abrir menu de navegação" className="h-9 w-9 md:hidden" />
      <span className="truncate text-sm font-medium">{label ?? (staff ? "RSM Marketing" : brand.agency_name)}</span>
      <div className="ml-auto flex items-center gap-2">
        <TopbarTimeActions />
        <NotificationsMenu />
      </div>
    </header>
  );
}
