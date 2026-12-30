import type { Metadata } from 'next'
import { CLINIC } from '@/content/clinic'
import { LegalBody } from '../_components/legal'
import { Fill } from '../_components/section'
import { PageHead } from '../_components/page-head'

export const metadata: Metadata = {
  title: 'Política de privacidade',
  description: 'Como a Ayra Pilates & Fisioterapia trata dados pessoais, conforme a LGPD.',
  alternates: { canonical: '/privacidade' },
}

/** Draft (docs/security.md, LGPD). Must be reviewed by a lawyer before launch (G-L6). */
export default function PrivacyPage() {
  return (
    <>
      <PageHead eyebrow="Privacidade" title="Política de privacidade" />
      <LegalBody>
        <p>
          <Fill>{'[PREENCHER: validação jurídica deste texto e data de vigência (G-L6)]'}</Fill>
        </p>

        <h2>Quem trata os seus dados</h2>
        <p>
          {CLINIC.name}, <Fill>{'[PREENCHER: razão social e CNPJ ou CPF (G-L2)]'}</Fill>, com
          endereço na {CLINIC.address.street}, {CLINIC.address.district}, {CLINIC.address.city}/
          {CLINIC.address.region}, é a controladora dos dados descritos aqui.
        </p>
        <p>
          Encarregada pelo tratamento de dados:{' '}
          <Fill>{'[PREENCHER: nome e canal do encarregado (G-L5)]'}</Fill>. Pedidos sobre os seus
          dados podem ser enviados para {CLINIC.email}.
        </p>

        <h2>Neste site</h2>
        <p>
          O site não usa cookies de publicidade, ferramentas de análise de navegação nem gravação de
          sessão. Registros técnicos de acesso (como endereço IP, guardado de forma cifrada e por
          pouco tempo) servem apenas para segurança e para evitar abuso dos formulários.
        </p>
        <p>
          Os links para WhatsApp, Instagram e mapas levam a serviços de terceiros, que têm políticas
          próprias. Nada é enviado a eles até você clicar.
        </p>

        <h2>Quando você agenda ou é atendida</h2>
        <ul>
          <li>
            <strong>Dados de contato e agenda</strong> (nome, telefone, e-mail, horários): para
            marcar, confirmar e lembrar atendimentos. Base legal: execução de contrato e
            procedimentos preliminares (LGPD, art. 7º, V).
          </li>
          <li>
            <strong>Prontuário e dados de saúde</strong>: registro obrigatório do atendimento de
            fisioterapia. Base legal: tutela da saúde, em procedimento realizado por profissional de
            saúde (art. 11, II, f), e cumprimento de obrigação legal e regulatória (art. 11, II, a).
            O prontuário é guardado pelo prazo exigido pelas normas profissionais:{' '}
            <Fill>{'[PREENCHER: prazo validado (G-O15)]'}</Fill>.
          </li>
          <li>
            <strong>Pagamentos</strong>: valores, datas e forma de pagamento, para controle
            financeiro e obrigações fiscais (art. 7º, II e V).
          </li>
          <li>
            <strong>Fotos e vídeos</strong>: só com o seu consentimento específico, que pode ser
            retirado a qualquer momento (art. 7º, I).
          </li>
        </ul>

        <h2>Quem mais acessa</h2>
        <p>
          Apenas a equipe que precisa, conforme a função: a recepção não acessa prontuários. Os
          dados ficam em provedores de tecnologia contratados (hospedagem, banco de dados e envio de
          e-mails), que atuam como operadores e podem estar fora do Brasil, com garantias
          contratuais de proteção. Não vendemos nem compartilhamos dados para publicidade.
        </p>

        <h2>Segurança</h2>
        <p>
          Acesso com senha e verificação em duas etapas para quem lida com prontuários, permissões
          por função, registro de quem acessou o quê e cópias de segurança.
        </p>

        <h2>Seus direitos</h2>
        <p>
          Você pode pedir confirmação de tratamento, acesso, correção, portabilidade, informação
          sobre compartilhamentos, revogação de consentimento e eliminação dos dados que não
          precisam ser guardados por lei (LGPD, art. 18). Respondemos em até 15 dias. Você também
          pode procurar a Autoridade Nacional de Proteção de Dados (ANPD).
        </p>
      </LegalBody>
    </>
  )
}
