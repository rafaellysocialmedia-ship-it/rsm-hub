import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, FolderOpen, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { checkDriveFolderUrl, DRIVE_FOLDER_TYPE } from "@/lib/drive-folder";
import { SectionCard } from "@/components/management/master-shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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

type DriveRow = { id: string; url: string | null };

/**
 * Pasta do cliente no Google Drive (só equipe). Fica em client_digital_assets com
 * asset_type "drive_folder" e visible_to_client = false: um registro por cliente,
 * que é atualizado quando o link é trocado.
 */
export function DriveFolderCard({ clientId, canEdit }: { clientId: string; canEdit: boolean }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const queryKey = ["client-drive-folder", clientId];
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const { data: folder, isLoading } = useQuery({
    queryKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("client_digital_assets")
        .select("id, url")
        .eq("client_id", clientId)
        .eq("asset_type", DRIVE_FOLDER_TYPE)
        .order("created_at", { ascending: true })
        .limit(1);
      if (error) throw error;
      return ((data ?? [])[0] ?? null) as DriveRow | null;
    },
  });

  const save = useMutation({
    mutationFn: async (url: string) => {
      if (folder) {
        const { error } = await supabase
          .from("client_digital_assets")
          .update({ url, visible_to_client: false, status: "active" } as never)
          .eq("id", folder.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("client_digital_assets").insert({
          client_id: clientId,
          asset_type: DRIVE_FOLDER_TYPE,
          label: "Pasta no Drive",
          provider: "Google Drive",
          url,
          status: "active",
          visible_to_client: false,
          created_by: user?.id ?? null,
        } as never);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey });
      toast.success(folder ? "Link da pasta atualizado" : "Pasta do Drive ligada ao cliente");
      setEditing(false);
      setValue("");
      setError(null);
    },
    onError: () => toast.error("Não foi possível salvar o link. Tente novamente."),
  });

  const remove = useMutation({
    mutationFn: async () => {
      if (!folder) return;
      const { error } = await supabase.from("client_digital_assets").delete().eq("id", folder.id);
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey });
      toast.success("Link da pasta removido");
      setConfirmRemove(false);
    },
    onError: () => toast.error("Não foi possível remover o link."),
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const check = checkDriveFolderUrl(value);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    if (folder?.url === check.url) {
      setEditing(false);
      setValue("");
      setError(null);
      return;
    }
    save.mutate(check.url);
  }

  const showForm = canEdit && (editing || (!isLoading && !folder?.url));

  return (
    <SectionCard
      title="Pasta no Drive"
      description="Documentos, identidade visual, criativos, relatórios e reuniões do cliente. Só a equipe vê."
    >
      {isLoading ? (
        <div className="h-10 animate-pulse rounded-lg bg-muted" />
      ) : (
        <div className="space-y-3">
          {folder?.url && !editing && (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-3 rounded-lg border bg-muted/40 px-3 py-2.5">
                <FolderOpen className="size-5 shrink-0 text-primary" aria-hidden />
                <span className="min-w-0 truncate text-sm text-muted-foreground" title={folder.url}>
                  {folder.url.replace("https://", "")}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button asChild className="min-w-0 flex-1 sm:flex-none">
                  <a href={folder.url} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="mr-2 size-4" aria-hidden />
                    Abrir no Drive
                  </a>
                </Button>
                {canEdit && (
                  <>
                    <Button
                      variant="outline"
                      onClick={() => {
                        setValue(folder.url ?? "");
                        setError(null);
                        setEditing(true);
                      }}
                    >
                      <Pencil className="mr-2 size-4" aria-hidden />
                      Trocar
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="shrink-0"
                      aria-label="Remover link da pasta"
                      onClick={() => setConfirmRemove(true)}
                    >
                      <Trash2 className="size-4 text-muted-foreground" aria-hidden />
                    </Button>
                  </>
                )}
              </div>
            </div>
          )}

          {!folder?.url && !canEdit && (
            <p className="text-sm text-muted-foreground">Nenhuma pasta do Drive ligada a este cliente ainda.</p>
          )}

          {showForm && (
            <form onSubmit={submit} className="space-y-2" noValidate>
              {!folder?.url && (
                <p className="text-sm text-muted-foreground">
                  Este cliente ainda não tem pasta ligada. No Drive, abra a pasta do cliente, copie o link e cole abaixo.
                </p>
              )}
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  value={value}
                  onChange={(e) => {
                    setValue(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="https://drive.google.com/drive/folders/..."
                  inputMode="url"
                  autoComplete="off"
                  aria-label="Link da pasta no Drive"
                  aria-invalid={!!error}
                  aria-describedby={error ? "drive-folder-error" : undefined}
                  className="flex-1"
                />
                <div className="flex gap-2">
                  <Button type="submit" disabled={save.isPending || !value.trim()} className="flex-1 sm:flex-none">
                    {save.isPending ? "Salvando…" : "Salvar"}
                  </Button>
                  {editing && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        setEditing(false);
                        setValue("");
                        setError(null);
                      }}
                    >
                      Cancelar
                    </Button>
                  )}
                </div>
              </div>
              {error && (
                <p id="drive-folder-error" role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </form>
          )}
        </div>
      )}

      <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover o link da pasta?</AlertDialogTitle>
            <AlertDialogDescription>
              Só o link sai da ficha do cliente. A pasta e os arquivos continuam no Google Drive.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => remove.mutate()} disabled={remove.isPending}>
              Remover link
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SectionCard>
  );
}
