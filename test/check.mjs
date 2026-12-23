// SPDX-FileCopyrightText: 2026 Solarity AI LLC <https://solarityai.com>
// SPDX-License-Identifier: LicenseRef-Solarity-AI-Use
// Static checks for the extension, no dependencies: `node test/check.mjs` from the repo root.
// - every .js file in extension/ and test/ parses (node --check)
// - every file manifest.json points to exists
// - the hosts in sites.js, host_permissions and content_scripts.matches are the same set
// - the desktop helpers are complete; on Windows the helper compiles with the installer's csc options
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = fileURLToPath(new URL("..", import.meta.url));
const ext = join(root, "extension");
const errors = [];

for (const dir of [ext, join(root, "test")]) {
  for (const file of readdirSync(dir).filter((f) => /\.(m?js)$/.test(f))) {
    try {
      execFileSync(process.execPath, ["--check", join(dir, file)], { stdio: "pipe" });
    } catch (err) {
      errors.push(`${file}: syntax error\n${err.stderr}`);
    }
  }
}

const manifest = JSON.parse(readFileSync(join(ext, "manifest.json"), "utf8"));
const referenced = [
  manifest.background.service_worker,
  manifest.action.default_popup,
  ...Object.values(manifest.action.default_icon),
  ...Object.values(manifest.icons),
  ...manifest.content_scripts.flatMap((cs) => cs.js)
];
for (const file of new Set(referenced)) {
  if (!existsSync(join(ext, file))) errors.push(`manifest.json references missing file ${file}`);
}

const sandbox = { self: {} };
vm.runInNewContext(readFileSync(join(ext, "sites.js"), "utf8"), sandbox);
const toPattern = (host) => `https://${host}/*`;
const fromSites = sandbox.self.EKC.SITES.flatMap((s) => s.hosts).map(toPattern).sort();
const lists = {
  host_permissions: [...manifest.host_permissions].sort(),
  "content_scripts[0].matches": [...manifest.content_scripts[0].matches].sort()
};
for (const [name, list] of Object.entries(lists)) {
  const missing = fromSites.filter((p) => !list.includes(p));
  const extra = list.filter((p) => !fromSites.includes(p));
  if (missing.length) errors.push(`${name} is missing ${missing.join(", ")} (listed in sites.js)`);
  if (extra.length) errors.push(`${name} has ${extra.join(", ")}, which sites.js doesn't list`);
}

// Files popup.html loads (scripts, stylesheet, icon) exist, so a rename can't leave a blank or broken popup.
const popupHtml = readFileSync(join(ext, "popup.html"), "utf8");
for (const [, ref] of popupHtml.matchAll(/(?:src|href)="([^"#?:]+)"/g)) {
  if (!existsSync(join(ext, ref))) errors.push(`popup.html references missing file ${ref}`);
}

// The README's "Supported sites" table lists exactly the sites and hosts in sites.js.
const readme = readFileSync(join(root, "README.md"), "utf8");
const tableStart = readme.indexOf("### Supported sites");
const tableEnd = readme.indexOf("\n###", tableStart + 1);
const tableText = tableStart < 0 ? "" : readme.slice(tableStart, tableEnd < 0 ? undefined : tableEnd);
const readmeRows = tableText.split("\n").filter((l) => l.startsWith("|") && !/^\|\s*(Site|-)/.test(l))
  .map((l) => l.split("|").slice(1, 3).map((c) => c.trim()));
const wantRows = sandbox.self.EKC.SITES.map((s) => `${s.name} = ${s.hosts.join(", ")}`).sort();
const haveRows = readmeRows.map(([name, hosts]) => `${name} = ${hosts}`).sort();
if (JSON.stringify(wantRows) !== JSON.stringify(haveRows)) {
  errors.push(`README.md "Supported sites" table differs from sites.js\n  sites.js: ${wantRows.join("; ")}\n  README:   ${haveRows.join("; ")}`);
}

// The desktop helpers: every file the READMEs and installers rely on is there.
const helperFiles = [
  "windows/ClaudeEnterNewline.cs", "windows/install.ps1", "windows/uninstall.ps1", "windows/README.md",
  "macos/ClaudeEnterNewline.m", "macos/install.sh", "macos/uninstall.sh", "macos/README.md"
];
for (const file of helperFiles) {
  if (!existsSync(join(root, file))) errors.push(`missing desktop helper file ${file}`);
}

// The Windows helper's safeguards against Windows silently removing its keyboard hook (see windows/README.md):
// no process lookup inside the hook callback, and a timer that installs the hook again.
const cs = readFileSync(join(root, "windows", "ClaudeEnterNewline.cs"), "utf8");
const hookBody = cs.slice(cs.indexOf("static IntPtr Hook("), cs.indexOf("static INPUT Key("));
if (/ProcessPath|OpenProcess|IsClaudeDesktop/.test(hookBody)) errors.push("windows: the hook callback looks up processes again; keep it to a flag read");
if (!/InstallHook\("timer"\)/.test(cs)) errors.push("windows: the periodic re-hook timer is gone");

// TC-71: an unknown command-line option makes both helpers exit with an error. Before the fix, any argument other
// than the known ones fell through to starting the helper (and, on Windows, installing the keyboard hook).
// The block that handles arguments must end in a non-zero return, so nothing after it runs when an argument is given.
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"])\/\/.*$/gm, "$1");
const braceBlock = (src, at) => {
  const open = src.indexOf("{", at);
  for (let i = open, depth = 0; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(open + 1, i);
  }
  return "";
};
const endsInError = (block) => /return\s+[1-9]\d*\s*;\s*$/.test(stripComments(block).trim());
const csArgs = cs.indexOf("if (args.Length > 0)");
const csRejectsUnknown = csArgs >= 0 && endsInError(braceBlock(cs, csArgs));
if (!csRejectsUnknown) errors.push("TC-71 windows: an unknown option does not exit with an error (it would start the helper)");
const macSrc = readFileSync(join(root, "macos", "ClaudeEnterNewline.m"), "utf8");
const macArgs = macSrc.indexOf("for (int i = 1; i < argc; i++)");
if (macArgs < 0 || !endsInError(braceBlock(macSrc, macArgs))) errors.push("TC-71 macos: an unknown option does not exit with an error (it would start the helper)");

// Issue #134: launchctl acts on the signed-in user, not on HOME, so a run with a temporary HOME replaced or stopped the
// user's own helper. Both macOS scripts compare HOME with the account's home folder before their first launchctl call.
for (const name of ["install.sh", "uninstall.sh"]) {
  const code = readFileSync(join(root, "macos", name), "utf8").replace(/^\s*#.*$/gm, "");
  const home = code.indexOf('[ "$HOME" -ef "$login_home" ]');
  if (home < 0 || home > code.search(/^\s*launchctl /m)) errors.push(`macos/${name}: calls launchctl before it checks that HOME is the account's own home folder`);
}

// Solarity AI attribution (issue #27): README logo block and footer, AGENTS.md title, CITATION.cff, trademark notes,
// SPDX headers on every owned source file, manifest author and homepage, the popup link, and --help/--version.
const brand = (msg) => errors.push(`brand: ${msg}`);
const readmeLines = readme.trimEnd().split("\n");
if (!readmeLines.slice(0, 10).some((l) => l.includes('src="docs/assets/solarity-ai-logo'))) brand("README.md has no logo block in its first 10 lines");
if (!readmeLines.slice(-10).some((l) => l.includes("Solarity AI LLC"))) brand('README.md has no "Solarity AI LLC" in its last 10 lines');
const agentsFirst = readFileSync(join(root, "AGENTS.md"), "utf8").split("\n")[0];
if (!agentsFirst.includes("by Solarity AI")) brand('AGENTS.md line 1 lacks "by Solarity AI"');
for (const file of ["CITATION.cff", "TRADEMARKS.md", "docs/assets/social-preview.png"]) {
  if (!existsSync(join(root, file))) brand(`missing ${file}`);
}
if (existsSync(join(root, "CITATION.cff")) && !readFileSync(join(root, "CITATION.cff"), "utf8").includes("Solarity AI LLC")) {
  brand("CITATION.cff does not name Solarity AI LLC");
}
const tracked = execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
// GitHub Pages builds the whole repository and stops at the 1st text file that is not valid UTF-8, so the demo page
// goes missing (it answered 404 after #130 because of 8 broken bytes in AGENTS.md).
for (const file of tracked.filter((f) => !/\.(png|jpe?g|gif|ico)$/.test(f) && existsSync(join(root, f)))) {
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(join(root, file)));
  } catch {
    errors.push(`${file} is not valid UTF-8: GitHub Pages cannot build the demo page`);
  }
}
// Owned source files; manifest.json (JSON has no comments), images, markdown and .github config are the exclusions.
const sources = tracked.filter((f) => /\.(m?js|css|html|cs|ps1|m|sh)$/.test(f) && !f.startsWith(".github/"));
for (const file of sources) {
  const head = readFileSync(join(root, file), "utf8").split("\n").slice(0, 4).join("\n");
  if (!head.includes("SPDX-FileCopyrightText: 2026 Solarity AI LLC <https://solarityai.com>")) brand(`${file} lacks the SPDX-FileCopyrightText header`);
  if (!head.includes("SPDX-License-Identifier: LicenseRef-Solarity-AI-Use")) brand(`${file} lacks the SPDX-License-Identifier header`);
}
for (const file of tracked.filter((f) => !/\.(png|jpe?g|gif|ico)$/.test(f))) {
  if (existsSync(join(root, file)) && readFileSync(join(root, file), "utf8").includes("Solarity AI" + String.fromCharCode(0xae))) brand(`${file} uses the registered mark for Solarity AI`);
}
if (!/Solarity AI/.test(manifest.author || "")) brand("manifest.json has no author");
if (manifest.homepage_url !== "https://solarityai.com") brand("manifest.json homepage_url is not https://solarityai.com");
if (!/<a [^>]*href="https:\/\/solarityai\.com"[^>]*target="_blank"[^>]*>[^<]*Solarity AI/.test(popupHtml)) brand("popup.html has no Solarity AI link");
for (const attr of ["AssemblyCompany", "AssemblyProduct", "AssemblyCopyright"]) {
  if (!new RegExp(`\\[assembly: System\\.Reflection\\.${attr}\\("[^"]*Solarity AI`).test(cs)) brand(`windows: ${attr} does not name Solarity AI`);
}
const trayMenu = cs.slice(cs.indexOf("new ToolStripMenuItem("), cs.indexOf("new NotifyIcon"));
if (!/by Solarity AI/.test(trayMenu) || !/SiteUrl|https:\/\/solarityai\.com/.test(trayMenu)) brand("windows: the tray menu has no by Solarity AI link");
const mac = readFileSync(join(root, "macos", "ClaudeEnterNewline.m"), "utf8");
for (const flag of ["--help", "--version"]) {
  if (!mac.includes(`"${flag}"`)) brand(`macos: no ${flag}`);
}
if (!/by Solarity AI/.test(mac)) brand('macos: --help/--version lack "by Solarity AI"');

// On Windows, compile the helper exactly as install.ps1 does.
const csc = join(process.env.WINDIR || "C:\\Windows", "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe");
let compiled = "skipped (not Windows)";
if (process.platform === "win32" && existsSync(csc)) {
  const out = join(mkdtempSync(join(tmpdir(), "cen-")), "ClaudeEnterNewline.exe");
  try {
    execFileSync(csc, ["/nologo", "/optimize+", "/target:winexe", `/out:${out}`, "/r:System.Windows.Forms.dll", "/r:System.Drawing.dll",
      join(root, "windows", "ClaudeEnterNewline.cs")], { stdio: "pipe" });
    compiled = "compiled";
  } catch (err) {
    errors.push(`windows: csc failed\n${err.stdout}${err.stderr}`);
  }
  // --help and --version print and exit before the helper installs any keyboard hook, so running them here is safe.
  if (compiled === "compiled") {
    for (const flag of ["--version", "--help"]) {
      let text = "";
      try {
        text = execFileSync(out, [flag], { encoding: "utf8", stdio: "pipe", timeout: 10000 });
      } catch (err) {
        text = `${err.stdout || ""}${err.message}`;
      }
      if (!/by Solarity AI/.test(text)) brand(`windows: ${flag} does not print "by Solarity AI" (got: ${text.trim().slice(0, 120) || "nothing"})`);
      else compiled += `, ${flag} ok`;
    }
    // TC-71 at run time, only once the static check above shows the option is rejected: run with an unknown
    // option otherwise and the helper would start and install the keyboard hook in this session.
    if (csRejectsUnknown) {
      let status = 0, stderr = "";
      try {
        execFileSync(out, ["--no-such-option"], { encoding: "utf8", stdio: "pipe", timeout: 10000 });
      } catch (err) {
        status = err.status;
        stderr = err.stderr || "";
      }
      if (status !== 2 || !stderr.includes("--help")) errors.push(`TC-71 windows: an unknown option exited ${status} (want 2 with the usage on stderr)`);
      else compiled += ", unknown option rejected";
    }
  }
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(`OK: ${fromSites.length} hosts agree across sites.js and manifest.json; JS syntax and manifest files check out; desktop helpers present, Windows helper ${compiled}.`);
