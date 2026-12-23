# TabGrove

Track where your tabs came from while exploring a web page or a local HTML app. Start with one tab and follow its descendants across windows. Each tracked root is separate.

## Firefox desktop

Run `python tools/build_firefox.py` with Python 3. The resulting ZIP in `dist/` contains the Firefox manifest and readable source. It targets Firefox 142 or later. The release for Chrome and Edge still uses the original [extension](extension) folder.

1. Open `about:debugging#/runtime/this-firefox` in Firefox. Select **Load Temporary Add-on** and choose the generated ZIP. This installation lasts until Firefox restarts.
2. Open [the local Firefox test](tests/firefox.html) in Firefox. Track the tab with **Alt+Shift+G**, middle-click a link, then open the map with **Alt+Shift+M**. Enable file access in the add-on permissions if Firefox prompts for it.
3. In your browsing window select **TabGrove** in Firefox's sidebar menu or press **Alt+Shift+J**. Firefox controls its position, just like its History sidebar.
4. For a permanent install, sign in to the [Mozilla Developer Hub](https://addons.mozilla.org/developers/), choose **Submit a New Add-on** and select **On your own** for unlisted distribution. Submit the ZIP, then download the signed XPI after approval. Install that XPI from the gear menu in `about:addons`.

TabGrove keeps the live tree and settings locally. The Firefox package uses browser-provided opener relationships. It does not include BranchClick or the optional Chromium Open Anyway handoff.

## Edge and Chrome

1. In Edge or Chrome, open `edge://extensions` or `chrome://extensions`. Enable **Developer mode**, click **Load unpacked** and choose the [extension](extension) directory. No build is required.
2. For local HTML, open **Details** and enable **Allow access to file URLs** for TabGrove and your optional middle-click extension. Refresh the HTML page.
3. Pin TabGrove. Click the green branch icon or press **Alt+Shift+M** to open or focus the map. Choose **Track this tab** for the active page in the last browsing window, or press **Alt+Shift+G** on the page itself.
4. Middle-click a link. To test a button without a URL, open [the sample file](tests/sample.html) locally with BranchClick or the paired Open Anyway extension and middle-click its button.
5. Choose **Sidebar** on the map or press **Alt+Shift+J** in a browsing window for the compact tree. Return with **Tree map**. Drag blank space to pan. Scroll to zoom. **Fit** or double-clicking the background brings all expanded branches into view. **Full screen** enlarges the map.

When upgrading, reload TabGrove on the Extensions page and refresh tabs that used the old in-page sidebar. Reloading clears the session tree and leaves the browser tabs open. Your preferences stay saved. Verify the running version in Appearance. Chrome can retain old entries under Errors. After saving any useful details, clear those entries and check whether a new one appears.

## Colors and sidebar position

Open **Appearance** from the map or the palette icon in the sidebar. Pick a preset or choose separate colors for branch lines, nodes, active tabs, orphans and the map background. These preferences are saved locally.

Right-click a node or sidebar row to change **This node** or **Whole branch**. A branch colors its incoming line, its node and its descendants. New children inherit it. A node override takes precedence over its inherited color. In the overview, the active ring remains visible. Reset individual overrides in the node menu. They belong to the session tree.

Select a website or a local HTML file, then open **Appearance** in the map or sidebar. Click **Left** or **Right** to open the sidebar immediately. TabGrove remembers separate choices for websites and local files. On browser settings pages and other restricted pages, use **Native**.

| Mode | Width and placement |
| --- | --- |
| Native (default) | The browser resizes the viewport and controls the side and minimum width. In Chrome, choose the side in Settings → Appearance. |
| Left or Right | TabGrove makes room inside the page. Drag the inner edge to resize between 48 and 520 px, or double-click to switch between 48 and 282 px. The first width is 56 px on websites and 282 px on files. |

- Hold the **middle mouse button** and drag up or down to scroll the tree. You can also middle-drag the map in any direction.
- Use **− / +** at the top or **Alt + wheel** to switch between nodes, titles and full titles. Narrow views automatically show nodes. Left-click a node to jump to its tab. Right-click for its name and actions.
- **◎** finds the active tab, expanding its ancestors. Press again to cycle through other windows. Single-child chains run straight down so long branches stay visible.

Closing the in-page sidebar removes the temporary layout rules. Choose **Native** if a site calculates its layout from the browser viewport and content overlaps. In Firefox, use the browser sidebar menu or **Alt+Shift+J** from a browsing window to open Native. Press the shortcut again when switching between websites and local files if needed.

## Subtrees and shortcuts

Right-click a row or a compact node to open its menu. Both subtree actions include the selected tab and all descendants, including folded ones. Check the tab count before confirming.

| Action | Default modified click | Default tree shortcut |
| --- | --- | --- |
| Close subtree | Ctrl+Shift and click × | Alt+Shift+X |
| Stop tracking subtree and keep the tabs open | Ctrl+Shift and click − | Alt+Shift+U |

Use tree shortcuts with focus in TabGrove and a node focused or hovered. Open **Appearance → Controls & shortcuts** to customize them.

- **Clear** leaves the action available from the menu. Set **Subtree modifier** to **Off** to turn off modified clicks too.
- Uncheck a feature to disable the action and its shortcuts. Re-enabling it restores any saved binding.
- Select a shortcut to record a new combination. **Reset tree shortcuts** restores the default keys and click modifier while preserving feature choices.
- **Change or clear in browser** opens the browser shortcut editor for the map, sidebar and tracking commands.

## Map detail

Zoom with the wheel or choose a preset at the top. **Find active** centers each active tracked tab in turn, expanding its ancestors if needed.

| Zoom | What you see |
| --- | --- |
| Below 75% · Nodes | Green marks active tabs. Left-click a circle to jump there. Right-click it for actions. |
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

TabGrove works on ordinary links independently. BranchClick opens new tabs with an opener that TabGrove can follow. For the optional Open Anyway integration, follow the [project overview](PROJECT_OVERVIEW.md). Tree data lasts for the browser session. Restarting the browser or reloading TabGrove clears it.

## Development

Start with the [feature guide](ARCHITECTURE.md) to find the file for a bug or change. Run `node --test tests/*.test.mjs` for the fast checks. The [project overview](PROJECT_OVERVIEW.md) covers browser behavior, integration and known limits.
