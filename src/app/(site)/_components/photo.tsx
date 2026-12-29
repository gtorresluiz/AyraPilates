import { MEDIA, type MediaSlug } from '@/content/media.generated'
import { cn } from '@/shared/ui'

/**
 * Responsive photo from public/media (AVIF, WebP fallback), with the blurred
 * placeholder as background so nothing shifts while it loads. Plain <picture>:
 * derivatives are built ahead of time (scripts/process-media.ts).
 */
export function Photo({
  slug,
  sizes,
  priority = false,
  className,
  imgClassName,
}: {
  slug: MediaSlug
  sizes: string
  priority?: boolean
  className?: string
  imgClassName?: string
}) {
  const m = MEDIA[slug]
  const set = (ext: string) => m.widths.map((w) => `/media/${m.slug}-${w}.${ext} ${w}w`).join(', ')
  const fallback = `/media/${m.slug}-${m.widths[m.widths.length - 1]}.webp`
  return (
    <picture
      className={cn('block bg-argila bg-cover bg-center', className)}
      style={{ backgroundImage: `url(${m.lqip})` }}
    >
      <source type="image/avif" srcSet={set('avif')} sizes={sizes} />
      <source type="image/webp" srcSet={set('webp')} sizes={sizes} />
      <img
        src={fallback}
        alt={m.alt}
        width={m.width}
        height={m.height}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : 'auto'}
        decoding={priority ? 'sync' : 'async'}
        className={cn('block h-full w-full object-cover', imgClassName)}
      />
    </picture>
  )
}

/** A photo inside an arch shaped like the studio mirrors (opens on scroll). */
export function ArchPhoto({
  slug,
  sizes,
  priority,
  className,
}: {
  slug: MediaSlug
  sizes: string
  priority?: boolean
  className?: string
}) {
  return (
    <div className={cn('arch aspect-[3/4]', className)} data-reveal={priority ? undefined : 'auto'}>
      <Photo slug={slug} sizes={sizes} {...(priority ? { priority } : {})} className="h-full" />
    </div>
  )
}
