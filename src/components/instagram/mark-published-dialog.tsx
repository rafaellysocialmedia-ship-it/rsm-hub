import { useState } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** "Marcar como publicado": pede o link do post no Instagram (opcional) para ligar as métricas. */
export function MarkPublishedDialog({ postId, onCancel, onConfirm }: { postId: string; onCancel: () => void; onConfirm: () => void }) {
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirm = async () => {
    setError(null);
    if (link.trim()) {
      setBusy(true);
      const { error } = await supabase.rpc("set_post_instagram_link", { _post_id: postId, _permalink: link.trim() });
      setBusy(false);
      if (error) {
        setError(error.message);
        return;
      }
    }
    onConfirm();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Marcar como publicado</DialogTitle>
          <DialogDescription>
            Se quiser, cole o link do post no Instagram. Assim as métricas são ligadas a este post sem precisar confirmar depois.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="ig-link">Link do post no Instagram (opcional)</Label>
          <Input
            id="ig-link"
            inputMode="url"
            placeholder="https://www.instagram.com/p/…"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            className="min-h-11"
          />
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <p className="text-xs text-muted-foreground">Sem link, o RSM liga sozinho pela data, hora e começo da legenda.</p>
        </div>
        <DialogFooter>
          <Button variant="outline" className="min-h-11" onClick={onCancel} disabled={busy}>
            Cancelar
          </Button>
          <Button className="min-h-11" onClick={confirm} disabled={busy}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Marcar como publicado
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
