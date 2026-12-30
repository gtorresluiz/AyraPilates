'use client'
import Script from 'next/script'

/**
 * Cloudflare Turnstile (ADR-0009), managed mode. It adds the hidden
 * `cf-turnstile-response` field to the form. Rendered only when the site key
 * is configured; production requires it (env check).
 */
export function Turnstile({ siteKey }: { siteKey: string | undefined }) {
  if (!siteKey) return null
  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js"
        strategy="afterInteractive"
      />
      <div className="cf-turnstile" data-sitekey={siteKey} data-language="pt-BR" />
    </>
  )
}
