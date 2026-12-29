import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import {
  Button,
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  LogoEmblem,
  Notice,
  TextField,
  Wordmark,
} from '@/shared/ui'

export const metadata: Metadata = {
  title: 'Design system',
  robots: { index: false, follow: false },
}

const SWATCHES: [string, string, string][] = [
  ['creme', 'bg-creme', 'Fundo'],
  ['tinta', 'bg-tinta', 'Texto 16,7:1'],
  ['tinta-suave', 'bg-tinta-suave', 'Secundário 6,8:1'],
  ['areia', 'bg-areia', 'Superfície'],
  ['argila', 'bg-argila', 'Decorativo'],
  ['madeira', 'bg-madeira', 'Texto grande 4,5:1'],
  ['madeira-700', 'bg-madeira-700', 'Links, foco 6,5:1'],
  ['grafite', 'bg-grafite', 'Rodapé'],
  ['linha', 'bg-linha', 'Filetes'],
  ['linha-controle', 'bg-linha-controle', 'Borda de campo 3,6:1'],
  ['sucesso', 'bg-sucesso', '5,8:1'],
  ['alerta', 'bg-alerta', '5,2:1'],
  ['erro', 'bg-erro', '5,9:1'],
  ['info', 'bg-info', '7,0:1'],
]

/** Internal catalogue of tokens and components. 404 in production. */
export default function DevUiPage() {
  if (process.env.APP_ENV === 'production') notFound()

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-16 px-[clamp(20px,5vw,96px)] py-16">
      <header className="flex flex-col gap-2 border-b border-ink pb-6">
        <p className="text-sm text-ink-muted">Uso interno · não disponível em produção</p>
        <h1 className="font-display text-3xl">Design system da Ayra</h1>
      </header>

      <Section title="Marca (aguardando aprovação)">
        <Notice tone="warning" title="Vetorização pendente de aprovação">
          Compare em docs/brand/logo-comparison.png antes de usar em páginas públicas.
        </Notice>
        <div className="flex flex-wrap items-center gap-12">
          <LogoEmblem size={200} />
          <Wordmark height={48} />
        </div>
      </Section>

      <Section title="Cores">
        <ul className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4 lg:grid-cols-7">
          {SWATCHES.map(([name, cls, note]) => (
            <li key={name} className="flex flex-col gap-1.5 text-sm">
              <span className={`h-16 border border-rule ${cls}`} />
              <span className="font-medium">{name}</span>
              <span className="text-xs text-ink-muted">{note}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Tipografia">
        <div className="flex flex-col gap-4">
          <p className="font-display text-4xl">Controle, sem pressa</p>
          <p className="font-display text-3xl">Pilates de aparelho em Rudge Ramos</p>
          <p className="font-display text-2xl">Como é a primeira avaliação</p>
          <p className="text-xl">Título de seção em Hanken Grotesk</p>
          <p className="max-w-[68ch]">
            Texto corrido com 17 px e medida de até 68 caracteres. A avaliação dura cerca de uma
            hora e serve para entender o que você sente, o que já tentou e o que espera das sessões.
          </p>
          <p className="tabular text-sm text-ink-muted">
            Algarismos tabulares: 07:00 · 12:30 · R$ 1.250,00
          </p>
        </div>
      </Section>

      <Section title="Botões">
        <div className="flex flex-wrap items-center gap-4">
          <Button>Agendar avaliação</Button>
          <Button variant="secondary">Ver horários</Button>
          <Button variant="quiet">Falar pelo WhatsApp</Button>
          <Button variant="danger">Cancelar sessão</Button>
          <Button pending pendingLabel="Salvando…">
            Salvar
          </Button>
          <Button disabled>Indisponível</Button>
          <Button size="lg">Grande</Button>
        </div>
      </Section>

      <Section title="Campos">
        <form className="grid max-w-xl gap-6">
          <TextField label="Nome" name="nome" required autoComplete="name" />
          <TextField
            label="E-mail"
            name="email"
            type="email"
            required
            hint="Usamos só para confirmar o horário."
          />
          <TextField label="Observação" name="obs" />
          <TextField
            label="Telefone"
            name="tel"
            type="tel"
            required
            defaultValue="11 9830"
            error="Informe o telefone com DDD, por exemplo (11) 98304-7688."
          />
        </form>
      </Section>

      <Section title="Mensagens">
        <div className="grid max-w-xl gap-4">
          <Notice tone="info" title="Pedido recebido">
            A clínica confirma o horário em até 12 horas.
          </Notice>
          <Notice tone="success" title="Horário confirmado" />
          <Notice tone="warning" title="Faltam 2 horas para o prazo de cancelamento" />
          <Notice tone="error" title="Não foi possível salvar">
            Verifique sua conexão e tente de novo.
          </Notice>
        </div>
      </Section>

      <Section title="Estados de tela">
        <LoadingState />
        <EmptyState
          title="Nenhuma sessão hoje"
          action={<Button variant="secondary">Abrir a agenda</Button>}
        >
          Quando houver agendamentos para hoje, eles aparecem aqui em ordem de horário.
        </EmptyState>
        <ErrorState
          correlationId="c-8f3a2b1e-0d4c-4b5a-9f6e-7a8b9c0d1e2f"
          retry={<Button variant="secondary">Tentar de novo</Button>}
        />
        <ForbiddenState />
      </Section>

      <Section title="Forma: arco">
        <div className="flex gap-6">
          {['bg-areia', 'bg-argila', 'bg-madeira'].map((c) => (
            <div key={c} className={`aspect-[3/5] w-28 rounded-arch ${c}`} />
          ))}
        </div>
      </Section>
    </main>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-6">
      <h2 className="border-t border-rule pt-4 text-lg font-medium">{title}</h2>
      {children}
    </section>
  )
}
