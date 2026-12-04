/**
 * scripts/generate-legal-docs.js
 *
 * Writes docs/legal/privacy-policy.md and docs/legal/terms-of-use.md from
 * src/legal/legal-documents.ts, the single source of the legal text.
 * Run after editing the legal text:   node scripts/generate-legal-docs.js
 * The legal-documents test fails if these files are out of date.
 *
 * legal-documents.ts has no imports, so it is transpiled with the project's own
 * TypeScript compiler and evaluated here; no extra tooling needed.
 */

const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const projectRoot = path.resolve(__dirname, '..');
const sourcePath = path.join(projectRoot, 'src', 'legal', 'legal-documents.ts');

/** Output file name for each document id. */
const OUTPUT_FILE_NAMES = { privacy: 'privacy-policy.md', terms: 'terms-of-use.md' };

const { outputText } = ts.transpileModule(fs.readFileSync(sourcePath, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const legalModule = { exports: {} };
new Function('module', 'exports', outputText)(legalModule, legalModule.exports);
const { LEGAL_DOCUMENTS, renderLegalMarkdown } = legalModule.exports;

const outputDirectory = path.join(projectRoot, 'docs', 'legal');
fs.mkdirSync(outputDirectory, { recursive: true });
for (const [documentId, fileName] of Object.entries(OUTPUT_FILE_NAMES)) {
  fs.writeFileSync(path.join(outputDirectory, fileName), renderLegalMarkdown(LEGAL_DOCUMENTS[documentId]));
  console.log(`wrote docs/legal/${fileName}`);
}
