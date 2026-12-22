import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const DASHBOARD_DIR = path.dirname(fileURLToPath(import.meta.url));
const THEME_CSS_PATH = path.join(DASHBOARD_DIR, "dashboard-theme.css");
const PERFIL_PAGE_PATH = path.join(DASHBOARD_DIR, "perfil", "page.tsx");

const ISOLATE_NOT_RE =
  /:not\(\s*\[data-dashboard-theme-isolate\]\s*,\s*\[data-dashboard-theme-isolate\]\s+\*\s*\)/;

function splitTopLevelCommas(selectorList) {
  const selectors = [];
  let current = "";
  let parenDepth = 0;
  let bracketDepth = 0;

  for (const ch of selectorList) {
    if (ch === "(") parenDepth += 1;
    else if (ch === ")") parenDepth -= 1;
    else if (ch === "[") bracketDepth += 1;
    else if (ch === "]") bracketDepth -= 1;

    if (ch === "," && parenDepth === 0 && bracketDepth === 0) {
      selectors.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }

  if (current.trim()) selectors.push(current.trim());
  assert.equal(parenDepth, 0, `Unbalanced parentheses in selector list: ${selectorList}`);
  assert.equal(bracketDepth, 0, `Unbalanced brackets in selector list: ${selectorList}`);
  return selectors;
}

function extractStyleSelectors(css) {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const selectors = [];

  function walk(input) {
    let i = 0;
    while (i < input.length) {
      while (i < input.length && /\s/.test(input[i])) i += 1;
      if (i >= input.length) break;

      const braceStart = input.indexOf("{", i);
      if (braceStart === -1) break;

      const header = input.slice(i, braceStart).trim();
      let depth = 1;
      let j = braceStart + 1;
      while (j < input.length && depth > 0) {
        if (input[j] === "{") depth += 1;
        else if (input[j] === "}") depth -= 1;
        j += 1;
      }
      assert.equal(depth, 0, `Unbalanced braces starting at: ${header}`);

      const body = input.slice(braceStart + 1, j - 1);
      if (header.startsWith("@")) {
        walk(body);
      } else {
        for (const selector of splitTopLevelCommas(header)) {
          selectors.push(selector.replace(/\s+/g, " ").trim());
        }
      }
      i = j;
    }
  }

  walk(withoutComments);
  return selectors;
}

function hasTopLevelCombinator(tail) {
  let parenDepth = 0;
  let bracketDepth = 0;
  for (const ch of tail.trim()) {
    if (ch === "(") parenDepth += 1;
    else if (ch === ")") parenDepth -= 1;
    else if (ch === "[") bracketDepth += 1;
    else if (ch === "]") bracketDepth -= 1;
    else if (parenDepth === 0 && bracketDepth === 0 && /[\s>+~]/.test(ch)) {
      return true;
    }
  }
  return false;
}

test("perfil/page.tsx aisla la Vista Previa en Vivo del tema oscuro del dashboard", () => {
  const source = readFileSync(PERFIL_PAGE_PATH, "utf8");
  const previewStart = source.indexOf("Vista Previa en Vivo (Live Preview)");
  assert.notEqual(previewStart, -1, "No se encontró el bloque de Vista Previa en Vivo");

  const previewEnd = source.indexOf("INTEGRACIONES INSTAGRAM", previewStart);
  assert.notEqual(previewEnd, -1, "No se encontró el cierre del bloque de Vista Previa en Vivo");

  const previewBlock = source.slice(previewStart, previewEnd);
  assert.match(
    previewBlock,
    /data-dashboard-theme-isolate="true"/,
    'El contenedor de Vista Previa en Vivo debe incluir data-dashboard-theme-isolate="true"',
  );
  assert.match(
    previewBlock,
    /colorScheme:\s*bookingTheme\.themeMode\s*===\s*"dark"\s*\?\s*"dark"\s*:\s*"light"/,
    "El contenedor de Vista Previa en Vivo debe fijar colorScheme según bookingTheme.themeMode",
  );
  assert.match(
    previewBlock,
    /backgroundColor:\s*bookingTheme\.backgroundColor\s*\?\?\s*undefined/,
    "El contenedor de Vista Previa en Vivo debe aplicar bookingTheme.backgroundColor",
  );
});

test('dashboard-theme.css excluye [data-dashboard-theme-isolate] en toda regla descendiente de [data-dashboard-theme="dark"]', () => {
  const css = readFileSync(THEME_CSS_PATH, "utf8");
  const selectors = extractStyleSelectors(css);
  const darkSelectors = selectors.filter((selector) =>
    selector.includes('[data-dashboard-theme="dark"]'),
  );

  assert.ok(darkSelectors.length > 10, 'Se esperaban reglas bajo [data-dashboard-theme="dark"]');

  const descendantSelectors = darkSelectors.filter(
    (selector) => selector !== '[data-dashboard-theme="dark"]',
  );
  assert.ok(descendantSelectors.length > 0, "Se esperaban selectores descendientes");

  for (const selector of descendantSelectors) {
    const match = selector.match(ISOLATE_NOT_RE);
    assert.ok(
      match,
      `El selector descendiente no excluye [data-dashboard-theme-isolate]: ${selector}`,
    );

    const beforeIsolation = selector.slice(0, match.index);
    const afterIsolation = selector.slice(match.index + match[0].length);
    assert.ok(
      !beforeIsolation.includes("::"),
      `El pseudo-elemento debe ir después de :not(...): ${selector}`,
    );
    assert.ok(
      !hasTopLevelCombinator(afterIsolation),
      `La exclusión :not(...) debe aplicarse al sujeto final del selector: ${selector}`,
    );
  }
});
