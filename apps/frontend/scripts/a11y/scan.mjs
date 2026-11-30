import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs/promises';
export const auditResults = [];
export async function scanAccessibility(page, name) {
  await page.waitForTimeout(200);
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const result = {
    name,
    url: page.url(),
    violations: results.violations,
    incomplete: results.incomplete,
    passes: results.passes.map((rule) => rule.id),
  };
  auditResults.push(result);
  await fs.mkdir('/tmp/devup-a11y', { recursive: true });
  await fs.writeFile('/tmp/devup-a11y/' + name + '.json', JSON.stringify(result, null, 2));
  console.log(
    name,
    results.violations.map((rule) => rule.id + ':' + rule.nodes.length).join(', ') ||
      'no automated violations',
  );
  return result;
}
export async function finishAccessibility() {
  const violations = auditResults.flatMap((result) =>
    result.violations.map((rule) => ({
      page: result.name,
      id: rule.id,
      impact: rule.impact,
      nodes: rule.nodes.map((node) => ({
        target: node.target,
        summary: node.failureSummary,
        html: node.html,
      })),
    })),
  );
  await fs.writeFile(
    '/tmp/devup-a11y/' +
      (process.env.A11Y_ENTRY === '1' ? 'entry-summary.json' : 'workspace-summary.json'),
    JSON.stringify({ scans: auditResults.length, violations }, null, 2),
  );
  if (violations.length && process.env.A11Y_STRICT === '1')
    throw new Error(
      violations.length + ' accessibility rule failures; see /tmp/devup-a11y/*-summary.json',
    );
}
