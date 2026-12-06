import { createFileRoute } from "@tanstack/react-router";
import { RetentionWorkspace } from "@/components/retention/retention-workspace";
import { RetentionExitReport } from "@/components/clients/retention-exit-report";
import { FreezeReport } from "@/components/clients/freeze-report";
import { useAuth } from "@/hooks/use-auth";

export const Route = createFileRoute("/_authenticated/clientes/retencao")({
  head: () => ({ meta: [{ title: "Central de Retenção · RSM" }] }),
  component: RetentionPage,
});

function RetentionPage() {
  const { hasRole } = useAuth();
  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <RetentionWorkspace />
      {hasRole("administrator") && <FreezeReport />}
      {hasRole("administrator") && <RetentionExitReport />}
    </div>
  );
}
