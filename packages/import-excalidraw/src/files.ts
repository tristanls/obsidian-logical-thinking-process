import { writeTree } from '@ltp/engine';
import type { TreeKind } from '@ltp/engine';
import { readBoard } from './board.ts';
import { importGoalBoard } from './goal-board.ts';
import { importBoards } from './import.ts';
import { importPrerequisiteBoard } from './prerequisite-board.ts';
import type { Board } from './import.ts';
import { writeReport } from './report.ts';

/** The content of an `.excalidraw` file, and the file's name without its extension. */
export interface BoardFile {
  name: string;
  json: string;
}

/** A Markdown file, by its name without its extension. */
export interface MarkdownFile {
  name: string;
  text: string;
}

const REPORT = 'Import report';

/**
 * Turns up to four boards into a file for each tree and one for the report.
 * They link to each other by name, so they belong in one folder.
 * The report gets a number if its name is among the notes that are `taken` there; a tree keeps the name of its board.
 */
export function importFiles(boards: Partial<Record<TreeKind, BoardFile>>, taken: readonly string[] = []): MarkdownFile[] {
  const read = ({ name, json }: BoardFile): Board => ({ name, shapes: readBoard(json) });
  const { crt, frt, goal, prt } = boards;
  const goals = goal && importGoalBoard(read(goal));
  const prerequisites = prt && importPrerequisiteBoard(read(prt));
  const imported = importBoards({ ...(crt && { crt: read(crt) }), ...(frt && { frt: read(frt) }) });
  const trees = [
    ...(crt ? [{ name: crt.name, text: writeTree(imported.crt.tree) }] : []),
    ...(frt ? [{ name: frt.name, text: writeTree(imported.frt.tree) }] : []),
    ...(goal && goals ? [{ name: goal.name, text: writeTree(goals.tree) }] : []),
    ...(prt && prerequisites ? [{ name: prt.name, text: writeTree(prerequisites.tree) }] : []),
  ];
  // Many file systems, and links in Obsidian, do not tell upper from lower case.
  const names = trees.map(({ name }) => name.toLowerCase());
  const twice = trees.find((_, i) => names.indexOf(names[i]!) !== i);
  if (twice !== undefined) throw new Error(`Two of the new files would have the same name, "${twice.name}".`);
  const used = new Set([...names, ...taken.map((name) => name.toLowerCase())]);
  let report = REPORT;
  for (let count = 2; used.has(report.toLowerCase()); count++) report = `${REPORT} ${count}`;
  return [...trees, { name: report, text: writeReport(imported, goals, prerequisites) }];
}
