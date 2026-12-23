# TabGrove

Track where your tabs came from while exploring a web page or a local HTML app. Start with one tab and follow its descendants across windows. Each tracked root is separate.

## Try it

1. In Edge or Chrome, open `edge://extensions` or `chrome://extensions`. Enable **Developer mode**, click **Load unpacked** and choose the [extension](extension) directory. No build is required.
2. For local HTML, open **Details** and enable **Allow access to file URLs** for TabGrove and Open Anyway. If using the paired Open Anyway folder, reload that extension and refresh the HTML page.
3. Pin TabGrove. Click the green branch icon or press **Alt+Shift+M** to open or focus the map. Choose **Track this tab** for the active page in the last browsing window, or press **Alt+Shift+G** on the page itself.
4. Middle-click a link. To test a button without a URL, open [the sample file](tests/sample.html) locally with the paired Open Anyway extension and middle-click its button.
5. Choose **Sidebar** on the map or press **Alt+Shift+J** in a browsing window for the compact tree. Return with **Tree map**. Drag blank space to pan. Scroll to zoom. **Fit** or double-clicking the background brings all expanded branches into view. **Full screen** enlarges the map.

After updating, reload the extension once on the Extensions page. Reloading clears the session tree and leaves the browser tabs open. If a shortcut is unassigned, set it under `edge://extensions/shortcuts` or `chrome://extensions/shortcuts`.

## Colors and sidebar position

Open **Appearance** from the map or the palette icon in the sidebar. Pick a preset or choose separate colors for branch lines, nodes, active tabs, orphans and the map background. These preferences are saved locally.

Right-click a node or sidebar row to change **This node** or **Whole branch**. A branch colors its incoming line, its node and its descendants. New children inherit it. A node override takes precedence over its inherited color. In the overview, the active ring remains visible. Reset individual overrides in the node menu. They belong to the session tree.

Choose **Left → Open left sidebar** to put a narrow companion window beside Edge. This uses part of the current browser window, which must be at least 820 pixels wide and outside full screen. Close the companion to restore the original bounds. Manually moved or resized browser windows keep their new bounds. Close the companion before reloading TabGrove. Choose **Edge sidebar → Open browser sidebar** for the native panel. The Sidebar button and Alt+Shift+J reuse the saved choice.

## Map detail

Zoom with the wheel or choose a preset at the top. **Find active** centers each active tracked tab in turn, expanding its ancestors if needed.

| Zoom | What you see |
| --- | --- |
| Below 75% · Nodes | Green marks active tabs. Click a circle to see its name, jump, fold a branch, stop tracking or close the tab. |
| 75% to below 120% · Titles | One line per title with actions beside it. Hover to read a longer name. |
| 120% and up · Full titles | Cards grow to wrap the full name and show page information. |

| Control | Effect |
| --- | --- |
| Tab title | Activate the tab and focus its window |
| Green dot and W number | Active tab in that tracked window. Numbers are relative to the currently tracked windows. |
| Triangle | Hide or reveal the branch |
| − | Stop tracking this node and leave the browser tab open |
| × | Close only this tab |
| Amber diamond | The parent was closed or stopped being tracked |

The navigator asks before removing a parent. Its direct children stay open as independent roots. Their descendants stay attached. Browser close prompts are best effort. The browser can suppress the prompt, especially for a tab you have never interacted with. A reload or navigation can trigger the same generic warning.

TabGrove works on ordinary links independently. Open Anyway handles JavaScript-only buttons. For a new pairing, follow the [project overview](PROJECT_OVERVIEW.md). Tree data lasts for the browser session. Restarting the browser or reloading TabGrove clears it.

## Development

Run `node --test tests/tree.test.mjs`. See [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md) for the architecture, integration, test environment and known limits.
