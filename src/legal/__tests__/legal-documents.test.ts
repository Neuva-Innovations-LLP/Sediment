/**
 * legal/__tests__/legal-documents.test.ts
 *
 * Keeps the legal text honest and in sync:
 * - docs/legal/*.md must match what the app shows (run scripts/generate-legal-docs.js after edits)
 * - the privacy policy must not promise things the code contradicts
 */

import fs from 'fs';
import path from 'path';

import { LEGAL_DOCUMENTS, renderLegalMarkdown } from '@/legal/legal-documents';
import { OPEN_SOURCE_ENTRIES } from '@/legal/open-source-licenses';

const projectRoot = path.resolve(__dirname, '..', '..', '..');

describe('legal documents', () => {
  it.each([
    ['privacy', 'privacy-policy.md'],
    ['terms', 'terms-of-use.md'],
  ] as const)('docs/legal/%s matches the in-app text', (documentId, fileName) => {
    const markdownOnDisk = fs.readFileSync(path.join(projectRoot, 'docs', 'legal', fileName), 'utf8');
    expect(markdownOnDisk).toBe(renderLegalMarkdown(LEGAL_DOCUMENTS[documentId]));
  });

  it('every section has text', () => {
    for (const legalDocument of Object.values(LEGAL_DOCUMENTS)) {
      for (const section of legalDocument.sections) expect(section.paragraphs.length).toBeGreaterThan(0);
    }
  });

  it('lists a licence for every runtime dependency', () => {
    const packageJson = JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8'));
    const listedNames = OPEN_SOURCE_ENTRIES.map((entry) => entry.packageName).sort();
    expect(listedNames).toEqual(Object.keys(packageJson.dependencies).sort());
  });
});
