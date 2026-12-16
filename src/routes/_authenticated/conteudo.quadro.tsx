import { createFileRoute } from "@tanstack/react-router";
import { PostsPage } from "@/components/posts/posts-page";
import { validatePostsSearch } from "@/lib/posts-sections";

export const Route = createFileRoute("/_authenticated/conteudo/quadro")({
  validateSearch: validatePostsSearch("quadro"),
  head: () => ({ meta: [{ title: "Quadro · Conteúdo · RSM Gestão de Marketing" }] }),
  component: () => <PostsPage section="quadro" />,
});
