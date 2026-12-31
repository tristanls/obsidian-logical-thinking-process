import { normalizePath, Notice, Platform } from 'obsidian';
import type { App, TFile } from 'obsidian';
import { measureOn, toExcalidraw } from '@ltp/canvas';
import { readTree } from '@ltp/engine';
import { freeName } from './new-tree.ts';
import { settle } from './tree-view.ts';

/**
 * Saves the drawing of the tree in a note as a board, where the author wants it on a computer, and beside the note on a phone or tablet, which has no dialog for that.
 * There, no file is overwritten, least of all the board that the tree came from.
 */
export async function exportToExcalidraw(app: App, note: TFile): Promise<void> {
  const { vault } = app;
  try {
    await settle(app, note);
    const text = await vault.read(note);
    const read = readTree(text);
    if (!read.ok) throw new Error(read.reason);
    const board = toExcalidraw(read.tree, await measureOn(createEl('canvas'), text));
    if (Platform.isDesktopApp) {
      save(`${note.basename}.excalidraw`, board);
      return;
    }
    const pathOf = (name: string) => normalizePath(`${note.parent?.path ?? ''}/${name}.excalidraw`);
    const path = pathOf(freeName(note.basename, (name) => vault.getAbstractFileByPath(pathOf(name)) !== null));
    await vault.create(path, board);
    new Notice(`Exported: ${path}\nThe list of files leaves it out, because Obsidian cannot open it.`, 10_000);
  } catch (error) {
    new Notice(`${note.basename} was not exported. ${error instanceof Error ? error.message : String(error)}`, 0);
  }
}

/** Opens the save dialog of the system, as every download does in Obsidian; unlike the browser's own file picker, it needs no click just before, which a native menu does not give. */
function save(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  // The dialog belongs to the window whose page holds the link.
  activeDocument.adoptNode(createEl('a', { href: url, attr: { download: name } })).click();
  // The download has its own hold on the text by then, however long the dialog stays open.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
