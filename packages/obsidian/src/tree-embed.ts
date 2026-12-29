import { Component, Keymap, setIcon, TFile } from 'obsidian';
import type { App } from 'obsidian';
import { showTree } from '@ltp/canvas';
import type { Shown } from '@ltp/canvas';
import { TreeFile } from './tree-file.ts';
import { isTree, openAsTree, surroundings } from './tree-view.ts';

/** What Obsidian tells about the place of an embed. */
interface Place {
  app: App;
  containerEl: HTMLElement;
}
type Embed = Component & { loadFile(): Promise<void> };
type MakeEmbed = (place: Place, file: TFile, subpath: string) => Embed;
/** Undocumented: how Obsidian shows a file within a note, a canvas or a preview, by the extension of the file. */
interface WithEmbeds extends App {
  embedRegistry?: { embedByExtension?: Record<string, MakeEmbed | undefined> };
}

/** Shows the tree in a note as a picture within another note, and follows its changes. */
class TreeEmbed extends Component {
  readonly #app: App;
  readonly #element: HTMLElement;
  readonly #note: TFile;
  /** Obsidian writes the size behind the `|` of an embed into its attributes, in live preview only after it made the embed. */
  readonly #resized = new MutationObserver(() => this.#resize());
  #open: { file: TreeFile; shown: Shown } | undefined;

  constructor({ app, containerEl }: Place, note: TFile) {
    super();
    this.#app = app;
    this.#element = containerEl;
    this.#note = note;
  }

  override onload(): void {
    this.#element.addClass('ltp-embed');
    this.#resized.observe(this.#element, { attributeFilter: ['width', 'height'] });
    this.#resize();
    this.registerEvent(this.#app.vault.on('modify', (changed) => {
      if (changed === this.#note) void this.#open?.file.reload();
    }));
  }

  override onunload(): void {
    this.#resized.disconnect();
    this.#close();
  }

  /** Obsidian calls this after it made the embed, and again when the embed is to be shown anew. */
  async loadFile(): Promise<void> {
    const { vault, workspace } = this.#app;
    const note = this.#note;
    const opened = await TreeFile.open({ read: () => vault.cachedRead(note), process: (change) => vault.process(note, change) });
    this.#close();
    this.#element.empty();
    if (!opened.ok) {
      this.#element.createDiv({ cls: 'ltp-refused', text: `${note.basename} cannot be shown as a tree. ${opened.reason}` });
      return;
    }
    const open = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      void openAsTree(this.#app, note, workspace.getLeaf(Keymap.isModEvent(event)));
    };
    const picture = this.#element.createDiv({ cls: 'ltp-canvas' });
    picture.addEventListener('dblclick', open);
    const link = this.#element.createDiv({ cls: 'markdown-embed-link', attr: { 'aria-label': 'Open tree' } });
    setIcon(link, 'lucide-maximize-2');
    link.addEventListener('click', open);
    this.#open = { file: opened.file, shown: showTree(picture, { ...surroundings(this.#app, note), store: opened.file.store, isStill: true }) };
  }

  #resize(): void {
    for (const side of ['width', 'height']) {
      const size = Number(this.#element.getAttribute(side));
      this.#element.setCssProps({ [`--ltp-asked-${side}`]: size > 0 ? `${size}px` : '' });
      this.#element.toggleClass(`ltp-has-${side}`, size > 0);
    }
  }

  #close(): void {
    this.#open?.shown.close();
    this.#open = undefined;
  }
}

/**
 * Shows the drawing wherever Obsidian would embed the text of a whole tree, until the returned function is called.
 * An embed of a part, such as one entity, stays text, and so does every embed in an exported PDF.
 */
export function embedTreesAsTrees(app: App): () => void {
  const makers = (app as WithEmbeds).embedRegistry?.embedByExtension;
  const makeText = makers?.['md'];
  if (makers === undefined || makeText === undefined) return () => {};
  let isOn = true;
  const make: MakeEmbed = (place, file, subpath) => {
    // Obsidian prints from a hidden window, where the boxes are never measured and the picture would stay empty.
    const isPrinted = place.containerEl.closest('.print') !== null;
    return isOn && !subpath && !isPrinted && isTree(app, file) ? new TreeEmbed(place, file) : makeText(place, file, subpath);
  };
  makers['md'] = make;
  // What is on the screen already was made without it.
  const showAnew = () => app.workspace.trigger('post-processor-change');
  showAnew();
  return () => {
    isOn = false;
    // Another plugin may have replaced it in turn, and still calls this one.
    if (makers['md'] === make) makers['md'] = makeText;
    showAnew();
  };
}
