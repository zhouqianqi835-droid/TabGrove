# TabGrove project overview

**Version 0.5.2** · [Public repository](https://github.com/zhouqianqi835-droid/TabGrove) · Chromium and Firefox desktop Manifest V3 · JavaScript, HTML and CSS

## Firefox packaging

[tools/build_firefox.py](tools/build_firefox.py) generates a ZIP with an event page using module scripts, a Firefox sidebar action, a stable Gecko ID and a declaration of no data collection. Keep that ID for updates. The archive omits Chromium's key, sidePanel permission and external companion messaging. No bundler or remote code is used. Mozilla signing is separate from building.

The Firefox background remembers the last focused normal browser window while the map popup has focus. The native sidebar command needs a user gesture in the browsing window. Run `node --test tests/tree.test.mjs tests/firefox.test.mjs` for model and simulated Firefox API checks. Validate the ZIP with Mozilla's `addons-linter`. Use [tests/firefox.html](tests/firefox.html) in a temporary Firefox installation for a live check before signing.

## Purpose and decisions

The primary use case is browsing AI-generated standalone HTML files. Many buttons update a view in place. Multiple tabs can have identical URLs and titles while showing different content. Preserve the user's path through open tabs, show which tab is active in each window, and make it easy to jump or close one tab. Keep the first version limited to live tabs.

- Tracking starts explicitly from the side panel or keyboard. Existing tabs are never retroactively attached. Several independent roots can coexist.
- A new browser tab can report an opener even when the user intends to start a separate search. Only follow an opener for an initial web or file destination. Firefox may supply it after an initial blank page. Stop considering that opener on reaching a browser page or completing the first load. A navigation target event can identify a genuine new link even without an opener.
- A node follows its tab across navigation and window moves. A detached child becomes an orphan root. Only an explicit, confirmed subtree action may remove descendants.
- The sidebar is compact. The map opens in a separate window to leave the active tab in each browsing window visible. Both UIs use one shared tree. Folding and camera position are local to each UI.
- This is a session tool. There is no cloud sync, saved page content, closed-tab archive, automatic restoration or continuous browsing history.

## Source map

Use the [feature guide](ARCHITECTURE.md) to find the right module and test for a change. Both builds share the same source in [extension](extension). The browser starts [worker.js](extension/worker.js) for tab events. The map and both sidebar types start [panel.js](extension/panel.js) for the interface.

## Focus and arrangement

Each root stores its map offset and absolute sidebar coordinates separately for the session. Sidebar trees start in a vertical stack. A moved tree retains its place in the document flow so its neighbors stay put. Panning and Auto move the local view without writing positions. Map-only reparenting validates the source, old parent and destination, rejects cycles and moves the full branch after its new parent in storage. This preserves the parent-first invariant. Fit includes negative positions. Map layout measures iteratively so a deep path does not exhaust the call stack.

Auto uses the current tab for the sidebar's own window. It reveals folded ancestors and adjusts temporary density to the measured available height. Only in-page sidebars can change or lock width. The lock overrides width fitting. Automatic sizing never replaces the saved manual width. The worker stores global defaults in local storage and page, inherited and child rules in session storage keyed by tab ID.

## State and event ordering

The service worker stores `{next, nodes}` in `chrome.storage.session`. Each node has a stable numeric `id`, current physical `tab`, nullable parent node ID, `orphan`, creation time `since` and optional clicked control `label`. The tab ID and node ID serve different purposes. The UI requests fresh titles, URLs, active states and window IDs from the browser. Only the tracked subset is sent to the UI. TabGrove has no server or telemetry.

Worker event handlers run through one promise queue. Duplicate source events are harmless because a tab can belong to at most one node. Parent changes update the badge, tooltip and leave guard. Actual tab closure is handled by `tabs.onRemoved`. The navigator verifies the node and physical tab again before closing, and reconfirms if the number of children changes. Removing a parent sets only its immediate children to `parent = null` and `orphan = true`.

The toolbar icon and Alt+Shift+M open or focus a single map window. The Sidebar button and Alt+Shift+J in a browsing window open the compact view. The map uses the last focused normal window for tracking. The sidebar uses its own window. Find active cycles through active tabs, expands hidden ancestors and centers the selected node.

The map uses three display levels. Below 75%, left-clicking a circle jumps to its tab and right-clicking opens the action menu. Compact sidebar nodes work the same way. From 75% to below 120%, cards use a single title line with visible actions. At 120% and above, wrapped text determines each card's height. The layout first measures branch heights, then centers parents over their branch spans. SVG curves join the centers of facing edges. Crossing a threshold preserves the screen position of the node nearest the zoom point. Fit tries single-line titles first and switches to circles for larger trees.

Global colors, sidebar position, width, detail level and controls live in local extension storage. Individual node and branch colors live on session nodes. Color inheritance and subtree selection use the parent-first ordering of the nodes array.

Native is the default and changes the actual viewport. Users opt into Left or Right separately on websites and files. Each window's session records the side and whether the source is a file. Check that scope before mounting, including after navigation. Web preferences use `webSide` and `webRailWidth`. Local files retain `sidebarSide` and `railWidth`. The temporary page styles adjust fixed controls only when they overlap the requested edge. Recheck nested fixed headers on YouTube and Bilibili after changing these rules.

A request with a missing node or a mismatched tab ID returns a stale result and refreshes the UI. The worker never retries the action on a different tab. The regression test `node tests/reflow.cjs` uses Playwright's Chrome for Testing with a disposable profile and only TabGrove loaded. Set `SHOTS` to an output directory for screenshots.

The sidebar uses an iterative depth-first outline. Only forks increase indentation and a width budget caps the offset. Compact mode hides titles automatically below 186 CSS pixels. Middle-drag pans either view on both axes. The target button cycles through active tabs and expands folded ancestors.

The node menu offers Close subtree and Stop tracking subtree. The worker checks the action's enabled flag and compares the confirmed list of node IDs, tab IDs and parents with the current branch before acting. A changed branch needs a new confirmation. Stop tracking only changes tree membership. Close removes tabs, checks which survived and restores relevant guards. Single-node actions still orphan children.

The Controls & shortcuts dialog stores enabled flags separately from tree key bindings. An empty binding means no key. Missing values use defaults. Ctrl+Shift with a click on × or − applies to the whole branch by default. The shared modifier can also be cleared. Browser-level shortcuts are read through the commands API and managed in the browser editor.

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

The browser test covers two repeated button clicks, a native link, sibling preservation, jump, folding, full screen, zoom, drag, two active windows, cancel and confirm, orphan handling, a browser leave prompt after interaction and leaf close. It also exercises left and right in-page views, resizing, a 120-level chain, middle-drag, folded subtree actions, disabled actions, remapping and clearing a shortcut. The outline unit test covers a 2,000-level chain. In the real sidebar, verify the toolbar icon, file access and shortcuts on the target browser.
