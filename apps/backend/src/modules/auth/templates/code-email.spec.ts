import { buildCodeEmail, type CodeEmailPurpose } from './code-email';

describe('DevUP code email', () => {
  it.each<CodeEmailPurpose>([
    'verification',
    'password-reset',
    'sign-in',
    'enable-2fa',
  ])('renders readable HTML and plain text for %s', (purpose) => {
    const email = buildCodeEmail('012345', purpose);
    expect(email.html).toContain('012345');
    expect(email.text).toContain('012345');
    expect(email.text).toContain('10 minutes');
    expect(email.html).not.toMatch(/<script|onclick=|data:/i);
    expect(email.attachments[0]).toMatchObject({
      content_id: 'devup-header',
      content_type: 'image/png',
    });
    expect(
      Buffer.from(email.attachments[0].content, 'base64')
        .subarray(1, 4)
        .toString(),
    ).toBe('PNG');
    expect(email.html).not.toContain('href=');
    expect(email.text).not.toContain('Open verification page');
  });

  it('rejects non-code input instead of inserting untrusted HTML', () => {
    expect(() => buildCodeEmail('<img/>', 'verification')).toThrow();
  });
});
