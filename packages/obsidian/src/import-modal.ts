import { Modal, Notice, Setting, normalizePath } from 'obsidian';
import type { App, TFile } from 'obsidian';
import type { TreeKind } from '@ltp/engine';
import { importFiles } from '@ltp/import-excalidraw';
import type { BoardFile } from '@ltp/import-excalidraw';

/** Asks which boards to import, and writes the trees and the report beside the first of them. */
export class ImportModal extends Modal {
  readonly #boards: readonly TFile[];
  readonly #chosen: Partial<Record<TreeKind, TFile>> = {};

  constructor(app: App, boards: readonly TFile[]) {
    super(app);
    this.#boards = boards;
  }

  override onOpen(): void {
    this.setTitle('Import Excalidraw boards');
    this.#addChoice('crt', 'Current Reality Tree');
    this.#addChoice('frt', 'Future Reality Tree');
    this.#addChoice('goal', 'Goal Tree');
    this.#addChoice('prt', 'Prerequisite Tree');
    new Setting(this.contentEl)
      .setDesc('The boards are not changed, and no existing note is overwritten.')
      .addButton((button) => button.setButtonText('Import').setCta().onClick(() => this.#import()));
  }

  override onClose(): void {
    this.contentEl.empty();
  }

  #addChoice(kind: TreeKind, name: string): void {
    new Setting(this.contentEl).setName(name).addDropdown((dropdown) => {
      dropdown.addOption('', 'None');
      for (const { path } of this.#boards) dropdown.addOption(path, path);
      dropdown.onChange((path) => {
        const board = this.#boards.find((file) => file.path === path);
        if (board === undefined) delete this.#chosen[kind];
        else this.#chosen[kind] = board;
      });
    });
  }

  async #import(): Promise<void> {
    const { crt, frt, goal, prt } = this.#chosen;
    const first = crt ?? frt ?? goal ?? prt;
    if (first === undefined) {
      new Notice('Choose at least one board.');
      return;
    }
    const { vault, workspace } = this.app;
    const created: TFile[] = [];
    try {
      const read = async (file: TFile): Promise<BoardFile> => ({ name: file.basename, json: await vault.read(file) });
      const boards = {
        ...(crt && { crt: await read(crt) }), ...(frt && { frt: await read(frt) }),
        ...(goal && { goal: await read(goal) }), ...(prt && { prt: await read(prt) }),
      };
      const taken = (first.parent?.children ?? []).map(({ name }) => name.replace(/\.md$/i, ''));
      const files = importFiles(boards, taken).map(({ name, text }) => ({ path: normalizePath(`${first.parent?.path ?? ''}/${name}.md`), text }));
      // Checked before anything is written, so that a refused import leaves nothing behind.
      const existing: string[] = [];
      for (const { path } of files) if (await vault.adapter.exists(path)) existing.push(path);
      if (existing.length > 0) throw new Error(`These notes already exist: ${existing.join(', ')}.`);

      for (const { path, text } of files) created.push(await vault.create(path, text));
    } catch (error) {
      const written = created.length === 0 ? 'Nothing was imported.' : `Only ${created.map(({ path }) => path).join(', ')} was written.`;
      new Notice(`${written} ${error instanceof Error ? error.message : String(error)}`, 0);
      return;
    }
    this.close();
    // The report comes last.
    await workspace.getLeaf(true).openFile(created.at(-1)!);
  }
}
