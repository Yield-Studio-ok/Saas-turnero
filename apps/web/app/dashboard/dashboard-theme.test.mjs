import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { transform } from "lightningcss";

const DASHBOARD_DIR = path.dirname(fileURLToPath(import.meta.url));
const THEME_CSS_PATH = path.join(DASHBOARD_DIR, "dashboard-theme.css");
const PERFIL_PAGE_PATH = path.join(DASHBOARD_DIR, "perfil", "page.tsx");

const DARK_SCOPE_HEADER =
  '@scope ([data-dashboard-theme="dark"]) to ([data-dashboard-theme-isolate])';

function normalizeWhitespace(value) {
  return value.replace(/\s+/g, " ").trim();
}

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

function extractStyleRules(css) {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [];

  function walk(input, atRules) {
    let i = 0;
    while (i < input.length) {
      while (i < input.length && /\s/.test(input[i])) i += 1;
      if (i >= input.length) break;

      const braceStart = input.indexOf("{", i);
      if (braceStart === -1) break;

      const header = normalizeWhitespace(input.slice(i, braceStart));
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
        walk(body, [...atRules, header]);
      } else {
        rules.push({
          atRules,
          selectors: splitTopLevelCommas(header).map(normalizeWhitespace),
          body,
        });
      }
      i = j;
    }
  }

  walk(withoutComments, []);
  return rules;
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

test("dashboard-theme.css usa @scope con límite [data-dashboard-theme-isolate] sin exclusiones :not repetidas", () => {
  const css = readFileSync(THEME_CSS_PATH, "utf8");
  const rules = extractStyleRules(css);

  assert.doesNotMatch(
    css,
    /:not\([^)]*data-dashboard-theme-isolate/,
    "dashboard-theme.css no debe repetir exclusiones :not([data-dashboard-theme-isolate]...)",
  );

  const scopedRules = rules.filter(
    (rule) => rule.atRules.includes("@media screen") && rule.atRules.includes(DARK_SCOPE_HEADER),
  );
  assert.ok(
    scopedRules.length > 10,
    `Se esperaban reglas dentro de @media screen y ${DARK_SCOPE_HEADER}`,
  );

  const rootScopeRule = scopedRules.find((rule) => rule.selectors.includes(":scope"));
  assert.ok(rootScopeRule, "Se esperaba una regla :scope dentro del @scope para la raíz oscura");
  assert.match(rootScopeRule.body, /color-scheme:\s*dark\s*;/);
  assert.match(rootScopeRule.body, /--dashboard-canvas:/);
  assert.match(rootScopeRule.body, /background-color:\s*var\(--dashboard-canvas\)\s*;/);
  assert.match(rootScopeRule.body, /color:\s*var\(--dashboard-title\)\s*;/);

  const rulesOutsideScope = rules.filter((rule) => !rule.atRules.includes(DARK_SCOPE_HEADER));
  for (const rule of rulesOutsideScope) {
    for (const selector of rule.selectors) {
      if (selector.includes('[data-dashboard-theme="dark"]')) {
        assert.equal(
          selector,
          '[data-dashboard-theme="dark"]',
          `No deben quedar reglas descendientes de [data-dashboard-theme="dark"] fuera de @scope: ${selector}`,
        );
      }
    }
  }
});

test("dashboard-theme.css compila limpio con lightningcss en modo estricto", () => {
  const css = readFileSync(THEME_CSS_PATH, "utf8");
  const result = transform({
    filename: THEME_CSS_PATH,
    code: Buffer.from(css),
    errorRecovery: false,
    minify: true,
  });

  assert.deepEqual(
    result.warnings,
    [],
    `lightningcss emitió warnings inesperados: ${JSON.stringify(result.warnings)}`,
  );
  const compiled = result.code.toString("utf8");
  assert.ok(compiled.length > 0, "lightningcss debe producir CSS compilado");
  assert.match(
    compiled,
    /@scope\s*\(\[data-dashboard-theme=dark\]\)\s+to\s+\(\[data-dashboard-theme-isolate\]\)/,
    "El CSS minificado debe conservar @scope ([data-dashboard-theme=dark]) to ([data-dashboard-theme-isolate])",
  );
});
