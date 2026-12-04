import { buildCodeEmail, type CodeEmailPurpose } from './code-email';

describe('DevUP code email', () => {
  it.each<CodeEmailPurpose>([
    'verification',
    'password-reset',
    'sign-in',
    'enable-2fa',
  ])('renders readable HTML and plain text for %s', (purpose) => {
    const email = buildCodeEmail('012345', purpose, 'https://devup.example');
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
    if (purpose !== 'verification') expect(email.html).not.toContain('href=');
  });

  it('links to verification without leaking the code or inherited URL parameters', () => {
    const email = buildCodeEmail(
      '012345',
      'verification',
      'https://devup.example/old?token=secret#private',
    );
    expect(email.html).toContain('href="https://devup.example/verify-email"');
    expect(email.html).not.toContain('secret');
    expect(email.html).not.toContain('private');
  });

  it.each([
    undefined,
    '',
    'not a url',
    'javascript:alert(1)',
    'https://user:password@devup.example',
  ])('omits the button for an invalid or missing public URL: %s', (url) => {
    expect(buildCodeEmail('012345', 'verification', url).html).not.toContain(
      'href=',
    );
  });

  it('rejects non-code input instead of inserting untrusted HTML', () => {
    expect(() => buildCodeEmail('<img/>', 'verification')).toThrow();
  });
});
