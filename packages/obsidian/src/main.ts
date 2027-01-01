import { normalizePath, Notice, Platform, Plugin, TFile } from 'obsidian';
import type { TreeKind } from '@ltp/engine';
import { CHANGES_VIEW, ChangesView } from './changes-view.ts';
import { exportToExcalidraw, exportToWebsite } from './export.ts';
import { ImportModal } from './import-modal.ts';
import { KINDS, newTree } from './new-tree.ts';
import { isSnapshot, takeSnapshot } from './snapshots.ts';
import { embedTreesAsTrees } from './tree-embed.ts';
import { isTree, openAsTree, openTreesAsTrees, settle, TREE_VIEW, TreeView } from './tree-view.ts';

const EXPORTS = [
  { id: 'export-excalidraw', name: 'Export to Excalidraw', icon: 'file-output', use: exportToExcalidraw },
  { id: 'export-website', name: 'Export to website', icon: 'globe', use: exportToWebsite },
];

export default class LogicalThinkingProcess extends Plugin {
  override onload(): void {
    this.registerView(TREE_VIEW, (leaf) => new TreeView(leaf));
    this.registerView(CHANGES_VIEW, (leaf) => new ChangesView(leaf));
    this.register(openTreesAsTrees(this.app));
    this.register(embedTreesAsTrees(this.app));
    this.addCommand({
      id: 'import-excalidraw',
      name: 'Import Excalidraw boards',
      callback: () => {
        const boards = this.app.vault.getFiles().filter(({ extension }) => extension === 'excalidraw');
        if (boards.length === 0) new Notice('The vault has no .excalidraw file.');
        else new ImportModal(this.app, boards).open();
      },
    });
    for (const { kind, name } of KINDS) this.addCommand({ id: `new-${kind}`, name: `New ${name}`, callback: () => void this.#create(kind) });
    this.addCommand({
      id: 'open-as-tree',
      name: 'Open as tree',
      checkCallback: (isChecking) => {
        const file = this.app.workspace.getActiveFile();
        if (file === null || !isTree(this.app, file)) return false;
        if (!isChecking) void openAsTree(this.app, file, this.app.workspace.getLeaf(false));
        return true;
      },
    });
    for (const { id, name, use } of EXPORTS) {
      this.addCommand({
        id,
        name,
        checkCallback: (isChecking) => {
          const file = this.app.workspace.getActiveFile();
          if (file === null || !isTree(this.app, file)) return false;
          if (!isChecking) void use(this.app, file);
          return true;
        },
      });
    }
    const forTree = (use: (note: TFile) => Promise<void>) => (isChecking: boolean) => {
      const file = this.app.workspace.getActiveFile();
      if (file === null || !isTree(this.app, file) || isSnapshot(this.app, file)) return false;
      if (!isChecking) void use(file);
      return true;
    };
    this.addCommand({ id: 'snapshot', name: 'Snapshot', checkCallback: forTree((note) => this.#snapshot(note)) });
    this.addCommand({ id: 'changes', name: 'Changes since last snapshot', checkCallback: forTree((note) => this.#showChanges(note)) });
    this.registerEvent(
      this.app.workspace.on('file-menu', (menu, file, _, leaf) => {
        if (!(file instanceof TFile) || !isTree(this.app, file)) return;
        menu.addItem((item) =>
          item
            .setTitle('Open as tree')
            .setIcon('network')
            .onClick(() => openAsTree(this.app, file, leaf ?? this.app.workspace.getLeaf(false))),
        );
        for (const { name, icon, use } of EXPORTS) menu.addItem((item) => item.setTitle(name).setIcon(icon).onClick(() => use(this.app, file)));
        if (isSnapshot(this.app, file)) return;
        menu.addItem((item) => item.setTitle('Snapshot').setIcon('camera').onClick(() => this.#snapshot(file)));
        menu.addItem((item) => item.setTitle('Changes since last snapshot').setIcon('git-compare').onClick(() => this.#showChanges(file)));
      }),
    );
  }

  async #snapshot(note: TFile): Promise<void> {
    await settle(this.app, note);
    await takeSnapshot(this.app, note);
  }

  /** Shows them in the tab that already does so, or else in a new one; pictures that are open are composed again. */
  async #showChanges(note: TFile): Promise<void> {
    if (Platform.isMobile) {
      new Notice('The pictures of what changed are made on a computer.');
      return;
    }
    await settle(this.app, note);
    const { workspace } = this.app;
    const leaf = workspace.getLeavesOfType(CHANGES_VIEW).find((one) => one.getViewState().state?.['file'] === note.path) ?? workspace.getLeaf('tab');
    await leaf.setViewState({ type: CHANGES_VIEW, state: { file: note.path }, active: true });
    await workspace.revealLeaf(leaf);
  }

  /** Makes an empty tree where Obsidian puts new notes, and opens it. */
  async #create(kind: TreeKind): Promise<void> {
    const { fileManager, vault, workspace } = this.app;
    const folder = fileManager.getNewFileParent(workspace.getActiveFile()?.path ?? '').path;
    const pathOf = (name: string) => normalizePath(`${folder}/${name}.md`);
    const { name, text } = newTree(kind, (taken) => vault.getAbstractFileByPath(pathOf(taken)) !== null);
    try {
      await openAsTree(this.app, await vault.create(pathOf(name), text), workspace.getLeaf(false));
    } catch (error) {
      new Notice(`${name} could not be made. ${error instanceof Error ? error.message : String(error)}`, 0);
    }
  }
}
