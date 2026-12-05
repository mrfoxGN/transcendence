import type { ComponentProps } from 'react';
import { safeExternalUrl } from './safe-url';

/** Invalid API-provided destinations remain readable, but cannot be followed. */
export function SafeExternalLink({
  href,
  children,
  ...props
}: Omit<ComponentProps<'a'>, 'href'> & { href?: string | null }) {
  const destination = safeExternalUrl(href);
  return (
    <a
      {...props}
      href={destination}
      aria-disabled={destination ? undefined : true}
      rel="noopener noreferrer"
    >
      {children}
    </a>
  );
}
