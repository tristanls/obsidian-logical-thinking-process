import { debounce, FileView, Menu, Notice, Platform, Scope, TFile, WorkspaceLeaf } from 'obsidian';
import type { App } from 'obsidian';
import { showTree } from '@ltp/canvas';
import type { MenuItem, Shown, TreeProps } from '@ltp/canvas';
import { AS_TEXT, numberAt, opensAsTree } from './opening.ts';
import { otherTrees } from './other-trees.ts';
import { isSnapshot } from './snapshots.ts';
import { TreeFile } from './tree-file.ts';

export const TREE_VIEW = 'ltp-tree';

/** From the last edit to the writing of the note, in milliseconds. */
const SAVE_AFTER = 1000;

/** Shows the tree in a note and writes back what is changed in it; the note may change on its own in the meantime. */
export class TreeView extends FileView {
  #open: { note: TFile; file: TreeFile; shown: Shown } | undefined;
  readonly #saveSoon = debounce(() => void this.#save(), SAVE_AFTER, true);

  constructor(leaf: WorkspaceLeaf) {
    super(leaf);
    this.icon = 'network';
    this.addAction('file-text', 'Open as note', () => {
      if (this.file !== null) void this.leaf.setViewState({ type: 'markdown', state: { file: this.file.path, ...AS_TEXT }, active: true });
    });
    this.scope = new Scope(this.app.scope);
    // Whatever means nothing to the tree goes on to Obsidian.
    this.scope.register(null, null, (event) => (this.#open?.shown.press(event) ? false : undefined));
    this.registerEvent(this.app.vault.on('modify', (changed) => {
      if (changed === this.#open?.note) void this.#reload();
    }));
    // A phone may end an app in the background without a word.
    this.registerDomEvent(document, 'visibilitychange', () => {
      if (document.hidden) void this.#save();
    });
    this.registerEvent(this.app.workspace.on('quit', (tasks) => {
      this.#open?.shown.finish();
      tasks.add(() => this.#save());
    }));
  }

  override getViewType(): string {
    return TREE_VIEW;
  }

  override async onLoadFile(note: TFile): Promise<void> {
    await super.onLoadFile(note);
    const { vault } = this.app;
    const opened = await TreeFile.open({ read: () => vault.read(note), process: (change) => vault.process(note, change) });
    // Another note may have been opened in the meantime.
    if (this.file !== note) return;
    this.contentEl.empty();
    if (!opened.ok) {
      this.contentEl.createDiv({ cls: 'ltp-refused', text: `This note cannot be shown as a tree. ${opened.reason}` });
      return;
    }
    const { file } = opened;
    // Obsidian would otherwise take a sideways movement on the phone as a request for a side panel.
    const element = this.contentEl.createDiv({ cls: 'ltp-canvas', attr: { 'data-ignore-swipe': 'true' } });
    const shown = showTree(element, {
      ...surroundings(this.app, note),
      store: file.store,
      isReadOnly: (Platform.isMobile && !Platform.isPhone) || isSnapshot(this.app, note),
      isPhone: Platform.isPhone && !isSnapshot(this.app, note),
    });
    this.#open = { note, file, shown };
    file.store.subscribe(() => {
      if (file.store.unconfirmed.length > 0) this.#saveSoon();
    });
    if (file.problems.length > 0) {
      const lines = file.problems.map(({ line, kind, text }) => `Line ${line}, ${kind}: ${text}`);
      new Notice(`${note.basename} has lines to check.\n${lines.slice(0, 5).join('\n')}${lines.length > 5 ? `\nand ${lines.length - 5} more` : ''}`, 10_000);
    }
  }

  override async onUnloadFile(note: TFile): Promise<void> {
    this.#open?.shown.close();
    await this.#save();
    this.#open = undefined;
    this.contentEl.empty();
    await super.onUnloadFile(note);
  }

  /** Obsidian calls this once the note is loaded, with the place in it that a link or a search result leads to. */
  override setEphemeralState(state: unknown): void {
    super.setEphemeralState(state);
    const number = numberAt(state);
    if (number !== undefined) this.#open?.shown.visit(number);
  }

  /** Writes what was done up to now, also what is still being typed. */
  async settle(): Promise<void> {
    this.#open?.shown.finish();
    await this.#save();
  }

  async #save(): Promise<void> {
    if (this.#open === undefined) return;
    const { note, file } = this.#open;
    const saved = await file.save();
    if (!saved.ok) new Notice(`The changes to ${note.basename} are not saved. ${saved.reason}`, 0);
  }

  async #reload(): Promise<void> {
    if (this.#open === undefined) return;
    const { note, file } = this.#open;
    const reloaded = await file.reload();
    if (!reloaded.ok) new Notice(`${note.basename} can no longer be read as a tree, so the drawing shows what it was before. ${reloaded.reason}`, 0);
  }
}

/** What a drawing needs of the vault around its note. */
export function surroundings(app: App, note: TFile): Omit<TreeProps, 'store'> {
  const { metadataCache, vault, workspace } = app;
  return {
    onFollow: (name, number) => void workspace.openLinkText(`${name}#^${number}`, note.path, 'tab'),
    onOpenTree: (name) => {
      const file = metadataCache.getFirstLinkpathDest(name, note.path);
      if (file !== null) void openAsTree(app, file);
    },
    onOpen: (target) => ('note' in target ? void workspace.openLinkText(target.note, note.path, 'tab') : void window.open(target.url)),
    listNotes: () => vault.getMarkdownFiles().map((file) => ({ path: file.path, link: metadataCache.fileToLinktext(file, note.path) })),
    onTell: (text) => new Notice(text, 15_000),
    onMenu: showMenu,
    home: {
      get path() { return note.path; },
      linkTo: (path) => linkTo(app, path, note),
      pathOf: (link) => metadataCache.getFirstLinkpathDest(link, note.path)?.path,
    },
    loadOthers: () => loadOthers(app, note),
    isMac: Platform.isMacOS,
  };
}

/** Reads the trees in the other notes of the vault. */
async function loadOthers(app: App, note: TFile): Promise<ReturnType<typeof otherTrees>> {
  const { vault, metadataCache } = app;
  const files = vault.getMarkdownFiles().filter((file) => file !== note && isTree(app, file) && !isSnapshot(app, file));
  const notes = await Promise.all(files.map(async (file) => ({ path: file.path, text: await vault.cachedRead(file) })));
  return otherTrees(note.path, notes, (link, from) => metadataCache.getFirstLinkpathDest(link, from)?.path, (path) => linkTo(app, path, note));
}

/** What a link in a note calls another. */
function linkTo({ vault, metadataCache }: App, path: string, from: TFile): string {
  const file = vault.getAbstractFileByPath(path);
  return file instanceof TFile ? metadataCache.fileToLinktext(file, from.path) : path;
}

/** Writes what the drawings of a note have not written yet. */
export async function settle({ workspace }: App, note: TFile): Promise<void> {
  for (const { view } of workspace.getLeavesOfType(TREE_VIEW)) if (view instanceof TreeView && view.file === note) await view.settle();
}

/** Shows the tree in a note in the given place; without one, where it is shown already, or else in a new tab. */
export async function openAsTree({ workspace }: App, file: TFile, leaf?: WorkspaceLeaf): Promise<void> {
  // A view that was not looked at since Obsidian started is not loaded yet, but its state is known.
  const shown = workspace.getLeavesOfType(TREE_VIEW).find((one) => one.getViewState().state?.['file'] === file.path);
  if (leaf === undefined && shown !== undefined) return workspace.revealLeaf(shown);
  await (leaf ?? workspace.getLeaf('tab')).setViewState({ type: TREE_VIEW, state: { file: file.path }, active: true });
}

/** The method as a value of its own, which has to be called on a tab. */
type SetViewState = (this: WorkspaceLeaf, ...asked: Parameters<WorkspaceLeaf['setViewState']>) => Promise<void>;

/**
 * Shows the drawing wherever Obsidian would open the text of a tree, until the returned function is called.
 * Obsidian chooses a view by the extension of a file, and a tree has that of every other note.
 */
export function openTreesAsTrees(app: App): () => void {
  const prototype: { setViewState: SetViewState } = WorkspaceLeaf.prototype;
  const { setViewState } = prototype;
  const isTreeAt = (path: string) => {
    const file = app.vault.getFileByPath(path);
    return file !== null && isTree(app, file);
  };
  let isOn = true;
  const redirected: SetViewState = function (asked, ephemeral) {
    const isRedirected = isOn && opensAsTree(asked, this.getViewState(), isTreeAt);
    return setViewState.call(this, isRedirected ? { ...asked, type: TREE_VIEW } : asked, ephemeral);
  };
  prototype.setViewState = redirected;
  return () => {
    isOn = false;
    // Another plugin may have replaced it in turn, and still calls this one.
    if (prototype.setViewState === redirected) prototype.setViewState = setViewState;
  };
}

/** Whether a note says that it holds a tree. */
export function isTree({ metadataCache }: App, file: TFile): boolean {
  return metadataCache.getFileCache(file)?.frontmatter?.['ltp'] !== undefined;
}

export function showMenu(items: MenuItem[], event: MouseEvent): void {
  const menu = new Menu();
  for (const { title, section, isChecked, choose } of items) {
    // A choice may open a text box, which must not lose the focus to the menu as it closes.
    menu.addItem((item) => item.setTitle(title).setSection(section).setChecked(isChecked).onClick(() => window.setTimeout(choose)));
  }
  menu.showAtMouseEvent(event);
}
