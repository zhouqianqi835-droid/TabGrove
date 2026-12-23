# TabGrove project overview

**Version 0.3.0** · [Public repository](https://github.com/zhouqianqi835-droid/TabGrove) · Chromium Manifest V3 · JavaScript, HTML and CSS · No build step

## Purpose and decisions

The primary use case is browsing AI-generated standalone HTML files. Many buttons update a view in place. Multiple tabs can have identical URLs and titles while showing different content. Preserve the user's path through open tabs, show which tab is active in each window, and make it easy to jump or close one tab. Keep the first version limited to live tabs.

- Tracking starts explicitly from the side panel or keyboard. Existing tabs are never retroactively attached. Several independent roots can coexist.
- Chrome and Edge expose an opener or navigation source on many new tabs. TabGrove follows those relationships for tracked sources, including ordinary middle-click, Ctrl-click and other openings with a known source. The APIs do not consistently identify the exact mouse button. Tabs with no known source remain untracked.
- A node follows its tab across navigation and window moves. A detached child becomes an orphan root. Never cascade-close descendants or silently attach them to a grandparent.
- The sidebar is compact. The map opens in a separate window to leave the active tab in each browsing window visible. Both UIs use one shared tree. Folding and camera position are local to each UI.
- This is a session tool. There is no cloud sync, saved page content, closed-tab archive, automatic restoration or continuous browsing history.

## Source map

| File | Responsibility |
| --- | --- |
| [extension/manifest.json](extension/manifest.json) | Permissions, stable public extension key, companion ID allowlist, sidebar and shortcuts |
| [extension/tree.mjs](extension/tree.mjs) | Stable IDs, insertion, removal, handoff and map coordinates |
| [extension/worker.js](extension/worker.js) | Serializes mutations, consumes browser events, decorates parents, validates actions and returns snapshots |
| [extension/guard.js](extension/guard.js) | Temporary on-page parent warning and browser leave guard |
| [extension/dock.mjs](extension/dock.mjs) | Left companion window, recorded browser bounds and conditional restoration on close |
| [extension/colors.mjs](extension/colors.mjs) | Palette defaults, foreground contrast, node and branch overrides |
| [extension/panel.html](extension/panel.html), [panel.js](extension/panel.js), [style.css](extension/style.css) | Shared sidebar and map, SVG connections, dialog, zoom, pan and full screen |
| [integrations/](integrations) | Optional Open Anyway integration. The upstream extension is maintained separately. |
| [tests/](tests) | Model tests, browser integration test and an artificial HTML fixture |

## State and event ordering

The service worker stores `{next, nodes}` in `chrome.storage.session`. Each node has a stable numeric `id`, current physical `tab`, nullable parent node ID, `orphan`, creation time `since` and optional clicked control `label`. The tab ID and node ID serve different purposes. The UI requests fresh titles, URLs, active states and window IDs from the browser. Only the tracked subset is sent to the UI. TabGrove has no server or telemetry.

Worker event handlers run through one promise queue. Duplicate source events are harmless because a tab can belong to at most one node. Parent changes update the badge, tooltip and leave guard. Actual tab closure is handled by `tabs.onRemoved`. The navigator verifies the node and physical tab again before closing, and reconfirms if the number of children changes. Removing a parent sets only its immediate children to `parent = null` and `orphan = true`.

The toolbar icon and Alt+Shift+M open or focus a single map window. The Sidebar button and Alt+Shift+J in a browsing window open the compact view. The map uses the last focused normal window for tracking. The sidebar uses its own window. Find active cycles through active tabs, expands hidden ancestors and centers the selected node.

The map uses three display levels. Below 75%, circles open an action dialog. From 75% to below 120%, cards use a single title line with visible actions. At 120% and above, wrapped text determines each card's height. The layout first measures branch heights, then centers parents over their branch spans. SVG curves join the centers of facing edges. Crossing a threshold preserves the screen position of the node nearest the zoom point. Fit tries single-line titles first and switches to circles for larger trees.

Global colors and sidebar position live in local extension storage. Individual node and branch colors live on session nodes. Color inheritance uses the parent-first ordering of the nodes array. The native Edge panel on the tested installation exposes a side getter only. Left placement uses a separate popup next to a resized browser window. Closing the companion restores the browser if its position and size still match the adjusted bounds. Reloading the extension clears the recorded bounds.

## Why Open Anyway needs a handoff

[Open Anyway 0.2.1](https://github.com/jkrich-labs/open-anyway/tree/420836946a230b816db88832fb091278d516890e) keeps a reloaded duplicate for the starting page. It performs the click in the original live tab. Treating the newly created duplicate as the final child would reverse the relationship.

The local companion calls `reportBranch(live, copy, label)` after preparing the duplicate and before dispatching the click. TabGrove removes any provisional duplicate node, transfers the source node to the copy, and creates a new child for the live result. Existing siblings and deeper branches stay attached to their stable node. The label helps distinguish different views of one file. Manual preparation also reports a handoff. If the live source is untracked, the message has no effect.

The companion uses the fixed TabGrove ID `alhifcogkpodmmcdebjbmaeblnjkmgbd`. Keep the public manifest key stable. TabGrove accepts companion messages from the allowlisted ID only, and checks for two file tabs in the same window. The unpacked Open Anyway ID can change when its folder moves. The supplied local folder is already patched. For a fresh pairing, copy the Open Anyway extension folder to a stable location, load it unpacked, back it up and take the ID from the browser's Extensions page. Run the following from the TabGrove project directory with Node.js.

```powershell
node integrations/connect.mjs "PATH_TO_OPEN_ANYWAY_FOLDER" "OPEN_ANYWAY_EXTENSION_ID"
```

This updates the companion's background and content scripts, copies the messaging helper, and sets the allowlist in TabGrove's manifest. Run it with the actual 32-character ID. Reload both extensions and refresh the file. The script targets 0.2.1 only. The upstream version has broader site permissions than the local-files edition. Review permissions before enabling either. Open Anyway's debugger permission is separate from TabGrove.

## Permissions and limitations

- Tabs and webNavigation supply metadata and source relationships. Storage keeps the session tree across worker suspension. SidePanel provides the compact view. Scripting and site permissions let the worker manage leave warnings on HTTP, HTTPS and permitted file tabs. Some browser pages disallow injection. Incognito tracking is out of scope.
- The sidebar and map can show a precise confirmation. A browser toolbar close cannot be intercepted reliably. [beforeunload](https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeunload_event) needs prior interaction and uses browser-controlled wording. It can also appear on navigation or reload. The badge counts children. A brief in-page note explains orphaning when the guard is installed on a visible parent or the pointer exits toward the tab bar. Closing from a background tab or terminating a process can skip all prompts.
- Open Anyway reloads a copy. Unsaved JavaScript state may reset there. If a click fails after the handoff, the tabs may show the same view. Duplicate tabs and repeated control labels can still look identical. Full tab information is available on hover.
- Browser restart and extension reload clear session state. A map with many cards can be expensive because it redraws the visible tree. The layout test covers 500 children. Very deep recursion and sustained large-tree interactions have not been stress-tested.

## Verification and future work

Run `node --test tests/tree.test.mjs` for model and layout coverage. To run [tests/browser.cjs](tests/browser.cjs), make Playwright available to Node, set `EDGE` to the Edge executable, `COMPANION` to the paired folder and `SAMPLE` to the absolute path of [tests/sample.html](tests/sample.html). Run `node /path/to/TabGrove/tests/browser.cjs` from a scratch directory. The test creates a disposable Edge profile and screenshots. It loads the sidebar document in a test tab, so native sidebar placement and pinning still require a manual browser check.

The browser test covers two repeated button clicks, a native link, sibling preservation, jump, folding, full screen, zoom, drag, two active windows, cancel and confirm, orphan handling, a browser leave prompt after interaction, and leaf close. In the real sidebar, verify the toolbar icon, file access, and shortcuts on the target browser. Before changing the model, preserve the handoff and orphan tests. Possible later improvements include manual names for similar views and faster rendering for very large trees.
