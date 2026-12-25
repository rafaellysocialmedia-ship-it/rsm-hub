import type { ReactNode } from "react";

export const LEGAL_CONTACT_EMAIL = "rafaellysocialmedia@gmail.com";
export const LEGAL_UPDATED = "25 de dezembro de 2026";

/** Layout simples das páginas públicas de política (privacidade, exclusão de dados). */
export function LegalPage({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto max-w-3xl px-5 py-10 sm:py-14">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">RSM Hub · Rafaelly Social Media</p>
        <h1 className="mt-2 text-2xl font-semibold sm:text-3xl">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Atualizada em {LEGAL_UPDATED}</p>
        <p className="mt-6 text-base leading-relaxed">{intro}</p>
        <div className="legal mt-8 space-y-8 text-[15px] leading-relaxed [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:mt-1 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:space-y-1 [&_ol]:pl-5 [&_a]:text-primary [&_a]:underline">
          {children}
        </div>
        <footer className="mt-12 border-t pt-6 text-sm text-muted-foreground">
          Dúvidas: <a className="text-primary underline" href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a> ·{" "}
          <a className="underline" href="/privacidade">Política de privacidade</a> ·{" "}
          <a className="underline" href="/exclusao-de-dados">Exclusão de dados</a>
        </footer>
      </div>
    </main>
  );
}
