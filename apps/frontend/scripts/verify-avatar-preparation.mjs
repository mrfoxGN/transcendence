import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import ts from 'typescript';
import { chromium } from '@playwright/test';
const source = await fs.readFile(
  new URL('../src/features/auth/prepare-avatar.ts', import.meta.url),
  'utf8',
);
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
  args: ['--no-sandbox'],
});
try {
  const page = await browser.newPage();
  await page.addScriptTag({ content: 'window.exports={};' + compiled });
  const results = await page.evaluate(async () => {
    const makeFile = async (size, noise = false) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const context = canvas.getContext('2d');
      if (noise) {
        const pixels = context.createImageData(size, size);
        let seed = 1;
        for (let i = 0; i < pixels.data.length; i += 4) {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          pixels.data[i] = seed & 255;
          pixels.data[i + 1] = (seed >>> 8) & 255;
          pixels.data[i + 2] = (seed >>> 16) & 255;
          pixels.data[i + 3] = 255;
        }
        context.putImageData(pixels, 0, 0);
      } else {
        const gradient = context.createLinearGradient(0, 0, size, size);
        gradient.addColorStop(0, '#2853bd');
        gradient.addColorStop(1, '#d385b8');
        context.fillStyle = gradient;
        context.fillRect(0, 0, size, size);
      }
      return new File(
        [await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))],
        'avatar.png',
        { type: 'image/png' },
      );
    };
    const inspect = async (file) => {
      const data = await window.exports.prepareAvatar(file);
      const image = await createImageBitmap(await (await fetch(data)).blob());
      return {
        width: image.width,
        height: image.height,
        bytes: atob(data.split(',')[1]).length,
        jpeg: data.startsWith('data:image/jpeg;base64,'),
      };
    };
    const large = await inspect(await makeFile(1024));
    const small = await inspect(await makeFile(64));
    let detailError, typeError;
    try {
      await inspect(await makeFile(512, true));
    } catch (error) {
      detailError = error.message;
    }
    try {
      await inspect(new File(['plain text'], 'fake.gif', { type: 'image/gif' }));
    } catch (error) {
      typeError = error.message;
    }
    return { large, small, detailError, typeError };
  });
  assert.deepEqual([results.large.width, results.large.height], [512, 512]);
  assert.deepEqual([results.small.width, results.small.height], [64, 64]);
  for (const image of [results.large, results.small])
    assert(image.jpeg && image.bytes <= 24 * 1024);
  assert.equal(results.detailError, 'authImageTooDetailed');
  assert.equal(results.typeError, 'authImageType');
  console.log(
    'Avatar preparation passed: 512px output, no upscaling, backend-compatible JPEG size, detailed-image feedback, and file-type validation.',
  );
} finally {
  await browser.close();
}
