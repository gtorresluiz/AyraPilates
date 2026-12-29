import { CLINIC } from '@/content/clinic'
import { publicEnv } from '@/shared/config/env.public'

/**
 * schema.org Physiotherapy (a MedicalBusiness subtype) with NAP. A data block,
 * not script: CSP does not execute it. Only confirmed facts go here.
 */
export function ClinicJsonLd() {
  const a = CLINIC.address
  const data = {
    '@context': 'https://schema.org',
    '@type': 'Physiotherapy',
    name: CLINIC.name,
    url: publicEnv.NEXT_PUBLIC_SITE_URL,
    logo: new URL('/brand/ayra-logo-circle.svg', publicEnv.NEXT_PUBLIC_SITE_URL).toString(),
    image: new URL(
      '/media/estudio-aparelhos-espelhos-1024.webp',
      publicEnv.NEXT_PUBLIC_SITE_URL,
    ).toString(),
    telephone: CLINIC.phone.e164,
    email: CLINIC.email,
    sameAs: [CLINIC.instagram.url],
    address: {
      '@type': 'PostalAddress',
      streetAddress: a.street,
      addressLocality: a.city,
      addressRegion: a.region,
      postalCode: a.postalCode,
      addressCountry: a.country,
    },
    areaServed: { '@type': 'City', name: a.city },
  }
  return (
    <script
      type="application/ld+json"
      // JSON.stringify output with "<" escaped: cannot close the tag.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  )
}
