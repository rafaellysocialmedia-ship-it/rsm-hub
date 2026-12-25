import { createFileRoute } from "@tanstack/react-router";
import { LEGAL_CONTACT_EMAIL, LegalPage } from "@/components/legal/legal-page";

/** Política de privacidade pública (exigida pela Meta para a análise do app). */
export const Route = createFileRoute("/privacidade")({
  head: () => ({ meta: [{ title: "Política de privacidade · RSM Hub" }] }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <LegalPage
      title="Política de privacidade"
      intro="O RSM Hub é o sistema de gestão da Rafaelly Social Media, agência de social media e tráfego pago. Ele é usado pela equipe da agência e pelos clientes para planejar, aprovar, publicar e acompanhar conteúdos nas redes sociais. Esta política explica quais dados usamos, para quê e como você pode pedir a exclusão."
    >
      <section>
        <h2>1. Quem é responsável pelos dados</h2>
        <p>
          Rafaelly Social Media, CNPJ 60.148.703/0001-93, responsável pelo RSM Hub (app.rsmmarketing.com.br). Contato para
          assuntos de privacidade:{" "}
          <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>.
        </p>
      </section>

      <section>
        <h2>2. Dados que usamos</h2>
        <ul>
          <li>
            <strong>Cadastro de clientes e da equipe:</strong> nome, e-mail, telefone e dados de contrato e cobrança informados
            pela agência ou pelo cliente.
          </li>
          <li>
            <strong>Conteúdos:</strong> textos, legendas, imagens e vídeos dos posts, comentários e aprovações feitos dentro do
            sistema.
          </li>
          <li>
            <strong>Instagram (quando o cliente conecta a conta profissional):</strong> nome de usuário, foto de perfil, tipo de
            conta, número de seguidores, lista de publicações e as métricas dessas publicações e da conta (alcance,
            visualizações, interações). Também guardamos o código de acesso fornecido pela Meta, de forma criptografada, para
            manter a conexão.
          </li>
          <li>
            <strong>Dados de uso:</strong> registros técnicos de acesso (data, hora e páginas), usados para segurança e para
            corrigir erros.
          </li>
        </ul>
      </section>

      <section>
        <h2>3. Para que usamos</h2>
        <ul>
          <li>Mostrar ao cliente e à agência as métricas do Instagram dentro dos relatórios do RSM Hub.</li>
          <li>
            Publicar no Instagram do cliente, no dia e horário marcados, os posts que foram aprovados pelo cliente ou agendados
            pela agência a pedido dele.
          </li>
          <li>Organizar o calendário, as aprovações, as tarefas e a cobrança dos serviços contratados.</li>
          <li>Manter o sistema seguro e funcionando.</li>
        </ul>
        <p>Não vendemos dados, não usamos os dados para publicidade de terceiros e não publicamos nada sem o fluxo do cliente.</p>
      </section>

      <section>
        <h2>4. Com quem compartilhamos</h2>
        <p>Só com os serviços necessários para o sistema funcionar:</p>
        <ul>
          <li>Meta (Instagram/Facebook), para ler métricas e publicar os posts das contas conectadas;</li>
          <li>Supabase (banco de dados e arquivos) e Cloudflare (servidores), onde o sistema fica hospedado;</li>
          <li>Asaas, para gerar as cobranças da mensalidade, quando o cliente usa essa forma de pagamento.</li>
        </ul>
      </section>

      <section>
        <h2>5. Por quanto tempo guardamos</h2>
        <p>
          Enquanto o cliente usar os serviços da agência. Quando a conta do Instagram é desconectada, o código de acesso da
          Meta é apagado na hora e a coleta para. Dados de contrato e cobrança podem ser mantidos pelo prazo exigido por lei.
        </p>
      </section>

      <section>
        <h2>6. Seus direitos</h2>
        <p>
          Você pode pedir acesso, correção ou exclusão dos seus dados, e revogar a conexão com o Instagram a qualquer momento,
          conforme a Lei Geral de Proteção de Dados (LGPD). Veja como em{" "}
          <a href="/exclusao-de-dados">Exclusão de dados</a> ou escreva para{" "}
          <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a>.
        </p>
      </section>

      <section>
        <h2>7. Segurança</h2>
        <p>
          O acesso ao sistema exige login, cada pessoa vê só o que a sua função permite, e os códigos de acesso das redes
          sociais ficam criptografados no servidor.
        </p>
      </section>

      <section>
        <h2>8. Mudanças nesta política</h2>
        <p>Quando esta política mudar, a data no topo da página é atualizada.</p>
      </section>
    </LegalPage>
  );
}
