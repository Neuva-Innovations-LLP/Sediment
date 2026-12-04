/**
 * Privacy guard: Sediment promises it never uses the internet.
 * This test scans every source file under src/ and fails if a network API appears.
 * (Android release builds also drop the INTERNET permission; see plugins/with-no-internet.js.)
 */

import * as fs from 'fs';
import * as path from 'path';

/** Patterns that indicate network access. */
const FORBIDDEN_PATTERNS: readonly RegExp[] = [
  /\bfetch\s*\(/,
  /\bXMLHttpRequest\b/,
  /\bWebSocket\b/,
  /\bEventSource\b/,
  /\bnavigator\.sendBeacon\b/,
  /\bdownloadFileAsync\b/,
  /\bcreateUploadTask\b/,
  /\bcreateDownloadTask\b/,
  /\.upload\s*\(/,
  /from\s+['"]axios['"]/,
];

const SOURCE_ROOT = path.join(__dirname, '..');
const THIS_FILE = path.normalize(__filename);

/** Recursively lists .ts/.tsx files under a folder. */
function listSourceFiles(folderPath: string): string[] {
  const filePaths: string[] = [];
  for (const entry of fs.readdirSync(folderPath, { withFileTypes: true })) {
    const entryPath = path.join(folderPath, entry.name);
    if (entry.isDirectory()) {
      filePaths.push(...listSourceFiles(entryPath));
    } else if (/\.(ts|tsx)$/.test(entry.name) && path.normalize(entryPath) !== THIS_FILE) {
      filePaths.push(entryPath);
    }
  }
  return filePaths;
}

describe('privacy: no network code', () => {
  it('finds no network APIs anywhere in src/', () => {
    const violations: string[] = [];
    for (const filePath of listSourceFiles(SOURCE_ROOT)) {
      const fileText = fs.readFileSync(filePath, 'utf8');
      for (const pattern of FORBIDDEN_PATTERNS) {
        if (pattern.test(fileText)) {
          violations.push(`${path.relative(SOURCE_ROOT, filePath)} matches ${pattern}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
