/**
 * services/folder-tree.ts
 *
 * Finds, creates and replaces files by name inside a folder the user picked
 * (Google Drive, OneDrive, an SD card…). Used by the library folder sync and
 * by backups saved to that folder.
 *
 * Why names need care: on Android a picked folder is reached through the
 * system's document provider, and an entry's `name` from expo-file-system is
 * the end of its URI, an encoded document id such as
 * "primary%3AMusic%2FSediment%20library", not "Sediment library". Comparing
 * with that never matched, so every sync made a new "Sediment library (1)"
 * folder and new copies of each file. Here every entry's real display name
 * is used (see engines/folder-mirror.ts, pairEntryNames).
 *
 * Each folder is listed at most once per FolderTree (listing a cloud folder
 * is slow); make a new FolderTree for each sync or backup.
 */

import { Directory, File } from 'expo-file-system';

import { pairEntryNames } from '@/engines/folder-mirror';

export class FolderTree {
  private readonly foldersByPath = new Map<string, Directory>();
  private readonly childrenByUri = new Map<string, (Directory | File)[]>();
  private readonly namesByUri = new Map<string, string>();

  constructor(readonly rootFolder: Directory) {}

  /** The real name of an entry listed or created through this tree. */
  nameOf(entry: Directory | File): string {
    return this.namesByUri.get(entry.uri) ?? pairEntryNames([entry.uri], null)[0];
  }

  /** The entries in `folder`, listed once and then remembered. */
  listChildren(folder: Directory): (Directory | File)[] {
    let children = this.childrenByUri.get(folder.uri);
    if (!children) {
      const listedChildren = folder.list();
      let displayNames: string[] | null = null;
      try {
        displayNames = folder.info().files ?? null;
      } catch {
        // Names are read from the URIs instead.
      }
      const names = pairEntryNames(
        listedChildren.map((child) => child.uri),
        displayNames
      );
      listedChildren.forEach((child, childIndex) => this.namesByUri.set(child.uri, names[childIndex]));
      children = listedChildren;
      this.childrenByUri.set(folder.uri, children);
    }
    return children;
  }

  /** The child of `folder` called `name`, if there is one. */
  findChild(folder: Directory, name: string): Directory | File | undefined {
    return this.listChildren(folder).find((child) => this.nameOf(child) === name);
  }

  /** The folder at `pathParts` under the root, or null if any part is missing. */
  find(pathParts: readonly string[]): Directory | null {
    let folder = this.rootFolder;
    for (let depth = 0; depth < pathParts.length; depth += 1) {
      const key = pathParts.slice(0, depth + 1).join('/');
      const known = this.foldersByPath.get(key);
      if (known) {
        folder = known;
        continue;
      }
      const child = this.listChildren(folder).find((entry): entry is Directory => entry instanceof Directory && this.nameOf(entry) === pathParts[depth]);
      if (!child) return null;
      this.foldersByPath.set(key, child);
      folder = child;
    }
    return folder;
  }

  /** The folder at `pathParts` under the root, creating missing parts. */
  findOrCreate(pathParts: readonly string[]): Directory {
    let folder = this.rootFolder;
    for (let depth = 0; depth < pathParts.length; depth += 1) {
      const found = this.find(pathParts.slice(0, depth + 1));
      if (found) {
        folder = found;
        continue;
      }
      const created = folder.createDirectory(pathParts[depth]);
      this.listChildren(folder).push(created);
      this.namesByUri.set(created.uri, pathParts[depth]);
      this.childrenByUri.set(created.uri, []);
      this.foldersByPath.set(pathParts.slice(0, depth + 1).join('/'), created);
      folder = created;
    }
    return folder;
  }

  /** Writes a file, replacing one of the same name (document providers can't overwrite in place). */
  async replaceFile(folder: Directory, fileName: string, mimeType: string, bytes: Uint8Array): Promise<void> {
    this.deleteFile(folder, fileName);
    const file = folder.createFile(fileName, mimeType);
    this.listChildren(folder).push(file);
    this.namesByUri.set(file.uri, fileName);
    await file.write(bytes);
  }

  /** Deletes the file called `fileName` in `folder`, if it is there. */
  deleteFile(folder: Directory, fileName: string): void {
    const existing = this.listChildren(folder).find((child) => child instanceof File && this.nameOf(child) === fileName);
    if (existing) this.deleteChild(folder, existing);
  }

  deleteChild(folder: Directory, child: Directory | File): void {
    child.delete();
    const children = this.listChildren(folder);
    children.splice(children.indexOf(child), 1);
  }
}
