import type { Metadata } from 'next'
import { CLINIC } from '@/content/clinic'
import { LegalBody } from '../_components/legal'
import { Fill } from '../_components/section'
import { PageHead } from '../_components/page-head'

export const metadata: Metadata = {
  title: 'Termos de uso',
  description: 'Termos de uso do site da Ayra Pilates & Fisioterapia.',
  alternates: { canonical: '/termos' },
}

/** Draft. Must be reviewed by a lawyer before launch (G-L6). */
export default function TermsPage() {
  return (
    <>
      <PageHead eyebrow="Termos" title="Termos de uso" />
      <LegalBody>
        <p>
          <Fill>{'[PREENCHER: validação jurídica deste texto e data de vigência (G-L6)]'}</Fill>
        </p>

        <h2>Sobre o site</h2>
        <p>
          Este site é mantido por {CLINIC.name},{' '}
          <Fill>{'[PREENCHER: razão social e CNPJ ou CPF (G-L2)]'}</Fill>. Ele apresenta a clínica e
          permite pedir agendamentos.
        </p>

        <h2>Informação de saúde</h2>
        <p>
          Os textos do site são informativos e não substituem consulta, avaliação ou tratamento.
          Nenhum conteúdo promete resultado.
        </p>

        <h2>Agendamentos</h2>
        <p>
          Um pedido de agendamento só vale depois de confirmado pela clínica. As regras de
          remarcação, cancelamento e faltas são:{' '}
          <Fill>{'[PREENCHER: regras confirmadas pela Mayara (G-O6 a G-O10)]'}</Fill>.
        </p>

        <h2>Uso adequado</h2>
        <p>
          Não é permitido usar o site para enviar dados de terceiros sem autorização, tentar acessar
          áreas restritas ou sobrecarregar o serviço.
        </p>

        <h2>Marca e conteúdo</h2>
        <p>
          A marca Ayra, os textos e as fotos do estúdio pertencem à clínica. Não podem ser
          reproduzidos sem autorização.
        </p>

        <h2>Contato</h2>
        <p>
          Dúvidas sobre estes termos: {CLINIC.email}. Foro:{' '}
          <Fill>{'[PREENCHER: comarca definida pelo jurídico (G-L6)]'}</Fill>.
        </p>
      </LegalBody>
    </>
  )
}
