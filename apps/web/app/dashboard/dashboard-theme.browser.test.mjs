import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const DASHBOARD_DIR = path.dirname(fileURLToPath(import.meta.url));
const THEME_CSS_PATH = path.join(DASHBOARD_DIR, "dashboard-theme.css");

const TAILWIND_STUBS = `
.bg-white { background-color: #fff; }
.bg-slate-50 { background-color: #f8fafc; }
.bg-slate-100 { background-color: #f1f5f9; }
.text-slate-900 { color: #0f172a; }
.border-slate-200 { border-color: #e2e8f0; }
`;

function resolveChromiumExecutable() {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
    return existsSync(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH)
      ? process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      : null;
  }

  const defaultPath = chromium.executablePath();
  if (defaultPath && existsSync(defaultPath)) {
    return defaultPath;
  }

  const cacheDir = path.join(os.homedir(), ".cache", "ms-playwright");
  if (!existsSync(cacheDir)) return null;

  const entries = readdirSync(cacheDir).toSorted().toReversed();
  for (const entry of entries) {
    const candidates = [
      path.join(cacheDir, entry, "chrome-linux64", "chrome"),
      path.join(cacheDir, entry, "chrome-linux", "chrome"),
      path.join(cacheDir, entry, "chrome-headless-shell-linux64", "chrome-headless-shell"),
    ];
    for (const candidate of candidates) {
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

test("dashboard-theme.css aplica estilos computados oscuros solo dentro de @scope en Chromium", async (t) => {
  const executablePath = resolveChromiumExecutable();
  assert.ok(
    executablePath,
    "No se encontró Chromium para ejecutar el test de navegador. Instalalo con `pnpm --filter @boilerplate/web exec playwright-core install chromium` o configurá PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH.",
  );

  const themeCss = readFileSync(THEME_CSS_PATH, "utf8");
  const html = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <style>${TAILWIND_STUBS}\n${themeCss}</style>
  </head>
  <body>
    <div data-dashboard-theme="dark" class="bg-slate-50">
      <div id="dash" class="bg-white text-slate-900">Dashboard</div>
      <div data-dashboard-theme-isolate="true" style="color-scheme: light">
        <div id="preview" class="bg-white text-slate-900">Preview</div>
      </div>
    </div>
    <div id="outside" class="bg-white text-slate-900">Outside</div>
  </body>
</html>`;

  const browser = await chromium.launch({ executablePath });
  try {
    t.diagnostic(`Chromium version: ${browser.version()}`);
    const page = await browser.newPage();
    await page.setContent(html);

    const styles = await page.evaluate(() =>
      Object.fromEntries(
        ["dash", "preview", "outside"].map((id) => {
          const computed = getComputedStyle(document.getElementById(id));
          return [id, { backgroundColor: computed.backgroundColor, color: computed.color }];
        }),
      ),
    );

    assert.equal(styles.dash.backgroundColor, "rgb(17, 28, 46)");
    assert.equal(styles.dash.color, "rgb(239, 245, 255)");

    assert.equal(styles.preview.backgroundColor, "rgb(255, 255, 255)");
    assert.equal(styles.preview.color, "rgb(15, 23, 42)");

    assert.equal(styles.outside.backgroundColor, "rgb(255, 255, 255)");
    assert.equal(styles.outside.color, "rgb(15, 23, 42)");
  } finally {
    await browser.close();
  }
});
