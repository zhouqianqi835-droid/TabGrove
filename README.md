# TabGrove

Track where your tabs came from while exploring a web page or a local HTML app. Start with one tab and follow its descendants across windows. Each tracked root is separate.

## Try it

1. In Edge or Chrome, open `edge://extensions` or `chrome://extensions`. Enable **Developer mode**, click **Load unpacked** and choose the [extension](extension) directory. No build is required.
2. For local HTML, open **Details** and enable **Allow access to file URLs** for TabGrove and Open Anyway. If using the paired Open Anyway folder, reload that extension and refresh the HTML page.
3. Pin TabGrove. Click its green branch icon to open the side panel. On a web page or HTML file choose **Track this tab** or press **Alt+Shift+G**.
4. Middle-click a link. To test a button without a URL, open [the sample file](tests/sample.html) locally with the paired Open Anyway extension and middle-click its button.
5. Choose **Tree map** for a separate window. Drag blank space to pan. Scroll to zoom. **Fit** or double-clicking the background brings all expanded branches into view. **Full screen** enlarges the map.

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
