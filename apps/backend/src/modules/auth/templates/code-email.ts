import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export type CodeEmailPurpose =
  'verification' | 'password-reset' | 'sign-in' | 'enable-2fa';

const content = {
  verification: {
    subject: 'Verify your email',
    title: 'Verify your email',
    description:
      'One quick step to keep your work connected. Enter this code on the verification page to confirm your email address.',
  },
  'password-reset': {
    subject: 'Reset your password',
    title: 'Reset your password',
    description:
      'Use this code on the password reset page to choose a new password for your DevUP account.',
  },
  'sign-in': {
    subject: 'DevUP Two-Factor Authentication Code',
    title: 'Confirm your sign-in',
    description:
      'Enter this code in the sign-in window you already have open to securely continue to DevUP.',
  },
  'enable-2fa': {
    subject: 'Confirm Enabling Two-Factor Authentication on DevUP',
    title: 'Protect your account',
    description:
      'Enter this code in your security settings to enable two-factor authentication on your DevUP account.',
  },
} satisfies Record<
  CodeEmailPurpose,
  { subject: string; title: string; description: string }
>;

// An inline attachment keeps the artwork independent of public image hosting.
const headerImage = readFileSync(
  join(__dirname, 'assets', 'devup-header.png'),
).toString('base64');

function escapeHtml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[character]!,
  );
}

function verificationUrl(publicUrl?: string) {
  if (!publicUrl) return undefined;
  try {
    const base = new URL(publicUrl);
    if (
      !['https:', 'http:'].includes(base.protocol) ||
      base.username ||
      base.password
    )
      return undefined;
    // Never place a one-time code or the recipient address in a link.
    return new URL('/verify-email', base).toString();
  } catch {
    return undefined;
  }
}

export function buildCodeEmail(
  code: string,
  purpose: CodeEmailPurpose,
  publicUrl?: string,
) {
  if (!/^\d{6}$/.test(code)) throw new Error('Expected a six-digit email code');
  const copy = content[purpose];
  const actionUrl =
    purpose === 'verification' ? verificationUrl(publicUrl) : undefined;
  const expiry = 'This code expires in 10 minutes.';
  const security =
    'Never share this code. If you did not request it, you can ignore this email.';
  const action = actionUrl
    ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%"><tr><td align="center" style="padding:28px 0 0"><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td bgcolor="#3154ec" align="center" style="border-radius:10px;background-color:#3154ec;background-image:linear-gradient(180deg,#477bfa,#3430db)"><a href="${escapeHtml(actionUrl)}" style="display:inline-block;padding:18px 34px;border:1px solid #5578f3;border-radius:10px;color:#ffffff;font-size:16px;font-weight:bold;text-decoration:none">Open verification page</a></td></tr></table></td></tr></table>`
    : '';

  return {
    subject: copy.subject,
    text: `DevUP\n\n${copy.title}\n\n${copy.description}\n\nYour code is ${code}. ${expiry}\n\n${actionUrl ? `Open verification page: ${actionUrl}\n\n` : ''}${security}`,
    html: `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${copy.subject}</title></head>
<body style="margin:0;padding:0;background-color:#f6f7fb;color:#172039;font-family:Arial,Helvetica,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${copy.title}. Your DevUP code expires in 10 minutes.</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#f6f7fb"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:600px;background-color:#ffffff;border-radius:20px;overflow:hidden">
<tr><td bgcolor="#030b12" align="center" style="border-radius:20px 20px 0 0;overflow:hidden"><img src="cid:devup-header" alt="DevUP" width="600" height="300" style="display:block;width:100%;max-width:600px;height:auto;border:0;border-radius:20px 20px 0 0;color:#ffffff;font-size:36px"></td></tr>
<tr><td align="center" style="padding:32px 24px 0"><h1 style="margin:0 0 16px;font-size:26px;line-height:1.3;font-weight:700;color:#172039">${copy.title}</h1><p style="max-width:440px;margin:0;font-size:16px;line-height:1.6;color:#626a7b">${copy.description}</p></td></tr>
<tr><td align="center" style="padding:28px 24px 0"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:360px"><tr><td align="center" bgcolor="#f3f2fc" style="padding:22px 8px;border:1px solid #e0dcf4;border-radius:12px;font-family:Consolas,'Courier New',monospace;font-size:36px;line-height:1.3;font-weight:700;letter-spacing:8px;color:#5240ab">${code}</td></tr></table><p style="margin:14px 0 0;font-size:14px;line-height:1.5;color:#626a7b">${expiry}</p>${action}</td></tr>
<tr><td style="padding:36px 24px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-top:1px dashed #dce0e8;font-size:1px;line-height:1px">&nbsp;</td></tr></table></td></tr>
<tr><td align="center" style="padding:26px 24px 32px"><p style="max-width:420px;margin:0 0 24px;font-size:13px;line-height:1.6;color:#626a7b">${security}</p><p style="margin:0;font-size:14px;line-height:1.5;color:#626a7b">DevUP &middot; A shared space for work in motion.</p></td></tr>
</table></td></tr></table></body></html>`,
    attachments: [
      {
        filename: 'devup-header.png',
        content: headerImage,
        content_type: 'image/png',
        content_id: 'devup-header',
      },
    ],
  };
}
