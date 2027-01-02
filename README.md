# Logical Thinking Process for Obsidian

An Obsidian plugin for the trees of Dettmer's Logical Thinking Process.
It handles Goal Trees, Current Reality Trees (CRT), Evaporating Clouds, Future Reality Trees (FRT) and Prerequisite Trees.

Each tree is an ordinary Markdown note, which the plugin can show as a drawing.
The plugin imports trees from Excalidraw, exports them to it or as a website, shows them, and changes them in the drawing or in the text of the note.
On a phone it shows one entity at a time; on a tablet the drawing can only be viewed so far.

![Causes are added to a tree and joined](docs/tutorial/overview.gif)

The [tutorial](docs/tutorial.md) shows every step with a short recording.

## Install

1. In Obsidian, open **Settings → Community plugins**, and turn community plugins on if they are off.
2. Select **Browse**, search for `Logical Thinking Process`, and select **Install** and then **Enable**.

If the plugin is not listed there, it can be installed by hand:

1. Download `main.js`, `manifest.json` and `styles.css` from the newest release of this repository on GitHub.
2. Put them into the folder `.obsidian/plugins/logical-thinking-process` of the vault.
3. Restart Obsidian, open **Settings → Community plugins**, and enable **Logical Thinking Process**.

Showing a tree and changing it in the drawing have been tried in Obsidian 1.16 on a Mac, and not yet on a phone.

## Use

The commands below are in the command palette, which opens with Ctrl+P, or Cmd+P on a Mac.

### Make a new tree

Run **New Goal Tree**, **New Current Reality Tree**, **New Evaporating Cloud**, **New Future Reality Tree** or **New Prerequisite Tree**.
This makes a note where Obsidian puts new notes, and opens it as a drawing.
A new Evaporating Cloud already has its objective, two requirements and two conflicting prerequisites, to be filled in.

### Import Excalidraw boards

1. Put the `.excalidraw` files into the vault.
   Boards that the Excalidraw plugin saved as `.excalidraw.md` cannot be read.
2. Run **Import Excalidraw boards**.
3. Choose the board of the CRT, the FRT, the Goal Tree, the Prerequisite Tree or several of them, and select **Import**.
   A CRT and an FRT that cite each other belong in one import, because that is how their links are matched.

This writes one note for each tree, named after its board, and a note called `Import report`, or `Import report 2` and so on if there is one already.
All of them go into the folder of the first board, in the order CRT, FRT, Goal Tree, Prerequisite Tree.
There is no import for an Evaporating Cloud.
The boards are not changed, and if the note of a tree already exists, nothing is written.
To import the same board again, first delete or rename its note.

The report opens by itself.
Its section **To settle** has a checkbox for everything that was left out or may mean something else; the rest lists what was inferred.

### Export to Excalidraw

Run **Export to Excalidraw** in an open tree, or right-click its note in the file list and choose it there.
On a computer, a dialog asks where to save the drawing as an `.excalidraw` file.
On a phone or tablet the file is written beside the note, and numbered if there is one with that name already; Obsidian leaves it out of its list of files, because it cannot open it.
Open it on excalidraw.com or in any other program for such boards; the tree and the board are separate from then on.

- Everything stands where it stands in the drawing, and arrows follow a box that is moved, but the mark of a group does not.
- The board says what the drawing says, except for the owners.
  Notes on boxes and arrows, links, the archive and the system definition are left out, because the drawing shows them only on a click.
  So are **violated by** and **satisfied by**, which are written in the other tree.
  The assumptions of an Evaporating Cloud are listed beneath it.
- A CRT or an FRT keeps its numbers, wording, roles, arrows and groups when the board is imported again.
  A group is lost if the arrow of another one crosses its mark.
  Dates and links to other trees do not come back as such, and in the other kinds of tree the number becomes a part of the text.

### Export to website

Run **Export to website** in an open tree, or right-click its note in the file list and choose it there.
The tree becomes one `.html` file, which is saved as a board is and holds everything that it needs.
Open it in any browser, or put it on any web host, there best under the name `index.html`; export again after a change and replace the file.

- The page shows the drawing with everything in its place, and in dark colors where the device of the reader is set to them.
- Readers drag to move it, scroll or use two fingers as in the plugin, and click an entity to see its state, notes and links.
  The number on an arrow of an Evaporating Cloud shows the assumptions behind it, the sign on a loop reads the loop aloud, and a pencil shows notes.
- The address of an opened entity ends in its number, such as `index.html#5`, so it can be sent to others.
- These are not in the file at all: owners, who set a state and why, due dates, reservations, questions, lines that the plugin does not understand, the system definition and the archive.
  Of an archived entity that is still a cause, only the number is shown.
- Everything else can be read by anyone who has the file, also the wording of notes and of links to other notes; such links lead nowhere.
  **Violated by** and **satisfied by** are left out, because they are written in the other tree.

### Show a tree

The note of a tree opens as a drawing, wherever it is opened from.
A link to an entity, such as `[[Goal Tree#^5]]`, and a search result select that entity in the drawing.
A tab that shows the text stays with the text; run **Open as tree**, or right-click the note in the file list and choose **Open as tree**, to return to the drawing.

An embed of a tree, such as `![[Goal Tree]]`, shows the drawing within another note, as does a preview of a link to it and a box on an Obsidian canvas.

- The picture follows every change of the tree, but the tree is changed only where it is opened: double-click the picture, or click the button at its top right.
- `![[Goal Tree|400]]` makes it 400 pixels wide, and `![[Goal Tree|400x300]]` also 300 high.
- An embed of one entity, such as `![[Goal Tree#^5]]`, shows its text, and so does every embed in an exported PDF.

In the drawing itself:

- Scroll to move the view, or drag with Space held down.
- Pinch, or scroll with Ctrl or Cmd held down, to zoom.
- Shift+1 shows the whole tree, and Shift+2 what is selected.
- Ctrl/Cmd+F searches texts and numbers; Enter goes to the next result.
- Click **Questions** at the top right, or press `Q`, for what is unfinished or doubtful, by kind: causes not yet considered, drafts, open reservations, UDEs without a critical cause, and so on.
  Click an entity in the list to select it in the drawing.
- Click **Details** at the top right, or press `I`, for the reservations, owner, due date, links and relations of the selected entity.
- Click **Archive** at the top right, or press `E`, for the entities that were taken off the drawing, with what became of them.
- In an Evaporating Cloud, click the number on an arrow or on the conflict for the assumptions behind it.
- In a reinforcing loop, click `↻` on the arrow that leads back to read the loop aloud.
- In a Goal Tree, click **System** at the top right, or press `S`, for what is in the span of control, the sphere of influence and the external environment.
- Click **mirrors**, **same as**, **violates**, **violated by**, **satisfies** or **satisfied by** in a box to open the other tree at that entity.
- Click the pencil on a box, mark or line to read its notes.
- Click **Open as note** at the top right to see the text.

| In the drawing | Meaning |
|---|---|
| Red, green or blue border | UDE, DE or injection; in an Evaporating Cloud red for a prerequisite and blue for a requirement or injection |
| Thick border | Critical cause, Schwerpunkt, or the goal or objective |
| **Schwerpunkt, one of 2** in red | The tree has more than one Schwerpunkt |
| Stop sign in front of a box | Obstacle that blocks it |
| Stop sign behind a box | Obstacle that the box overcomes |
| Green, with a check mark | In a Goal Tree, Evaporating Cloud or Prerequisite Tree, met or overcome |
| Dashed border | Draft, or an injection or entity of a Goal Tree that belongs to the system named in the box |
| Short dashed arrow that leads up to nothing | The entity also serves something not shown |
| Faded, with the text struck through | Dropped or not needed |
| Oval across arrows | AND: all of these causes are needed together |
| MAG | Each of these causes contributes a part |
| `?` | Causes not yet considered |
| Number in a small dashed box | A cause that is in the archive |
| Thick arrow that leads back, with `↻ −` or `↻ +` | Negative or positive reinforcing loop |
| Dashed red line | The two entities conflict |
| Number in a circle on a line | How many assumptions stand behind it; blue if one of them is broken |
| Dotted blue line | The injection breaks an assumption behind the arrow or conflict |
| Dashed outline | The entities that a note is about |
| Colored area with a name | A part of the tree that the author marked |
| Line without an arrowhead, black and dashed unless you choose otherwise | A boundary that the author drew, such as the one between two systems |
| Number in italics | Not yet written to the note, so the number may still change |

### Show others what changed

1. Run **Snapshot** in the command palette, or right-click the note of the tree and choose it, whenever you have told others about the tree.
2. Change the tree.
3. Run **Changes since last snapshot**.

A tab opens with a picture for each update: changes that arrows connect are one update, and others are separate.

- What is new is green, what is gone or no longer true is red, and what is there as before but says something else is orange.
  A word on the box says what happened, and everything around it is faded.
- Arrows of causes that are grouped otherwise than before are orange, with a word beside them, such as **now AND** or **no longer AND**.
- The picture is a copy of that part of the tree, so move its boxes, and add notes, lines and areas to explain it; the tree itself stays as it is.
- **Copy picture** puts it into the clipboard as a PNG, and **Save picture** into the vault.
- The text beneath lists the same changes for a post; edit it and click **Copy text**.
- If something else stands by now where a removed box stood, there is one picture of the tree before and one after.
- Choose an earlier snapshot at the top left to compare with that one.
- **Compare again** at the top right takes in what changed in the tree since; pictures that this changes lose what was done to them, and so do all when the tab is closed.
- Boxes that were only moved, notes, areas, owners, due dates, links, reservations and relations to other trees are not told as changes, and the pictures leave them out.

A snapshot is a note in the folder `Snapshots` beside the tree.
It opens as a drawing that cannot be changed, and does not count as another tree in questions and links.
Delete those that you no longer need.
The pictures are made on a computer; a snapshot can be taken on a phone too.

On a phone, a tree opens on one entity, with its effects above it and its causes below.

- Tap another entity to go to it, and the number with `‹` at the top left to go back.
- Tap **Search** to find entities and notes by their words or number.
- Tap **Questions** for the same list of what is unfinished or doubtful.
- Tap **Whole tree** for the drawing, and an entity in it to return to the list with that entity.

### Change a tree on a phone

| To | Do this |
|---|---|
| Change a text | Tap **Reword** |
| Set role, state, draft or critical cause | Tap **State** |
| Add a note | Tap **Note** |
| Write down or break an assumption in an Evaporating Cloud | Tap the number of assumptions beneath the requirement or conflict |
| Add a cause or effect | Tap **Add an effect** above the entity, or **Add a cause** below it, and type; an entity that is in the tree already can be chosen instead |
| Add a cause to a group | Tap **Add to this AND** or **Add to this MAG** |
| Say that causes are not yet considered | Tap **Add a ?** beneath the causes or in an AND or MAG |
| Dismiss a question | Tap **Dismiss** beneath it in **Questions**; **Ask again** at the entity brings it back |
| Set reservations, owner, due date, links or relations to other trees | Tap **Details** |
| Remove a reservation | Tap **Remove** beside it in **Details** or **Questions** |
| Undo and redo | Tap **Undo**, and then **Redo** |

Everything else is changed on a computer or in the note.

### Change a tree in the drawing

The note is written a second after the last change, and when the drawing is closed.
If the note changes elsewhere in the meantime, both changes are kept, and the plugin says so if one of them no longer fits.

| To | Do this |
|---|---|
| Add an entity | Double-click the empty canvas, or right-click it to choose UDE, DE or, in an FRT, injection first; in an Evaporating Cloud, injection or one of its roles; in a Prerequisite Tree, objective or obstacle |
| Write down an assumption in an Evaporating Cloud | Click the number on the arrow or conflict, type and press Enter |
| Break an assumption with an injection | Click the number and type the injection beneath the assumption, or choose one that is there; or draw an arrow from the injection to the arrow or conflict |
| Say which injection in the FRT it became | Right-click the injection and choose **Same as…** |
| Say what blocks an entity in a Prerequisite Tree | Drag the obstacle onto it |
| Say what overcomes an obstacle | Drag the obstacle from what it blocks to that box |
| Add a connected entity | Select an entity and press Ctrl/Cmd+Up for an effect, Down for a cause, Left or Right for another cause of the same effect; in an Evaporating Cloud, Right for what it requires, Left for what requires it, Up or Down for another requirement |
| Change a text | Double-click it, or select it and press Enter; Esc or Ctrl/Cmd+Enter finishes |
| Set role, state, draft or critical cause | Right-click an entity; with several selected, right-click one of them |
| Draw an arrow | Drag from the edge of the cause, or press `A` and drag from anywhere on it, to the effect |
| Add a cause to a group | Release the arrow on the oval or MAG |
| Join a cause with another by AND | Release its arrow on the arrow of the other |
| Add an effect to a cause | Release the arrow on the empty canvas |
| Move an arrow | Select it and drag one of its ends |
| Select several | Shift+click, or drag a box around them |
| Join causes | Select them and press Ctrl/Cmd+G for AND, or `M` for MAG; a single cause also gets a `?` |
| Say that causes are not yet considered | Right-click the effect, an AND or a MAG and choose **Causes not yet considered (?)**; choose it again to take the `?` away |
| Separate a group | Select it and press Ctrl/Cmd+Shift+G |
| Add a note | Press `N`; it is about whatever is selected |
| Change which entities a note is about | Select the note and the entities, right-click one of them and choose **Add to this note** or **Take out of this note** |
| Change or remove a note | Double-click its text; a note without text is removed |
| Mark an area | Press `L`, click around the entities and then on the first point again, and type a name |
| Draw a boundary | Press `L`, click along it, and press Esc |
| Move an area | Drag its outline; what stands in it stays |
| Move entities in or out of an area | Drag them, or select the area by its outline or name and drag its points; a drag from between two points adds one, and a double-click removes one |
| Color an area or a boundary | Select it by its line or name and choose at the top left: **Stroke** for the line, **Background** for the inside of an area; the last color in each row opens all colors, shades and the hex code |
| Change the width, style or opacity of an area's outline or of a boundary | Select it and choose at the top left; the slider fades the color of an area too |
| Fill an area otherwise | Select it and choose **Hachure**, **Cross-hatch** or **Solid** beneath the colors; Alt+click on Hachure, or Option+click on a Mac, gives a zigzag |
| Move the name of an area | Drag it within the area; to let it find a place by itself again, right-click it and choose **Let the name find its place** |
| Name or remove an area | Right-click its outline or name |
| Arrange everything beneath an entity | Right-click it and choose **Tidy this branch**; the entity itself stays where it is, and areas keep the entities that are in them |
| Dismiss a question | Click **Dismiss** beneath it in **Questions**; to bring it back, right-click the entity and choose **Ask again** |
| Say which UDE a DE mirrors | In the FRT, right-click the DE and choose **Mirrors…**; the UDEs that no DE mirrors yet are listed first, and a search finds the others |
| Give a UDE its DE | In the CRT, right-click the UDE and choose **Go to the FRT…**, because a mirror is written there |
| Say what a UDE violates in a Goal Tree | In the CRT, right-click the UDE and choose **Violates…** |
| Say what a DE satisfies in a Goal Tree | In the FRT, right-click the DE and choose **Satisfies…** |
| Name the injection on which the effort is concentrated | In the FRT, right-click it and choose **Schwerpunkt**; choose it again to take the mark away. With more than one, each is marked in red and listed in **Questions** |
| Say that an injection, or an entity in a Goal Tree, belongs to another system | Right-click it and choose **Of another system…**, or a system that is listed |
| Say that an entity in a Goal Tree serves more than the tree shows | Right-click it and choose **Also serves something not shown** |
| Change the system definition of a Goal Tree | Press `S` |
| Say that an entity restates one in another tree | Right-click it and choose **Same as…** |
| Copy a part of a CRT into an FRT | Select it and press Ctrl/Cmd+C, or right-click an entity and choose **Copy with everything beneath**; then point to a place in the FRT and press Ctrl/Cmd+V, or right-click there and choose **Paste** |
| Add a reservation | Right-click the entity and choose **Add a reservation…** |
| Remove a reservation, a mirror or a "same as" | Right-click the entity and choose the line that begins with **Remove**; a reservation can also be removed in **Questions** |
| Set owner, due date or links | Select the entity, press `I` and type; Enter or a click elsewhere keeps the text, but a link to a note that does not exist yet needs Enter |
| Say that two entities conflict | Select both, right-click one of them and choose **In conflict**; choose it again to take it back |
| Show an entity in a second place | Select it and press Ctrl/Cmd+D |
| Remove something | Select it and press Delete |
| Remove an entity that was a mistake | Select it, press Delete and click **Delete for good**; for one in the archive, press `E` and click the same beneath it |
| Give a new number where two devices used the same one | Right-click the entity and choose **Give a new number**; for two notes, click **Give one a new number** in **Questions** |
| Bring back what was removed | Press `E` and click **Restore** beneath the entity |
| Move along the arrows | Alt+Arrow, or Option+Arrow on a Mac |
| Undo and redo | Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z |

- Delete moves an entity to the archive and asks for its outcome; one without a text is removed for good.
- **Delete for good** keeps nothing of an entity: its notes and arrows go too, and only undo brings it back.
  If the entity is shown in several places, only the selected one goes.
- Delete on the oval, MAG or the arrow of a group removes the group with the causes in it, but not their entities.
- An entity that was dropped is still dropped when it is restored; its state can then be changed in the menu.
- Several things deleted at once come back one at a time with undo.
- A state chosen in the menu gets today's date, and **Dropped** also asks for a reason, which may be left empty.
- Before an entity is dropped, the effects that would lose their support are listed; those that are checked are dropped with it.
- In a Goal Tree, **Dropped** also asks whether the entity is no longer needed or cannot be had; only the second affects what requires it.
- An obstacle that is **Dropped** is either no longer in the way or cannot be overcome.
- AND, MAG and `?` do not exist in a Goal Tree, Evaporating Cloud or Prerequisite Tree, because everything that an entity requires is needed.
- An injection stays an injection, so the menu offers no role for it.
- A link is the name of a note or a web address.
  While a name is typed, the notes that match it are listed; Enter takes the one that is marked, and a click takes any.
  A name that no note has yet is the last in the list, and is discarded if the field is left without choosing it.
- Everything that the menu says about reservations and other trees can also be done in **Details**.

### Change a tree in the note

```markdown
- UDE 1 Orders arrive late. ^1
	- because all of
		- 2
		- 3
	- because 4
- 2 The warehouse packs by hand. ^2
- 3 Orders double in December. ^3
- 4 Addresses are often wrong. ^4
```

- An entity is a list item with an optional role (`UDE`, `DE` or `INJECTION`), its number, its text, and the number again after `^`.
- Injections have numbers of their own, such as `i5`.
- `because` names a cause by its number, and each `because` is enough by itself.
  `all of` stands for AND, `partly` for MAG, and `?` for causes not yet considered.
- The block `%% ltp-layout` at the end holds the place of each box: its number, then the distance from the left and from the top.
  An entity without a place is drawn in a row beneath the others.
  Areas and boundaries follow as lines that begin with `area` and `boundary`.

In a Goal Tree, the roles are `GOAL`, `CSF` and `NC`, and `requires` takes the place of `because`.
There, everything that is listed is needed.

In an Evaporating Cloud, the roles are `OBJECTIVE`, `REQUIREMENT`, `PREREQUISITE` and `INJECTION`:

```markdown
- REQUIREMENT 2 Packing is fast. ^2
	- requires 4
		- assuming All orders are packed the same way.
			- broken by i1
- PREREQUISITE 4 Orders are packed by a machine. ^4
	- conflicts with 5
		- assuming There is only one packing line.
- PREREQUISITE 5 Orders are packed by hand. ^5
- INJECTION i1 Fragile orders get a line of their own. ^i1
```

In a Prerequisite Tree, the roles are `OBJECTIVE`, `IO` and `OBSTACLE`:

```markdown
- OBJECTIVE 1 Orders arrive on time. ^1
	- blocked by 2
	- requires 4
- OBSTACLE 2 No carrier comes here daily. ^2
	- overcome by 3
- IO 3 A second carrier is under contract. ^3
- IO 4 The packing line is installed. ^4
```

`requires` stands for something that only has to come first.

A new tree is a note that begins like this, with `crt`, `ec`, `frt`, `goal` or `prt`:

```markdown
---
ltp: crt
format: 1
---

# Name of the tree
```

## Develop

This needs [NVM](https://github.com/nvm-sh/nvm), which provides the right version of Node.

```sh
nvm install
npm ci
npm run build
```

The plugin is then in `packages/obsidian/dist`, and `npm run typecheck` checks the types.

This repository is a copy, made anew for each release from the one where the plugin is developed and tested.
Issues are welcome here.
A pull request is not merged here but carried over by hand, and arrives with the next release.

## License

The plugin is under the [MIT License](LICENSE).
The libraries built into it are listed with their licenses in [THIRD-PARTY-LICENSES.md](THIRD-PARTY-LICENSES.md).
The font Excalifont is under the [SIL Open Font License](packages/canvas/src/fonts/LICENSE).
