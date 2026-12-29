import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
// Node's renderer has no CSS module loader.
const cssLoader = require.extensions['.css'];
require.extensions['.css'] = module => { module.exports = {}; };
const { LegalDocument } = require('../../../components/legal-document') as typeof import('../../../components/legal-document');
if (cssLoader) require.extensions['.css'] = cssLoader;
else delete require.extensions['.css'];

const { renderToStaticMarkup } = require('react-dom/server') as {
  renderToStaticMarkup(element: React.ReactElement): string;
};

test('published legal pages preserve disclosure paragraphs adjacent to headings and escape text', () => {
  const html = renderToStaticMarkup(React.createElement(LegalDocument, {
    studio: { name: 'Example Studio', href: '/a/example-studio' },
    title: 'Privacy Policy', effectiveDate: '2026-10-10',
    content: '# Privacy Policy\n\n## SMS Consent\nMobile information will not be shared for marketing.\nSecond disclosure line.\n\n## Contact\n<script>unsafe</script>\n\nReply STOP to opt out.',
  }));
  assert.match(html, /<h2[^>]*>SMS Consent<\/h2>/);
  assert.match(html, /Mobile information will not be shared for marketing\./);
  assert.match(html, /Second disclosure line\./);
  assert.match(html, /Reply STOP to opt out\./);
  assert.match(html, /&lt;script&gt;unsafe&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>/);
});

test('studio privacy template publishes the required SMS data-sharing exception', async () => {
  const { generatePrivacyPolicy } = await import('../legal-pages');
  const content = generatePrivacyPolicy({
    businessName: 'Example Studio', businessAddress: '123 Studio Road',
    contactEmail: 'hello@example.test', websiteUrl: 'https://example.test',
  });
  const html = renderToStaticMarkup(React.createElement(LegalDocument, {
    studio: { name: 'Example Studio', href: '/a/example-studio' },
    title: 'Privacy Policy', effectiveDate: '2026-12-29', content,
  }));
  assert.equal((html.match(/Effective date:/g) ?? []).length, 1);
  assert.match(html, /All the above categories exclude text messaging originator opt-in data and consent; this information won’t be shared with any third parties\./);
});
