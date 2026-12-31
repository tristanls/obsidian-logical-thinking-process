import { normalizePath, Notice, TFile } from 'obsidian';
import type { App } from 'obsidian';
import { AT, linkedIn, OF, saysTheSame, snapshotName, snapshotText } from './snapshot.ts';

/** Beside the note of a tree. */
const FOLDER = 'Snapshots';

export function isSnapshot({ metadataCache }: App, file: TFile): boolean {
  return metadataCache.getFileCache(file)?.frontmatter?.[OF] !== undefined;
}

/** The snapshots of the tree in a note, the last one first. */
export function snapshotsOf({ metadataCache, vault }: App, note: TFile): { file: TFile; at: string }[] {
  return vault.getMarkdownFiles().flatMap((file) => {
    const { [OF]: of, [AT]: at } = metadataCache.getFileCache(file)?.frontmatter ?? {};
    const link = linkedIn(of);
    return link !== undefined && metadataCache.getFirstLinkpathDest(link, file.path) === note ? [{ file, at: String(at).replace('T', ' ') }] : [];
  }).sort((a, b) => (a.at < b.at ? 1 : -1));
}

/** Keeps the tree in a note as it is now, in a note of its own. */
export async function takeSnapshot(app: App, note: TFile): Promise<void> {
  const { metadataCache, vault } = app;
  try {
    const folder = normalizePath(`${note.parent?.path ?? ''}/${FOLDER}`);
    const now = new Date();
    const pathOf = (name: string) => normalizePath(`${folder}/${name}.md`);
    const path = pathOf(snapshotName(note.basename, now, (name) => vault.getAbstractFileByPath(pathOf(name)) !== null));
    const snapshot = snapshotText(await vault.read(note), metadataCache.fileToLinktext(note, path), now);
    if (!snapshot.ok) throw new Error(snapshot.reason);
    const [last] = snapshotsOf(app, note);
    if (last !== undefined && saysTheSame(await vault.read(last.file), snapshot.text)) {
      new Notice(`${note.basename} is still as it was in the last snapshot, ${last.file.basename}.`);
      return;
    }
    if (vault.getAbstractFileByPath(folder) === null) await vault.createFolder(folder);
    new Notice(`Snapshot: ${(await vault.create(path, snapshot.text)).basename}`);
  } catch (error) {
    new Notice(`There is no snapshot of ${note.basename}. ${error instanceof Error ? error.message : String(error)}`, 0);
  }
}
