import { ButtonComponent, ItemView, Notice, Platform, Scope, TFile } from 'obsidian';
import type { ViewStateResult, WorkspaceLeaf } from 'obsidian';
import { picturesOf, showTree, subjectOf, tell, toPng } from '@ltp/canvas';
import type { Picture, Shown } from '@ltp/canvas';
import { compare, FileStore, readTree, updatesIn } from '@ltp/engine';
import type { Tree } from '@ltp/engine';
import { snapshotsOf } from './snapshots.ts';
import { showMenu } from './tree-view.ts';

export const CHANGES_VIEW = 'ltp-changes';

/** One picture of an update. It is a copy, so whatever is done to it leaves the tree as it is. */
interface Scene {
  name: string;
  picture: Picture;
  store: FileStore;
  /** The text for a post, which both pictures of one update share. */
  post: { text: string };
  /** What was composed, by which it is found again after another comparison. */
  composed: string;
}

const SHOWS: Record<Picture['shows'], string> = { both: '', before: ', before', after: ', after' };

/** Shows what changed in a tree since a snapshot, one update at a time, as pictures to arrange, to annotate and to copy into a post. */
export class ChangesView extends ItemView {
  #note: TFile | undefined;
  /** The path of the snapshot to compare with; without one, the last. */
  #chosen: string | undefined;
  #scenes: Scene[] = [];
  #open: { scene: Scene; shown: Shown } | undefined;
  /** Counts the comparisons, because another may be asked for while the notes are read. */
  #asked = 0;

  constructor(leaf: WorkspaceLeaf) {
    super(leaf);
    this.icon = 'git-compare';
    this.scope = new Scope(this.app.scope);
    this.scope.register(null, null, (event) => (this.#open?.shown.press(event) ? false : undefined));
    this.addAction('refresh-cw', 'Compare again', () => void this.#compare());
  }

  override getViewType(): string {
    return CHANGES_VIEW;
  }

  override getDisplayText(): string {
    return this.#note === undefined ? 'Changes' : `Changes in ${this.#note.basename}`;
  }

  override getState(): Record<string, unknown> {
    return { file: this.#note?.path, snapshot: this.#chosen };
  }

  override async setState(state: unknown, result: ViewStateResult): Promise<void> {
    const { file, snapshot } = (state ?? {}) as { file?: string; snapshot?: string };
    this.#note = (file !== undefined && this.app.vault.getFileByPath(file)) || undefined;
    this.#chosen = snapshot;
    await super.setState(state, result);
    await this.#compare();
  }

  override async onClose(): Promise<void> {
    this.#close();
  }

  /** Composes the pictures anew; one that comes out as before stays as it was arranged. */
  async #compare(): Promise<void> {
    const asked = ++this.#asked;
    const note = this.#note;
    const earlier = this.#scenes;
    const last = this.#open?.scene;
    this.#close();
    this.contentEl.empty();
    this.contentEl.addClass('ltp-changes');
    const tell = (text: string) => void this.contentEl.createDiv({ cls: 'ltp-refused', text });
    if (note === undefined) return tell('The note of the tree is gone.');
    const snapshots = snapshotsOf(this.app, note);
    const snapshot = snapshots.find(({ file }) => file.path === this.#chosen) ?? snapshots[0];
    if (snapshot === undefined) return tell(`${note.basename} has no snapshot yet. Run Snapshot first; what changes from then on is shown here.`);
    const [before, after] = await Promise.all([this.#read(snapshot.file), this.#read(note)]);
    if (asked !== this.#asked) return;
    if (typeof before === 'string') return tell(before);
    if (typeof after === 'string') return tell(after);

    this.#scenes = scenesOf(before, after).map((scene) => earlier.find(({ composed }) => composed === scene.composed) ?? scene);
    const side = this.contentEl.createDiv({ cls: 'ltp-changes-side' });
    const label = side.createEl('label', { text: 'Since' });
    const list = label.createEl('select', { cls: 'dropdown' });
    snapshots.forEach(({ file, at }, i) => list.createEl('option', { value: file.path, text: i === 0 ? `last snapshot, ${at}` : at }));
    list.value = snapshot.file.path;
    list.addEventListener('change', () => {
      this.#chosen = list.value;
      void this.#compare();
    });
    if (this.#scenes.length === 0) {
      side.createEl('p', { text: 'Nothing has changed, except perhaps where the boxes stand.' });
      return;
    }
    const scenes = side.createDiv({ cls: 'ltp-changes-list' });
    const more = side.createDiv({ cls: 'ltp-changes-post' });
    const canvas = this.contentEl.createDiv({ cls: 'ltp-canvas' });
    const buttons = this.#scenes.map((scene) => {
      const button = scenes.createEl('button', { text: scene.name });
      button.addEventListener('click', () => show(scene));
      return button;
    });
    const show = (scene: Scene) => {
      this.#close();
      buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(this.#scenes[i] === scene)));
      canvas.empty();
      this.#open = {
        scene,
        shown: showTree(canvas, {
          store: scene.store, marks: scene.picture.marks, isMac: Platform.isMacOS,
          onFollow: () => {}, onOpen: () => {}, onTell: (text) => new Notice(text, 15_000), onMenu: showMenu,
        }),
      };
      this.#showPost(more, scene);
    };
    show(this.#scenes.find((scene) => scene === last) ?? this.#scenes[0]!);
  }

  #showPost(element: HTMLElement, { post }: Scene): void {
    element.empty();
    element.createEl('p', { text: 'Move boxes and add notes, lines or areas to explain the picture. The tree itself stays as it is.' });
    const actions = element.createDiv({ cls: 'ltp-changes-actions' });
    new ButtonComponent(actions).setButtonText('Copy picture').setCta().onClick(() => this.#export(async (picture) => {
      const { navigator, ClipboardItem } = this.containerEl.doc.defaultView!;
      await navigator.clipboard.write([new ClipboardItem({ [picture.type]: picture })]);
      new Notice('The picture is in the clipboard.');
    }));
    new ButtonComponent(actions).setButtonText('Save picture').onClick(() => this.#export(async (picture, note) => {
      const { fileManager, vault } = this.app;
      const path = await fileManager.getAvailablePathForAttachment(`${note.basename} changes.png`, note.path);
      await vault.createBinary(path, await picture.arrayBuffer());
      new Notice(`Saved: ${path}`);
    }));
    const text = element.createEl('textarea', { attr: { 'aria-label': 'Text for a post' } });
    text.value = post.text;
    text.addEventListener('input', () => { post.text = text.value; });
    new ButtonComponent(element).setButtonText('Copy text').onClick(async () => {
      await this.containerEl.win.navigator.clipboard.writeText(post.text);
      new Notice('The text is in the clipboard.');
    });
  }

  async #export(use: (picture: Blob, note: TFile) => Promise<void>): Promise<void> {
    if (this.#open === undefined || this.#note === undefined) return;
    const { scene, shown } = this.#open;
    shown.finish();
    const unseen = this.containerEl.doc.body.createDiv({ cls: 'ltp-unseen' });
    try {
      await use(await toPng({ tree: scene.store.tree, marks: scene.picture.marks }, unseen), this.#note);
    } catch (error) {
      new Notice(`There is no picture. ${error instanceof Error ? error.message : String(error)}`, 0);
    } finally {
      unseen.remove();
    }
  }

  async #read(file: TFile): Promise<Tree | string> {
    const read = readTree(await this.app.vault.read(file));
    return read.ok ? read.tree : `${file.basename} cannot be read as a tree. ${read.reason}`;
  }

  #close(): void {
    this.#open?.shown.close();
    this.#open = undefined;
  }
}

function scenesOf(before: Tree, after: Tree): Scene[] {
  const comparison = compare(before, after);
  return updatesIn(comparison).flatMap((update) => {
    const id = subjectOf(comparison, update);
    const subject = comparison.entities.get(id);
    const { role, number, text: said } = subject?.after ?? subject?.before ?? comparison.after.entities.find((entity) => entity.id === id)!;
    const text = tell(comparison, update);
    const post = { text };
    return picturesOf(comparison, update).map((picture): Scene => ({
      name: `${role === undefined ? '' : `${role} `}${number} ${said}${SHOWS[picture.shows]}`, picture, store: new FileStore(picture.tree), post,
      composed: JSON.stringify([text, picture.shows, picture.tree, [...picture.marks.entities], [...picture.marks.relations], [...picture.marks.groups], picture.marks.parted]),
    }));
  });
}
