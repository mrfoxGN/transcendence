/** Validate URLs at their rendering boundary, including values returned by APIs. */
export function safeExternalUrl(
  value: string | null | undefined,
  { allowMailto = false, httpsOnly = false }: { allowMailto?: boolean; httpsOnly?: boolean } = {},
): string | undefined {
  if (!value || /[\u0000-\u001f\u007f]/.test(value)) return undefined;
  try {
    const url = new URL(value.trim());
    const protocols = httpsOnly ? ['https:'] : ['https:', 'http:'];
    if (allowMailto) protocols.push('mailto:');
    if (!protocols.includes(url.protocol) || url.username || url.password) return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

export function safeImageUrl(value: string | null | undefined): string | undefined {
  if (!value || /[\u0000-\u001f\u007f]/.test(value)) return undefined;
  const candidate = value.trim();
  // Built-in assets use root-relative paths; never interpret //host or backslashes as local assets.
  if (candidate.startsWith('/') && !candidate.startsWith('//') && !candidate.includes('\\'))
    return candidate;
  // Uploaded avatars are passive raster images, not arbitrary data documents or SVG.
  if (/^data:image\/(?:jpeg|png|webp|gif|avif);base64,[a-z0-9+/]+={0,2}$/i.test(candidate))
    return candidate;
  return safeExternalUrl(candidate);
}
