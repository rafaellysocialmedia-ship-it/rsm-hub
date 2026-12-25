import { createFileRoute } from "@tanstack/react-router";
import { LEGAL_CONTACT_EMAIL, LegalPage } from "@/components/legal/legal-page";

/** Instruções públicas de exclusão de dados (URL exigida pela Meta). */
export const Route = createFileRoute("/exclusao-de-dados")({
  head: () => ({ meta: [{ title: "Exclusão de dados · RSM Hub" }] }),
  component: DataDeletionPage,
});

function DataDeletionPage() {
  return (
    <LegalPage
      title="Exclusão de dados"
      intro="Você pode desconectar o Instagram do RSM Hub e pedir que os seus dados sejam apagados a qualquer momento. Veja as formas abaixo."
    >
      <section>
        <h2>1. Desconectar o Instagram pelo próprio Instagram</h2>
        <ol>
          <li>No Instagram, abra Configurações e privacidade › Permissões do site (ou Apps e sites).</li>
          <li>Em Apps e sites ativos, escolha o app da RSM e toque em Remover.</li>
        </ol>
        <p>A partir disso, o RSM Hub não consegue mais ler métricas nem publicar na sua conta.</p>
      </section>

      <section>
        <h2>2. Pedir à agência para desconectar</h2>
        <p>
          A equipe da Rafaelly Social Media desconecta a conta dentro do RSM Hub (ficha do cliente › Acessos › Instagram ›
          Desconectar). O código de acesso da Meta é apagado do servidor na hora.
        </p>
      </section>

      <section>
        <h2>3. Pedir a exclusão completa dos dados</h2>
        <p>
          Envie um e-mail para <a href={`mailto:${LEGAL_CONTACT_EMAIL}?subject=Exclus%C3%A3o%20de%20dados`}>{LEGAL_CONTACT_EMAIL}</a>{" "}
          com o assunto “Exclusão de dados”, informando o @ do Instagram ou o nome da empresa. Apagamos os dados importados do
          Instagram (perfil, publicações e métricas) e os demais dados que não precisamos manter por lei em até 30 dias, e
          confirmamos por e-mail.
        </p>
      </section>

      <section>
        <h2>O que pode continuar guardado</h2>
        <p>
          Dados de contrato e de cobrança podem ser mantidos pelo prazo exigido pela legislação fiscal. Posts que já foram
          publicados no Instagram continuam no Instagram; para apagá-los, use o próprio app do Instagram.
        </p>
      </section>
    </LegalPage>
  );
}
