import Link from 'next/link'
import { CLINIC, fullAddress, mapsUrl, whatsappUrl } from '@/content/clinic'
import { Fill } from './section'

export function SiteFooter() {
  return (
    <footer className="bg-grafite text-creme">
      <div className="gutter mx-auto grid max-w-[1440px] gap-12 py-16 md:grid-cols-12">
        <div className="flex flex-col gap-4 md:col-span-5">
          {/* eslint-disable-next-line @next/next/no-img-element -- approved SVG mark */}
          <img
            src="/brand/ayra-logo-circle.svg"
            alt=""
            width={96}
            height={96}
            className="size-24 invert"
          />
          <p className="max-w-[34ch] text-creme/80">
            Pilates e fisioterapia em Rudge Ramos, São Bernardo do Campo. Atendimento com hora
            marcada.
          </p>
        </div>
        <address className="flex flex-col gap-2 not-italic md:col-span-4">
          <p className="text-xs tracking-[0.18em] text-creme/70 uppercase">Onde e como falar</p>
          <a
            href={mapsUrl()}
            className="underline-offset-4 hover:underline"
            rel="noopener noreferrer"
            target="_blank"
          >
            {fullAddress()}
            <span className="sr-only"> (abre o mapa em outra aba)</span>
          </a>
          <a href={whatsappUrl()} className="underline-offset-4 hover:underline">
            WhatsApp {CLINIC.phone.display}
          </a>
          <a href={`mailto:${CLINIC.email}`} className="underline-offset-4 hover:underline">
            {CLINIC.email}
          </a>
          <a
            href={CLINIC.instagram.url}
            className="underline-offset-4 hover:underline"
            rel="noopener noreferrer"
            target="_blank"
          >
            Instagram {CLINIC.instagram.handle}
          </a>
        </address>
        <div className="flex flex-col gap-2 text-sm md:col-span-3">
          <p className="text-xs tracking-[0.18em] text-creme/70 uppercase">Fisioterapeuta</p>
          <p>
            {CLINIC.professional.name}, {CLINIC.professional.role.toLowerCase()}
          </p>
          <p className="text-creme/80">
            CREFITO <Fill>{CLINIC.professional.crefito}</Fill>
          </p>
          <ul className="mt-4 flex flex-col gap-1">
            <li>
              <Link
                href="/privacidade"
                className="inline-flex min-h-6 items-center underline-offset-4 hover:underline"
              >
                Privacidade
              </Link>
            </li>
            <li>
              <Link
                href="/termos"
                className="inline-flex min-h-6 items-center underline-offset-4 hover:underline"
              >
                Termos de uso
              </Link>
            </li>
          </ul>
        </div>
      </div>
      <div className="gutter mx-auto max-w-[1440px] border-t border-creme/20 py-6 text-xs text-creme/70">
        © {CLINIC.name}
      </div>
    </footer>
  )
}
