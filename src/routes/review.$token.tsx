import { createFileRoute } from "@tanstack/react-router";
import { PublicReview } from "@/components/approval/public-review";

/** Link de aprovação (post ou mês). Público: o token basta (Lote 8). */
export const Route = createFileRoute("/review/$token")({
  head: () => ({
    meta: [
      { title: "Aprovação de conteúdos · RSM" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: ReviewPage,
});

function ReviewPage() {
  const { token } = Route.useParams();
  return <PublicReview token={token} />;
}
