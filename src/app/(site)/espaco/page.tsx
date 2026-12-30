import type { Metadata } from 'next'
import { CLINIC, mapsUrl, whatsappUrl } from '@/content/clinic'
import { PageHead } from '../_components/page-head'
import { ArchPhoto, Photo } from '../_components/photo'
import { Band, Fill, TextLink } from '../_components/section'

export const metadata: Metadata = {
  title: 'Espaço e contato',
  description: `O estúdio da Ayra e como chegar: ${CLINIC.address.street}, ${CLINIC.address.district}, ${CLINIC.address.city}.`,
  alternates: { canonical: '/espaco' },
}

export default function SpacePage() {
  const a = CLINIC.address
  return (
    <>
      <PageHead
        eyebrow="Espaço e contato"
        title="A sala dos espelhos em arco"
        lead="Uma sala clara, com porta de vidro para a sacada, tapetes escuros sob os aparelhos e três espelhos em arco numa das paredes."
      />
      <Band aria-label="Fotos do estúdio" rule={false}>
        <div className="grid grid-cols-3 gap-3 md:gap-8">
          <ArchPhoto slug="estudio-vista-ampla" sizes="30vw" />
          <ArchPhoto
            slug="estudio-panorama"
            sizes="30vw"
            className="translate-y-6 md:translate-y-12"
          />
          <ArchPhoto slug="estudio-luz-da-sacada" sizes="30vw" />
        </div>
      </Band>
      <Band tone="sand" aria-labelledby="aparelhos">
        <div className="grid gap-10 md:grid-cols-12">
          <div className="flex flex-col gap-4 md:col-span-5">
            <h2 id="aparelhos" className="font-display text-3xl font-medium">
              Aparelhos
            </h2>
            <ul className="flex flex-col">
              {CLINIC.equipment.map((e) => (
                <li key={e.name} className="border-t border-ink py-3">
                  {e.name}
                </li>
              ))}
            </ul>
            <p className="text-sm text-ink-muted">
              Além de bola, step, halteres, faixas elásticas e rolo.
            </p>
          </div>
          <div className="md:col-span-6 md:col-start-7">
            <Photo
              slug="estudio-aparelhos-espelhos"
              sizes="(min-width: 768px) 45vw, 90vw"
              className="aspect-[4/3]"
            />
          </div>
        </div>
      </Band>
      <Band aria-labelledby="chegar">
        <div className="grid gap-10 md:grid-cols-12">
          <div className="flex flex-col gap-4 md:col-span-6">
            <h2 id="chegar" className="font-display text-3xl font-medium">
              Como chegar
            </h2>
            <address className="text-lg not-italic">
              {a.street}
              <br />
              {a.district}, {a.city}/{a.region}
              <br />
              CEP <Fill>{a.postalCode}</Fill>
            </address>
            <p className="text-ink-muted">
              <Fill>
                {
                  '[PREENCHER: referências, estacionamento, portaria, elevador e acessibilidade do prédio (G-C6)]'
                }
              </Fill>
            </p>
            <TextLink href={mapsUrl()} external>
              Abrir no mapa
            </TextLink>
          </div>
          <div className="flex flex-col gap-4 md:col-span-5 md:col-start-8">
            <h2 className="font-display text-3xl font-medium">Contato</h2>
            <p className="text-ink-muted">Atendimento somente com hora marcada.</p>
            <ul className="flex flex-col">
              <li className="border-t border-ink">
                <TextLink href={whatsappUrl()}>WhatsApp {CLINIC.phone.display}</TextLink>
              </li>
              <li className="border-t border-ink">
                <TextLink href={`tel:${CLINIC.phone.e164}`}>
                  Telefone {CLINIC.phone.display}
                </TextLink>
              </li>
              <li className="border-t border-ink">
                <TextLink href={`mailto:${CLINIC.email}`}>{CLINIC.email}</TextLink>
              </li>
              <li className="border-y border-ink">
                <TextLink href={CLINIC.instagram.url} external>
                  Instagram {CLINIC.instagram.handle}
                </TextLink>
              </li>
            </ul>
          </div>
        </div>
      </Band>
    </>
  )
}
