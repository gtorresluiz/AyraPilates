/**
 * Facts about the clinic, from docs/references.md. Nothing here is invented:
 * what is missing is a [PREENCHER: ...] marker (docs/content-gaps.md), shown in
 * development and preview, and a production build fails while any remains.
 */

export const CLINIC = {
  /** G-L1: proposed official name (logo uses "&"). */
  name: 'Ayra Pilates & Fisioterapia',
  shortName: 'Ayra',
  /** Business card (54-2). */
  professional: {
    name: 'Mayara Brito',
    role: 'Fisioterapeuta e instrutora de pilates',
    /** G-L3: mandatory to publish (COFFITO). */
    crefito: '[PREENCHER: número do CREFITO da Mayara (G-L3)]',
  },
  phone: { display: '(11) 98304-7688', e164: '+5511983047688' },
  email: 'ayra.fisiopilates@outlook.com',
  instagram: { handle: '@ayra.fisiopilates', url: 'https://www.instagram.com/ayra.fisiopilates/' },
  address: {
    street: 'Travessa Daré, 74, sala 101',
    district: 'Rudge Ramos',
    city: 'São Bernardo do Campo',
    region: 'SP',
    /** G-C2 */
    postalCode: '[PREENCHER: CEP (G-C2)]',
    country: 'BR',
  },
  /** Profile text (52): "Atendimentos realizados mediante agendamento." */
  byAppointmentOnly: true,
  /** Observed in the photos (references §3), MetaLife brand. */
  equipment: [
    {
      name: 'Cadillac',
      text: 'Uma mesa com estrutura de trapézio e molas presas no alto e nas laterais. Permite exercícios deitada, sentada ou em pé, com apoio ou resistência.',
    },
    {
      name: 'Reformer',
      text: 'Um carrinho que desliza sobre trilhos, puxado por molas. É o aparelho mais conhecido do pilates: cada mola muda o quanto o movimento pesa.',
    },
    {
      name: 'Chair',
      text: 'Um banco com pedal de molas. Ocupa pouco espaço e trabalha força e equilíbrio com o corpo mais na vertical.',
    },
    {
      name: 'Ladder Barrel',
      text: 'Um barril curvo ao lado de uma escada de madeira. Ajuda a alongar e a mobilizar a coluna com apoio.',
    },
    {
      name: 'Espaldar',
      text: 'Uma barra de madeira presa na parede, usada para apoio, alongamento e exercícios em pé.',
    },
  ],
} as const

export const WHATSAPP_MESSAGE = 'Olá! Gostaria de agendar uma avaliação na Ayra.'

/** wa.me link with a neutral message (no personal data in the URL). G-C3: confirm the number is WhatsApp. */
export function whatsappUrl(message: string = WHATSAPP_MESSAGE): string {
  return `https://wa.me/${CLINIC.phone.e164.replace('+', '')}?text=${encodeURIComponent(message)}`
}

export function fullAddress(): string {
  const a = CLINIC.address
  return `${a.street}, ${a.district}, ${a.city}/${a.region}`
}

/** Opens a map search only when the visitor clicks (no third-party request on load). */
export function mapsUrl(): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress())}`
}
