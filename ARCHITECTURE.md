# Where to change TabGrove

Chrome, Edge and Firefox run the same [extension source](extension). For most fixes, start in the feature folder below. [panel.js](extension/panel.js) connects the interface to the features. [worker.js](extension/worker.js) handles browser events, queues tree changes and answers messages.

## Find a feature

| What you want to change | Start here |
| --- | --- |
| The sidebar covers a video player or a fixed header | [sidebar/page-space.mjs](extension/sidebar/page-space.mjs) reserves room on the page and removes temporary styles when the sidebar closes. |
| Width limits, resizing or double-click behavior | [sidebar/rail.mjs](extension/sidebar/rail.mjs) owns the in-page sidebar and resize handle. The browser controls native width. |
| Left, Right or Native does the wrong thing | [sidebar/settings.mjs](extension/sidebar/settings.mjs) handles the buttons. [background.mjs](extension/sidebar/background.mjs) handles browser shortcuts. [dock.mjs](extension/sidebar/dock.mjs) mounts the chosen sidebar as tabs change. |
| Auto-adjust, width lock and right-click defaults | [sidebar/controls.mjs](extension/sidebar/controls.mjs) handles the buttons. [preferences.mjs](extension/sidebar/preferences.mjs) resolves the three levels. [fit.mjs](extension/sidebar/fit.mjs) sizes the active tree. |
| Drag a tree or change a branch's parent | [shared/drag.mjs](extension/shared/drag.mjs) detects drags. [tree/move.mjs](extension/tree/move.mjs) handles map drops. [sidebar/plane.mjs](extension/sidebar/plane.mjs) handles free tree placement and panning in the sidebar. [tree/arrange.mjs](extension/tree/arrange.mjs) validates and stores changes. |
| Indentation, hidden titles or a long chain of tabs | [sidebar/layout.mjs](extension/sidebar/layout.mjs) calculates indentation. [view.mjs](extension/sidebar/view.mjs) chooses the level of detail and draws the outline. |
| Zoom thresholds or branch spacing | [map/layout.mjs](extension/map/layout.mjs) computes positions. [map/view.mjs](extension/map/view.mjs) handles zoom, fit, full screen and drawing. |
| A tab has the wrong parent or becomes an orphan | [tree/openings.mjs](extension/tree/openings.mjs) distinguishes new browser tabs from link targets. [tree/model.mjs](extension/tree/model.mjs) owns the relationships and stable IDs. [worker.js](extension/worker.js) queues updates. |
| Left-click, right-click or action buttons | [tree/row.mjs](extension/tree/row.mjs) handles clicks in every view. [tree/menu.mjs](extension/tree/menu.mjs) builds the context menu. |
| Close or stop tracking a subtree | [tree/confirmation.mjs](extension/tree/confirmation.mjs) asks for confirmation. [tree/actions.mjs](extension/tree/actions.mjs) validates the selection and performs the action. [guard.js](extension/tree/guard.js) handles browser leave warnings. |
| Colors and inheritance | [appearance/colors.mjs](extension/appearance/colors.mjs) contains the rules. [appearance/settings.mjs](extension/appearance/settings.mjs) contains the controls. |
| Keyboard shortcuts and feature switches | [shortcuts/bindings.mjs](extension/shortcuts/bindings.mjs) contains defaults and modifier rules. [settings.mjs](extension/shortcuts/settings.mjs) handles recording and clearing keys. Browser commands live in [manifest.json](extension/manifest.json). |
| Middle-button drag | [shared/pan.mjs](extension/shared/pan.mjs) reports movement. Each view decides how to move. |

For styling, open the CSS file in the matching feature folder. [style.css](extension/style.css) contains the shared frame and controls. [panel.html](extension/panel.html) defines the markup and stylesheet order for every view.

## Follow a change

**Closing a branch** starts in a row, menu or shortcut. The worker checks the selected node and tab IDs and returns the number of tabs and a signature of the branch. After confirmation it checks the signature again. If membership changed, the user must review it again. Folding a branch affects only its display.

**Changing the sidebar** affects one kind of page at a time. Websites use `webSide` and `webRailWidth`. Local files use `sidebarSide` and `railWidth`. These preferences live in local storage. The active sidebar for each window and the tracked tree live in session storage. Reloading the extension clears that session.

## Check a fix

Run these commands from the project root.

| Check | Command |
| --- | --- |
| All fast tests, including simulated Firefox APIs | `node --test tests/*.test.mjs` |
| Subtree safety only | `node --test tests/actions.test.mjs` |
| Chrome sidebar, page layout and clicks | `node tests/reflow.cjs` with Playwright and its Chromium browser installed |
| Tree movement, width lock and inheritance | `node tests/gestures.cjs` with Playwright and Chromium installed |
| Rebuild Firefox after a change | `python tools/build_firefox.py` |

When adding an imported module to the in-page interface, include it in `web_accessible_resources` in the manifest. [The module test](tests/modules.test.mjs) checks the import list. Keep worker-only modules private. Add private files and new stylesheets to [the Firefox packager](tools/build_firefox.py). Its ZIP is generated from source and needs Mozilla signing for permanent installation.

See [the project overview](PROJECT_OVERVIEW.md) for browser event ordering, permissions and the optional companion integration.
