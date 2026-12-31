import type { BrandIdentity } from '../types/brandMail';

const SAFE_HEX_REGEX = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/;
const SAFE_DATA_IMAGE_REGEX = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/;

export function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizeHexColor(value: string, fallback = '#148b94'): string {
  const trimmed = (value || '').trim();
  if (SAFE_HEX_REGEX.test(trimmed)) return trimmed;
  if (SAFE_HEX_REGEX.test(`#${trimmed}`)) return `#${trimmed}`;
  return fallback;
}

export function sanitizeExternalUrl(value: string): string {
  const raw = (value || '').trim();
  if (!raw) return '';
  if (raw.startsWith('/')) return raw;
  try {
    const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function sanitizeImageSrc(value: string): string {
  const raw = (value || '').trim();
  if (!raw) return '';
  if (SAFE_DATA_IMAGE_REGEX.test(raw)) return raw;
  if (raw.startsWith('/')) return raw;
  return sanitizeExternalUrl(raw);
}

export function sanitizeHandle(value: string): string {
  return (value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
}

export function getBrandAddress(
  identity: Pick<BrandIdentity, 'handle' | 'domain'>,
  alias: 'primary' | 'hello' | 'billing' | 'support' = 'primary'
): string {
  const handle = sanitizeHandle(identity.handle) || 'brand';
  const domain = identity.domain || 'room.armenworks.com';
  if (alias === 'primary') {
    return `${handle}@${domain}`;
  }
  return `${alias}.${handle}@${domain}`;
}

export function getAliasDisplayAddress(
  identity: Pick<BrandIdentity, 'handle' | 'domain'>,
  alias: 'primary' | 'hello' | 'billing' | 'support'
): string {
  return getBrandAddress(identity, alias);
}

export function getWebsiteLabel(value: string): string {
  const safe = sanitizeExternalUrl(value);
  if (!safe) return '';
  try {
    const url = new URL(safe);
    return url.host + (url.pathname === '/' ? '' : url.pathname.replace(/\/$/, ''));
  } catch {
    return value.replace(/^https?:\/\//i, '');
  }
}

export function generateEmailSignatureHtml(
  identity: BrandIdentity,
  alias: 'primary' | 'hello' | 'billing' | 'support' = 'primary'
): string {
  const accent = normalizeHexColor(identity.primaryColor, '#148b94');
  const brandName = escapeHtml(identity.brandName || 'Your Brand');
  const tagline = escapeHtml(identity.tagline || '');
  const senderName = escapeHtml(identity.senderName || 'Founder');
  const senderRole = escapeHtml(identity.senderRole || '');
  const address = escapeHtml(getBrandAddress(identity, alias));
  const websiteHref = escapeHtml(sanitizeExternalUrl(identity.website));
  const websiteLabel = escapeHtml(getWebsiteLabel(identity.website));
  const logoSrc = escapeHtml(sanitizeImageSrc(identity.logoUrl));
  const roomHref = escapeHtml(
    sanitizeExternalUrl(identity.videoRoomUrl) ||
      `https://room.armenworks.com/join/${sanitizeHandle(identity.handle) || 'brand'}`
  );
  const initial = escapeHtml((identity.brandName || 'R').trim().charAt(0).toUpperCase() || 'R');

  const logoBlock = logoSrc
    ? `<img src="${logoSrc}" alt="${brandName}" width="44" height="44" style="display:block;width:44px;height:44px;object-fit:cover;border-radius:10px;border:1px solid #e5dfd3;" />`
    : `<div style="width:44px;height:44px;border-radius:10px;background-color:${accent};color:#ffffff;font-family:Georgia,serif;font-size:20px;line-height:44px;text-align:center;">${initial}</div>`;

  const metaLine = [
    `<a href="mailto:${address}" style="color:#1a1917;text-decoration:none;font-weight:500;">${address}</a>`,
    websiteHref
      ? `<a href="${websiteHref}" target="_blank" rel="noopener noreferrer" style="color:${accent};text-decoration:none;">${websiteLabel}</a>`
      : '',
  ]
    .filter(Boolean)
    .join('<span style="color:#c5bdb0;padding:0 6px;">&middot;</span>');

  return `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:520px;width:100%;border-collapse:collapse;color:#1a1917;">
  <tr>
    <td style="padding:0;">
      <table cellpadding="0" cellspacing="0" border="0" role="presentation" style="width:100%;border-collapse:collapse;background-color:#fdfcf9;border:1px solid #e5dfd3;border-radius:12px;overflow:hidden;">
        <tr>
          <td style="height:3px;background-color:${accent};font-size:0;line-height:0;">&nbsp;</td>
        </tr>
        <tr>
          <td style="padding:18px 20px;">
            <table cellpadding="0" cellspacing="0" border="0" role="presentation" style="width:100%;border-collapse:collapse;">
              <tr>
                <td valign="top" style="width:56px;padding-right:14px;">${logoBlock}</td>
                <td valign="top" style="padding:0;">
                  <div style="font-size:15px;font-weight:600;color:#1a1917;line-height:1.3;">${senderName}${
    senderRole
      ? `<span style="font-weight:400;color:#787166;"> &middot; ${senderRole}</span>`
      : ''
  }</div>
                  <div style="font-size:13px;font-weight:500;color:#3d3932;margin-top:2px;">${brandName}${
    tagline
      ? `<span style="font-weight:400;color:#857d70;"> &mdash; ${tagline}</span>`
      : ''
  }</div>
                  <div style="font-size:12px;color:#625c52;margin-top:6px;line-height:1.4;">${metaLine}</div>
                </td>
              </tr>
              <tr>
                <td colspan="2" style="padding-top:14px;">
                  <table cellpadding="0" cellspacing="0" border="0" role="presentation">
                    <tr>
                      <td style="border-radius:8px;background-color:${accent};">
                        <a href="${roomHref}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:8px 14px;font-size:12px;font-weight:600;color:#ffffff;text-decoration:none;letter-spacing:0.01em;">Join Instant Video Room &rarr;</a>
                      </td>
                      <td style="padding-left:12px;font-size:11px;color:#8c8578;vertical-align:middle;">
                        Powered by <strong style="color:#5c564c;font-weight:600;">ROOM</strong>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>`;
}

export function buildSignaturePreviewDocument(
  identity: BrandIdentity,
  alias: 'primary' | 'hello' | 'billing' | 'support',
  mode: 'desktop' | 'mobile',
  darkCanvas = false
): string {
  const sig = generateEmailSignatureHtml(identity, alias);
  const bg = darkCanvas ? '#181715' : '#ffffff';
  const textColor = darkCanvas ? '#d8d2c7' : '#3a3630';
  const maxWidth = mode === 'mobile' ? '340px' : '100%';

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <style>
      body {
        margin: 0;
        padding: 18px;
        background: ${bg};
        color: ${textColor};
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      }
      .shell {
        max-width: ${maxWidth};
        margin: 0 auto;
      }
      .sample-copy {
        font-size: 13px;
        line-height: 1.55;
        margin: 0 0 14px 0;
        color: ${textColor};
        opacity: 0.82;
      }
    </style>
  </head>
  <body>
    <div class="shell">
      <p class="sample-copy">Best regards,<br />Thanks for reaching out &mdash; looking forward to speaking soon.</p>
      ${sig}
    </div>
  </body>
</html>`;
}
