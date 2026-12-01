import { useEffect, useState } from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { DEFAULT_APPROVAL_MESSAGE } from "@/lib/approval-message";

type Settings = {
  require_login_to_approve?: boolean;
  reminder_email_enabled?: boolean;
  approval_message?: string | null;
} | null;

/** Configurações do link de aprovação por cliente (Lote 8). */
export function ApprovalLinkSettings({
  settings,
  onChange,
  saving,
}: {
  clientId: string;
  settings: Settings;
  onChange: (patch: Record<string, boolean | string | null>) => void;
  saving: boolean;
}) {
  const saved = settings?.approval_message ?? "";
  const [draft, setDraft] = useState(saved || DEFAULT_APPROVAL_MESSAGE);
  useEffect(() => setDraft(saved || DEFAULT_APPROVAL_MESSAGE), [saved]);
  const dirty = draft.trim() !== (saved || DEFAULT_APPROVAL_MESSAGE).trim();

  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold">Aprovação por link</p>
      <Row
        id="require_login_to_approve"
        label="Exigir login para aprovar"
        desc="Desligado: o link basta, e a pessoa informa o nome. Ligado: precisa entrar no portal."
        checked={!!settings?.require_login_to_approve}
        disabled={!settings || saving}
        onChange={(v) => onChange({ require_login_to_approve: v })}
      />
      <Row
        id="reminder_email_enabled"
        label="Lembrete automático por e-mail"
        desc="Se o cliente não responder em 48 h, ele recebe um e-mail com um link novo."
        checked={settings?.reminder_email_enabled ?? true}
        disabled={!settings || saving}
        onChange={(v) => onChange({ reminder_email_enabled: v })}
      />
      <div className="space-y-1.5">
        <Label htmlFor="approval_message" className="text-sm font-medium">Mensagem de envio</Label>
        <p className="text-xs text-muted-foreground">
          Use {"{nome}"}, {"{mes}"}, {"{quantidade}"}, {"{link}"} e {"{prazo}"} (hoje + 2 dias úteis).
        </p>
        <Textarea id="approval_message" rows={6} value={draft} onChange={(e) => setDraft(e.target.value)} />
        <div className="flex justify-end gap-2">
          {saved && (
            <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => onChange({ approval_message: null })}>
              Voltar ao padrão
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            disabled={!dirty || saving || !draft.includes("{link}")}
            onClick={() => onChange({ approval_message: draft.trim() === DEFAULT_APPROVAL_MESSAGE.trim() ? null : draft.trim() })}
          >
            Salvar mensagem
          </Button>
        </div>
        {!draft.includes("{link}") && <p className="text-xs text-destructive">A mensagem precisa ter {"{link}"}.</p>}
      </div>
    </div>
  );
}

function Row({ id, label, desc, checked, disabled, onChange }: { id: string; label: string; desc: string; checked: boolean; disabled: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <div className="min-w-0">
        <Label htmlFor={id} className="text-sm font-medium">{label}</Label>
        <p className="text-xs text-muted-foreground">{desc}</p>
      </div>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}
