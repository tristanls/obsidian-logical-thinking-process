# Tutorial

This tutorial follows a bakery whose cakes are not ready in time.
Each step has a short recording that shows it in Obsidian.
The labels at the bottom of a recording name the keys that are pressed; **Ctrl/Cmd** is Ctrl on Windows and Linux, and Cmd on a Mac.

Install the plugin first, as the [README](../README.md#install) describes.
The README also lists [every command and gesture](../README.md#use), including those for a phone.

1. [Make a tree](#1-make-a-tree)
2. [Build a Current Reality Tree](#2-build-a-current-reality-tree)
3. [Find the way in a large tree](#3-find-the-way-in-a-large-tree)
4. [Keep track of what is open](#4-keep-track-of-what-is-open)
5. [Build the other trees](#5-build-the-other-trees)
6. [Link the trees](#6-link-the-trees)
7. [Import and export](#7-import-and-export)
8. [Show others what changed](#8-show-others-what-changed)

## 1. Make a tree

### Start a new tree

1. Press Ctrl/Cmd+P to open the command palette.
2. Type `new current` and press Enter to run **New Current Reality Tree**.

The other kinds of trees have a command each: **New Goal Tree**, **New Evaporating Cloud**, **New Future Reality Tree** and **New Prerequisite Tree**.

![A new tree is made from the command palette](tutorial/new-tree.gif)

### Change between drawing and text

A tree is an ordinary note, and the drawing is another view of it.

- Click the note in the file list, or a link to it, to see the drawing.
- Click **Open as note** at the top right to see the text.
- Right-click the note in the file list and choose **Open as tree** to return to the drawing.

Changes in the drawing are written to the note a second later.

![A note opens as a tree, is shown as text and then as a tree again](tutorial/open-as-tree.gif)

### Show a tree in another note

1. Type `![[` and the name of the tree in any note, and press Enter.
2. Move the cursor to another line to see the drawing.
3. Double-click the drawing to open the tree.

The drawing in the note follows every change of the tree.
For a smaller one, write its width in pixels behind the name, as in `![[Goal Tree|400]]`.

![A tree is embedded in a note and opened from there](tutorial/embed.gif)

## 2. Build a Current Reality Tree

A Current Reality Tree (CRT) starts from an undesirable effect (UDE) and leads down to its causes.

### Add the undesirable effect

1. Right-click the empty canvas and choose **New UDE**.
2. Type what is wrong, as a full sentence.
3. Press Ctrl/Cmd+Enter to finish.

![A UDE is added from the right-click menu](tutorial/first-entity.gif)

### Add another entity

Double-click the empty canvas, type and press Ctrl/Cmd+Enter.
The entity gets the next number by itself.

![An entity is added with a double click](tutorial/add-entity.gif)

### Draw an arrow

Drag from the edge of the cause to its effect.
The arrow reads: *if* cakes are finished after the promised time, *then* customers get their cakes late.

![An arrow is drawn from the cause to the effect](tutorial/draw-arrow.gif)

### Add causes with the keyboard

Click an entity to select it, and then:

- Ctrl/Cmd+Down adds a cause beneath it, already connected.
- Ctrl/Cmd+Right adds another cause of the same effect.
- Ctrl/Cmd+Up adds an effect above it.

![Two causes are added with the arrow keys](tutorial/add-causes.gif)

### Join causes that each contribute a part

Separate arrows say that each cause is enough by itself.
Here, the full oven and the slow decorating each make the cakes a little later.

1. Click the first cause.
2. Hold Shift and click the other one.
3. Press `M`.

**MAG** now says that each cause contributes a part of the effect.

![Two causes are joined by MAG](tutorial/group-mag.gif)

### Join causes that are needed together

The oven is full only because of two things at once: most cakes are ordered for Saturday, *and* cakes are baked on the day of pickup.

Select both causes and press Ctrl/Cmd+G.
The oval across their arrows stands for AND: one of them alone would not cause the effect.

To separate a group again, select it and press Ctrl/Cmd+Shift+G.

![Two causes are joined by AND](tutorial/group-and.gif)

### Change a text and move a box

Double-click a text to change it.
The old text is selected, so typing replaces it.

Drag a box to move it; its arrows follow.

![A text is replaced and the box is moved](tutorial/change-text.gif)

### Mark a critical cause

A critical cause is one to act on, because much follows from it and it can be changed.
The bakery can decide when it bakes, but not when its customers want their cakes.

Right-click the entity and choose **Critical cause**.
The same menu sets the role and the state.

![An entity is marked as a critical cause](tutorial/mark-cause.gif)

### Close a loop

Some effects feed their own causes.
The late cakes make everyone hurry, cakes are spoiled and baked again, and that fills the oven even more.

Draw the arrow from the last effect back to the first cause, as any other arrow.
The thick arrow that leads back shows the loop, with a minus because it makes things worse, or a plus if it makes them better.
The arrow finds its own way around the boxes, also when they are moved.

![An arrow is drawn down to the first cause, and leads back thick and black](tutorial/close-loop.gif)

### Read a loop aloud

1. Click `↻` on the arrow that leads back.
   The loop is read at the right, one step after another.
2. To put the last step in other words, type them and press Enter.

The arrow now shows these words.

![The loop is read aloud, and its last step gets words of its own](tutorial/word-loop.gif)

### Remove an entity and bring it back

1. Select the entity and press Delete.
2. Choose what became of it, or leave **As it is**, and click **Archive**.

A dashed box with its number stays where it was a cause.
Ctrl/Cmd+Z undoes this, as it does every other change.

![An entity is archived and brought back with undo](tutorial/remove-undo.gif)

### Delete a mistake for good

The archive is for what was true or wanted once.
An entity that should never have been there can go without a trace, however long ago it was written.

1. Select the entity and press Delete.
2. Click **Delete for good**.

Its notes and arrows go with it.
**Delete for good** also stands beneath each entity in the archive, which opens with `E`.

![An entity is deleted with its arrow](tutorial/delete-for-good.gif)

## 3. Find the way in a large tree

### Move and zoom

- Scroll to move the view, or drag with Space held down.
- Scroll with Ctrl/Cmd held down to zoom.
- Press Shift+1 to see the whole tree, and Shift+2 to see what is selected.

![The view is moved, zoomed and fitted to the whole tree](tutorial/move-view.gif)

### Search

Press Ctrl/Cmd+F and type a word or a number.
Enter goes to the next result.

![A word is searched, and Enter goes from result to result](tutorial/search.gif)

### Tidy a branch

Right-click an entity and choose **Tidy this branch** to arrange everything beneath it.
The entity itself stays where it is.

![A scattered tree is arranged](tutorial/tidy.gif)

### Mark an area

1. Press `L` and click around the entities that belong together.
2. Click the first point again, type a name and press Ctrl/Cmd+Enter.

While the area is selected, choose the color of its outline at the top left, as **Stroke**, and that of its inside, as **Background**; the last color in each row opens all of them.
Beneath the colors you choose how it is filled, how wide and in which style its outline is drawn, and how opaque it is.
To select it again, click its name or its outline.
Drag the name to another place in the area, or drag the outline to move the whole area.
An entity is in the area when its middle is, so drag it in or out as you like, or click the outline and drag its points.
**Tidy this branch** keeps the same entities in the area.

If you press Esc before the line is closed, it stays a line, such as the [boundary](#goal-tree-draw-a-boundary) between two systems.

![An area is drawn around two entities, named, colored, filled and given a bold outline, its name is moved, and another entity is moved into it](tutorial/area.gif)

## 4. Keep track of what is open

### Write a note

Select an entity and press `N`, or right-click it and choose **Add a note…**; then type and press Ctrl/Cmd+Enter.
The pencil on the box shows that there is a note; click it to read the note.

With several entities selected, the note is about all of them; with none, it stands by itself.
For one that stands by itself, you can also right-click the empty canvas and choose **New note**.

![A note is added to an entity and read](tutorial/add-note.gif)

### Say that causes are missing

Right-click an entity and choose **Causes not yet considered (?)**.
The `?` stays in the drawing until the choice is made again or the `?` is deleted.

![A question mark is added beneath an entity](tutorial/unknown-cause.gif)

Causes joined by AND or MAG can be incomplete too.
Suppose that orders for Saturday and baking on the day of pickup are not yet enough to fill the oven, but what else it takes is not known.
Right-click the oval and choose **Causes not yet considered (?)**: the `?` is then needed together with the two.

If only one of the causes is known, select it and press Ctrl/Cmd+G for AND or `M` for MAG, and the `?` is added to it.

![A question mark is added to causes joined by AND](tutorial/unknown-in-and.gif)

### Go through the questions

Press `Q` for a list of what is unfinished or doubtful.

1. Click a line to see the entities that it is about.
2. Click an entity to select it in the drawing.
3. If a doubt about the wording or the logic does not apply, click **Dismiss**.

Unfinished work, such as a `?`, cannot be dismissed, only finished.

![The questions are opened, and one of them is dismissed](tutorial/questions.gif)

### Fill in the details

Select an entity and press `I` for its reservations, owner, due date, links and relations to other trees.
A reservation is a doubt about the entity that is still to be settled.
Enter keeps what is typed.

![A reservation and an owner are added](tutorial/details.gif)

### Link a note

In the details, type a part of a note's name under **Links**.
The notes that match are listed with their folders; Enter takes the one that is marked, and the arrow keys mark another.
A name that no note has yet is the last in the list, so a mistyped one is noticed.
It is linked only if it is chosen there; leaving the field discards it.

![A note is found by a part of its name and linked](tutorial/link-note.gif)

### Bring something back from the archive

Press `E` for the entities that were taken off the drawing, with what became of them.
**Restore** puts one back.
It keeps its state, so an entity that was dropped is still dropped.

![An archived entity is restored](tutorial/archive.gif)

## 5. Build the other trees

Adding, connecting, changing and finding entities works in every tree as chapters 2 to 4 show.
Each kind of tree has its own roles, and AND, MAG and `?` exist only in a CRT and an FRT.
This chapter shows what each of the others adds.

### Goal Tree: what the system needs

A Goal Tree leads from the goal to its critical success factors (CSF), and from those to their necessary conditions (NC).
An arrow means that the upper entity requires the lower one, and everything that it requires is needed.

1. Right-click the empty canvas and choose **New goal**.
2. Add what it requires with Ctrl/Cmd+Down and Ctrl/Cmd+Right.
3. Select the new entities, right-click one of them and choose **Critical success factor**.

![Two critical success factors are added beneath a goal](tutorial/goal-tree.gif)

Right-click an entity and choose **Met** once it is achieved.

![A necessary condition is marked as met](tutorial/goal-met.gif)

Press `S` to write down what is in the span of control, the sphere of influence and the external environment.

![Names are added to the system definition](tutorial/goal-system.gif)

### Goal Tree: draw a boundary

What the goal requires may be up to another system, such as the mill that delivers the flour.
Right-click such an entity and choose **Of another system…** to name that system, and draw a line where one system ends and the other begins:

1. Press `L` and click along the border.
2. Press Esc to end the line.
3. Drag one of its points to bend it, or drag from between two points to add one.

While the line is selected, choose its color, width, style and opacity at the top left.
Click the line to select it again, and press Delete to remove it.

The line only shows the border: what system an entity belongs to is said in the entity itself.
Lines can be drawn in every kind of tree, and one that ends where it starts becomes an [area](#mark-an-area).

![A line is drawn between the bakery and the flour mill, bent, colored and dotted](tutorial/boundary.gif)

### Evaporating Cloud: resolve a conflict

An Evaporating Cloud shows two needs of one objective that seem to exclude each other.
Fresh cakes seem to need baking on the day of pickup, and cakes in time seem to need baking before it.

**New Evaporating Cloud** makes a note with all five boxes.
Double-click each of them and type.

![The boxes of a new cloud are filled in](tutorial/cloud-texts.gif)

Every arrow, and the conflict itself, rests on assumptions.
Click the number on an arrow, type an assumption and press Enter.

![An assumption is written down behind an arrow](tutorial/cloud-assumption.gif)

An injection is a change that makes an assumption untrue.
Click the number again, type the injection beneath the assumption and press Enter.
The number turns blue, because one of the assumptions is broken.

![An injection breaks the assumption](tutorial/cloud-injection.gif)

### Future Reality Tree: test a change

A Future Reality Tree (FRT) leads from an injection up to the desired effects (DE) that it is expected to have.

1. Right-click the empty canvas and choose **New injection**.
2. Type what is changed and press Ctrl/Cmd+Enter.
3. Drag from its edge to the effect that it causes.

![An injection is added and connected](tutorial/injection.gif)

A change lasts if its effects keep it going.
Customers who get their cakes in time order the next one days ahead, and that leaves even more room in the oven.
Draw this arrow back down to close a [loop](#close-a-loop): it has a plus, because it feeds what is wanted.

![An arrow is drawn down to an earlier effect, and the arrow that leads back has a plus](tutorial/positive-loop.gif)

With several changes at hand, say on which one the effort is concentrated: the Schwerpunkt.
Right-click that injection and choose **Schwerpunkt**; it gets a thick border.
A tree should have only one.
If you mark a second, both say so in red and are listed in **Questions**, until you choose the mark again at one of them to take it away.

![A second injection is marked as the Schwerpunkt, and both boxes say so in red](tutorial/schwerpunkt.gif)

Some changes are not yours to make.
Right-click such an injection, choose **Of another system…** and type whose it is.
The injection gets a dashed border and that name.

![An injection is given to the flour mill](tutorial/injection-of-others.gif)

If a change is given up, right-click it and choose **Dropped…**.
The effects that lose their support are listed, and those that stay checked are dropped with it.

![An injection is dropped together with its effects](tutorial/drop.gif)

### Prerequisite Tree: carry out a change

A Prerequisite Tree leads from an objective to what has to be achieved before it, and to the obstacles in between.

1. Right-click the empty canvas and choose **New obstacle**.
2. Type what is in the way and press Ctrl/Cmd+Enter.
3. Drag the stop sign onto the box that it blocks.

It lies in front of the box, because nothing overcomes it yet.

![An obstacle is put in front of the objective](tutorial/obstacle.gif)

Add an intermediate objective (IO) that overcomes the obstacle, and drag the stop sign onto it.
The stop sign now lies behind the box, and an arrow leads from there to the objective.

![The obstacle is moved behind what overcomes it](tutorial/overcome.gif)

## 6. Link the trees

The trees of one vault can refer to each other.
Each link is made from the right-click menu and shown in the box.

### Say what a UDE violates

A UDE matters because it keeps the system from something it needs.
In the CRT, right-click the UDE, choose **Violates…** and click an entity of the Goal Tree.

![A UDE is linked to a necessary condition](tutorial/violates.gif)

### Say which UDE a DE mirrors

A DE in the FRT is often the opposite of a UDE in the CRT.
In the FRT, right-click the DE, choose **Mirrors…** and click the UDE.

Click the link in the box to open the other tree at that entity.

![A DE is linked to a UDE, and the link is followed](tutorial/mirrors.gif)

### Say what a DE satisfies

A DE matters because it gives the system something it needs.
In the FRT, right-click the DE, choose **Satisfies…** and click an entity of the Goal Tree.

The Goal Tree shows the link too: click the one in the box to get there.

![A DE is linked to a necessary condition, which shows the link as well](tutorial/satisfies.gif)

### Say that two entities are the same

An injection from a cloud is examined in the FRT, where it is an entity of its own.
Right-click it, choose **Same as…**, search for its counterpart and click it.

![The injection of the cloud is linked to that of the FRT](tutorial/same-as.gif)

### Copy a part of a CRT into an FRT

An FRT often begins with what is there already, and much of that stands in the CRT.
In the CRT, right-click an entity and choose **Copy with everything beneath**, or select several and press Ctrl/Cmd+C.
In the FRT, point to an empty place and press Ctrl/Cmd+V.

Arrows, AND and MAG come along, and each box names its original with "same as".
What is copied later is connected to what is there already.

![A branch of the CRT is copied and pasted into the FRT](tutorial/copy-branch.gif)

## 7. Import and export

### Import an Excalidraw board

1. Put the `.excalidraw` files into the vault.
2. Open the command palette and run **Import Excalidraw boards**.
3. Choose the board for each kind of tree, and click **Import**.

The boards stay as they are, and each becomes a note.
The report that opens lists under **To settle** what could not be read for certain.
Click the name of a tree in the report to open it.

![A board is imported, and the report opens](tutorial/import.gif)

### Export a tree to Excalidraw

Press Ctrl/Cmd+P, type `export to exc` and press Enter to run **Export to Excalidraw**.
Choose in the dialog that opens where to save the board; the tree stays as it is.
Open the file in Excalidraw to draw on it or to share it.

![A tree is exported from the command palette](tutorial/export.gif)

### Publish a tree as a website

1. Run **Export to website** in the command palette, and choose where to save the page.
2. Open the file in your browser, and click an entity to see what your readers will see.
3. Put the file on any web host, or send it to someone.

Owners, due dates, reservations and the archive are not in the page, but notes are, so read them before you publish.
After a change, export the tree again and replace the file.

![The page of a tree is moved in a browser, and an entity opened](tutorial/website.gif)

## 8. Show others what changed

People who follow a tree want to see what is different, not to search the whole tree for it.

### Take a snapshot

Take a snapshot whenever you have shown the tree to others: press Ctrl/Cmd+P, type `snapshot` and press Enter to run **Snapshot**.
It keeps the tree as it is now, in the folder `Snapshots`.

![A snapshot is taken from the command palette](tutorial/snapshot.gif)

### Make a picture of the changes

1. After the tree has changed, run **Changes since last snapshot** in the command palette.
2. Move boxes where the picture is clearer for it, and right-click the empty canvas and choose **New note** to explain something.
3. Click **Copy picture**, and paste it into your post.
4. Click **Copy text** for a list of the same changes.

The picture is a copy, so the tree itself stays as it is.

![The changes are shown, explained with a note and copied](tutorial/changes.gif)
