import { normalizePath, Notice, Plugin, TFile } from 'obsidian';
import type { TreeKind } from '@ltp/engine';
import { ImportModal } from './import-modal.ts';
import { KINDS, newTree } from './new-tree.ts';
import { embedTreesAsTrees } from './tree-embed.ts';
import { isTree, openAsTree, openTreesAsTrees, TREE_VIEW, TreeView } from './tree-view.ts';

export default class LogicalThinkingProcess extends Plugin {
  override onload(): void {
    this.registerView(TREE_VIEW, (leaf) => new TreeView(leaf));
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
    this.registerEvent(
      this.app.workspace.on('file-menu', (menu, file, _, leaf) => {
        if (!(file instanceof TFile) || !isTree(this.app, file)) return;
        menu.addItem((item) =>
          item
            .setTitle('Open as tree')
            .setIcon('network')
            .onClick(() => openAsTree(this.app, file, leaf ?? this.app.workspace.getLeaf(false))),
        );
      }),
    );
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
