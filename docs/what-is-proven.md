# What is proven

Each claim of this project, with its proof. `node test/keys.mjs` presses real keys on the [demo page](https://solarity-ai.github.io/ai-chat-enter-for-newline/test/harness.html) and on the popup page in Chrome; `node test/check.mjs` reads the files. [GitHub Actions](https://github.com/Solarity-AI/ai-chat-enter-for-newline/actions/workflows/check.yml) runs both on every pull request that changes code.

| Claim | Proof | State |
| --- | --- | --- |
| Enter adds a new line and sends nothing | `keys.mjs`: "text box: Enter adds a new line and sends nothing", "rich editor: Enter becomes the editor's own line break", "editor with only a send button: Enter sends nothing" | proven on the demo page |
| Ctrl+Enter, or ⌘+Enter on Mac, sends | `keys.mjs`: "text box: Ctrl+Enter sends", "text box: Cmd+Enter sends", "rich editor: Ctrl+Enter sends" | proven on the demo page |
| The send shortcut can be Alt/Option+Enter | `keys.mjs`: "send shortcut set to Alt+Enter: it sends" and "Ctrl+Enter adds a new line" | proven on the demo page |
| Shift+Enter keeps the site's own behavior | `keys.mjs`: "text box: Shift+Enter keeps the page's own new line" | proven on the demo page |
| Any other Enter combination adds a new line | `keys.mjs`: "text box: Alt+Enter adds a new line", "text box: Ctrl+Shift+Enter adds a new line" | proven on the demo page |
| Enter is left alone while a word is being composed | `keys.mjs`: "Enter while a word is being composed (key code 229) is left alone" | proven on the demo page |
| Undo takes the new line back, and the page gets an input event | `keys.mjs`: "text box: undo takes the new line back", "text box: the page gets an input event for the new line" | proven on the demo page |
| The extension clicks the send button nearest to the editor | `keys.mjs`: "editor with only a send button: Ctrl+Enter clicks its button", "fixed send button: Ctrl+Enter clicks the button next to that editor" | proven on the demo page |
| Search boxes are not touched | `keys.mjs`: "search box: Enter is left alone" | proven on the demo page |
| After an update, 1 Enter still adds 1 new line | `keys.mjs`: "loaded a 2nd time, as after an update: 1 Enter adds 1 new line" | proven on the demo page |
| The popup shows whether the extension is active, pauses it, sets the shortcut and reloads an older tab | `keys.mjs`: the 4 checks that start with "popup", and the 2 that start with "paused" | proven with stand-ins for Chrome's own functions |
| The site list and the manifest agree on 10 addresses | `check.mjs`: "10 hosts agree across sites.js and manifest.json" | proven |
| The extension makes no network requests | `grep -rnE "fetch[(]" extension` finds 0 lines, and so does the same search for `XMLHttpRequest`, `sendBeacon`, `WebSocket` and `EventSource` | proven |
| It asks only for `storage`, `scripting` and the listed sites | `permissions` and `host_permissions` in [`extension/manifest.json`](../extension/manifest.json) | proven |

## Not proven yet

| Claim | What is missing | State |
| --- | --- | --- |
| It works on each live chat site in the list | A test on the real sites. They need an account and can change their page at any time; the checks use made-up chat boxes | not proven |
| The Windows helper changes Enter in the Claude desktop app | A test in the app. `check.mjs` compiles the helper only on Windows, and CI runs on Linux | not proven |
| The macOS helper changes Enter in the Claude desktop app | A test in the app. No check compiles the helper | not proven |
| The extension loads itself into chat tabs that are already open | A test with the extension installed. The code is in [`extension/background.js`](../extension/background.js) | not proven |
| With no send button, it submits the surrounding form | A check for this case. The code is in [`extension/content.js`](../extension/content.js) | not proven |
