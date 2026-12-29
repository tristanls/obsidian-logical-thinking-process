import { FileStore, readTree, writeTree } from '@ltp/engine';
import type { Edit, Problem } from '@ltp/engine';

/** A note, as far as keeping a tree in it goes. */
export interface Note {
  read(): Promise<string>;
  /** Replaces the text with what `change` makes of it, with no other write in between. */
  process(change: (text: string) => string): Promise<unknown>;
}

export type Done = { ok: true } | { ok: false; reason: string };

/** Keeps a tree and the note it is in the same. */
export class TreeFile {
  readonly store: FileStore;
  readonly problems: readonly Problem[];
  readonly #note: Note;
  /** The note as it was last read or written here. */
  #text: string;
  /** Saving and reloading wait for each other; in between, the note would have edits that still count as unsaved. */
  #last: Promise<unknown> = Promise.resolve();

  private constructor(note: Note, text: string, store: FileStore, problems: readonly Problem[]) {
    this.#note = note;
    this.#text = text;
    this.store = store;
    this.problems = problems;
  }

  static async open(note: Note): Promise<{ ok: true; file: TreeFile } | { ok: false; reason: string }> {
    const text = await note.read();
    const read = readTree(text);
    return read.ok ? { ok: true, file: new TreeFile(note, text, new FileStore(read.tree), read.problems) } : read;
  }

  /** Writes the unsaved edits, on top of whatever the note has become; an unreadable note is left as it is. */
  save(): Promise<Done> {
    return this.#next(async () => {
      if (this.store.unconfirmed.length === 0) return { ok: true };
      let done: Done = { ok: true };
      let text = '';
      let written: readonly Edit[] = [];
      await this.#note.process((current) => {
        done = this.#take(current);
        if (!done.ok) return current;
        written = this.store.unconfirmed;
        text = writeTree(this.store.tree);
        return text;
      });
      if (done.ok) {
        this.#text = text;
        this.store.saved(written);
      }
      return done;
    });
  }

  /** Takes over the note after it changed, unless the change was made here. */
  reload(): Promise<Done> {
    return this.#next(async () => this.#take(await this.#note.read()));
  }

  #take(text: string): Done {
    if (text === this.#text) return { ok: true };
    const read = readTree(text);
    if (!read.ok) return read;
    this.#text = text;
    this.store.reload(read.tree);
    return { ok: true };
  }

  #next(work: () => Promise<Done>): Promise<Done> {
    const next = this.#last.then(work).catch((error: unknown): Done => ({ ok: false, reason: error instanceof Error ? error.message : String(error) }));
    this.#last = next;
    return next;
  }
}
