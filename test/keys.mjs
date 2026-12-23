// SPDX-FileCopyrightText: 2026 Solarity AI LLC <https://solarityai.com>
// SPDX-License-Identifier: LicenseRef-Solarity-AI-Use
// Presses real keys on the 2 harness pages in a headless Chrome and checks what the extension does with them.
// No dependencies: Node.js 22 or later and Chrome. Set CHROME to the browser's path when it is not found.
// The browser runs with its own empty profile in a temporary folder, so your own Chrome is not touched.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const browser = [
  process.env.CHROME,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"
].find((path) => path && existsSync(path));
if (!browser) { console.error("Chrome not found: install it, or set CHROME to its path."); process.exit(1); }

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png" };
const server = createServer((req, res) => {
  const file = normalize(join(root, decodeURIComponent(new URL(req.url, "http://localhost").pathname)));
  if (!file.startsWith(root.endsWith(sep) ? root : root + sep) || !types[extname(file)] || !existsSync(file)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { "content-type": types[extname(file)] }).end(readFileSync(file));
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${server.address().port}/test/`;

const profile = mkdtempSync(join(tmpdir(), "enter-keys-"));
const chrome = spawn(browser, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run",
  "--no-default-browser-check", "--disable-gpu", ...(process.env.CI ? ["--no-sandbox"] : []), "about:blank"], { stdio: "ignore" });
const closed = new Promise((done) => chrome.once("exit", done));
const limit = setTimeout(() => { console.error("FAIL: no result within 60 s"); chrome.kill(); process.exit(1); }, 60_000);
let failed = 0, passed = 0;
try {
  const portFile = join(profile, "DevToolsActivePort");
  for (let i = 0; i < 200 && !existsSync(portFile); i++) await wait(100);
  await wait(100);
  const port = readFileSync(portFile, "utf8").split("\n")[0];
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const ws = new WebSocket(pages.find((page) => page.type === "page").webSocketDebuggerUrl);
  await new Promise((done, stop) => { ws.onopen = done; ws.onerror = stop; });
  let id = 0;
  const open = new Map();
  ws.onmessage = ({ data }) => {
    const reply = JSON.parse(data);
    if (!open.has(reply.id)) return;
    const [done, stop] = open.get(reply.id);
    open.delete(reply.id);
    if (reply.error) stop(new Error(reply.error.message)); else done(reply.result);
  };
  const call = (method, params = {}) => new Promise((done, stop) => { open.set(++id, [done, stop]); ws.send(JSON.stringify({ id, method, params })); });
  const run = async (expression) => {
    const reply = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.exception?.description ?? reply.exceptionDetails.text);
    return reply.result.value;
  };
  const load = async (page, ready) => {
    await call("Page.navigate", { url: base + page });
    for (let i = 0; i < 100; i++) { if (await run(ready).catch(() => false)) return; await wait(100); }
    throw new Error(`${page} did not load`);
  };
  const bits = { alt: 1, ctrl: 2, meta: 4, shift: 8 };
  const enter = async (mods = [], code = 13) => {
    const modifiers = mods.reduce((sum, mod) => sum + bits[mod], 0);
    const event = { key: "Enter", code: "Enter", windowsVirtualKeyCode: code, modifiers };
    await call("Input.dispatchKeyEvent", { type: "keyDown", ...event, ...(mods.some((mod) => mod !== "shift") ? {} : { text: "\r" }) });
    await call("Input.dispatchKeyEvent", { type: "keyUp", ...event });
  };
  const check = (name, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) passed++; else failed++;
    console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`}`);
  };
  // Empties a box and the log, types 1 letter, presses the key and returns [the box's text, what the page logged].
  const press = async (box, mods, code) => {
    await run(`(() => { const el = document.getElementById("${box}"); if ("value" in el) el.value = ""; else el.innerHTML = ""; el.focus(); log.length = 0; })()`);
    await call("Input.insertText", { text: "a" });
    await enter(mods, code);
    return run(`(() => { const el = document.getElementById("${box}"); return ["value" in el ? el.value : el.innerText, [...log]]; })()`);
  };

  await call("Page.enable");
  await load("harness.html", `document.readyState === "complete" && Boolean(window.__ekcTeardown)`);
  check("text box: Enter adds a new line and sends nothing", await press("ta", []), ["a\n", []]);
  check("text box: undo takes the new line back", await run(`(() => { document.execCommand("undo"); return document.getElementById("ta").value; })()`), "a");
  await run(`document.getElementById("ta").addEventListener("input", (event) => { window.lastInput = event.inputType; })`);
  await press("ta", []);
  check("text box: the page gets an input event for the new line", await run(`["insertText", "insertLineBreak"].includes(window.lastInput)`), true);
  check("text box: Ctrl+Enter sends", await press("ta", ["ctrl"]), ["", ['ta-sent:"a"']]);
  check("text box: Cmd+Enter sends", await press("ta", ["meta"]), ["", ['ta-sent:"a"']]);
  check("text box: Shift+Enter keeps the page's own new line", await press("ta", ["shift"]), ["a\n", []]);
  check("text box: Alt+Enter adds a new line", await press("ta", ["alt"]), ["a\n", []]);
  check("text box: Ctrl+Shift+Enter adds a new line", await press("ta", ["ctrl", "shift"]), ["a\n", []]);
  check("rich editor: Enter becomes the editor's own line break", (await press("pm", []))[1], ["pm-break"]);
  check("rich editor: Ctrl+Enter sends", (await press("pm", ["ctrl"]))[1], ['pm-sent:"a"']);
  check("editor with only a send button: Enter sends nothing", (await press("plain", []))[1], []);
  check("editor with only a send button: Ctrl+Enter clicks its button", (await press("plain", ["ctrl"]))[1], ['button-sent:"a"']);
  check("fixed send button: Ctrl+Enter clicks the button next to that editor", (await press("fixed", ["ctrl"]))[1], ['fixed-button-sent:"a"']);
  check("search box: Enter is left alone", (await press("search", []))[1], ["search-enter"]);
  check("Enter while a word is being composed (key code 229) is left alone", (await press("ta", [], 229))[1], ['ta-sent:"a"']);
  await run(`setSetting({ sendKey: "alt" })`);
  check("send shortcut set to Alt+Enter: it sends", (await press("ta", ["alt"]))[1], ['ta-sent:"a"']);
  check("send shortcut set to Alt+Enter: Ctrl+Enter adds a new line", await press("ta", ["ctrl"]), ["a\n", []]);
  await run(`setSetting({ sendKey: "mod", enabled: false })`);
  check("paused everywhere: the page gets Enter back", (await press("ta", []))[1], ['ta-sent:"a"']);
  await run(`setSetting({ enabled: true, disabledSites: ["test"] })`);
  check("paused on this site: the page gets Enter back", (await press("ta", []))[1], ['ta-sent:"a"']);
  await run(`setSetting({ disabledSites: [] })`);
  await run(`document.getElementById("reinject").click()`);
  for (let i = 0; i < 50 && !(await run(`document.getElementById("copies").textContent`)); i++) await wait(100);
  check("loaded a 2nd time, as after an update: 1 Enter adds 1 new line", await press("ta", []), ["a\n", []]);

  const status = `(document.getElementById("status")?.textContent ?? "")`;
  await load("popup-harness.html?url=https://claude.ai/", `${status} && !${status}.startsWith("Checking")`);
  check("popup on a supported site: says it is active there", await run(`${status}.startsWith("Active on Claude")`), true);
  await run(`document.getElementById("enabled").click()`);
  await run(`(() => { const list = document.getElementById("sendKey"); list.value = "alt"; list.dispatchEvent(new Event("change", { bubbles: true })); })()`);
  await wait(200);
  check("popup: pause everywhere and the send shortcut are saved", await run(`[store.enabled, store.sendKey]`), [false, "alt"]);
  await load("popup-harness.html?url=https://claude.ai/", `${status} && !${status}.startsWith("Checking")`);
  await run(`document.getElementById("siteEnabled").click()`);
  await wait(200);
  check("popup: pause on this site is saved", await run(`store.disabledSites`), ["claude"]);
  await load("popup-harness.html?url=https://claude.ai/&loaded=0", `${status} && !${status}.startsWith("Checking")`);
  await run(`document.getElementById("reload").click()`);
  check("popup on a tab opened earlier: the reload button reloads it", await run(`[document.getElementById("reload").hidden, window.reloaded === true]`), [false, true]);
  await call("Browser.close").catch(() => {});
} catch (error) {
  failed++;
  console.error(`FAIL: ${error.message ?? error}`);
  chrome.kill();
}
clearTimeout(limit);
await Promise.race([closed, wait(5000)]);
server.close();
server.closeAllConnections();
rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
if (failed) { console.error(`${failed} of ${passed + failed} checks failed`); process.exit(1); }
console.log(`OK: ${passed} checks passed; Enter adds a new line and the send shortcut sends`);
process.exit(0);
