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

function isScreenMediaRule(rule) {
  if (rule.type !== "media") return false;
  const queries = rule.value.query?.mediaQueries ?? [];
  return (
    queries.length === 1 &&
    queries[0].qualifier === null &&
    queries[0].mediaType === "screen" &&
    queries[0].condition === null
  );
}

function isSingleAttributeSelector(selectorList, name, expectedValue = null) {
  if (!Array.isArray(selectorList) || selectorList.length !== 1) return false;
  const components = selectorList[0];
  if (!Array.isArray(components) || components.length !== 1) return false;
  const [component] = components;
  if (component?.type !== "attribute" || component.name !== name) return false;
  if (expectedValue === null) return component.operation === null;
  return (
    component.operation?.operator === "equal" &&
    component.operation?.value === expectedValue
  );
}

function isDarkIsolatedScopeRule(rule) {
  if (rule.type !== "scope") return false;
  return (
    isSingleAttributeSelector(rule.value.scopeStart, "data-dashboard-theme", "dark") &&
    isSingleAttributeSelector(rule.value.scopeEnd, "data-dashboard-theme-isolate")
  );
}

function isRootScopeSelector(selectors) {
  return (
    Array.isArray(selectors) &&
    selectors.some(
      (selector) =>
        selector.length === 1 &&
        selector[0]?.type === "pseudo-class" &&
        selector[0]?.kind === "scope",
    )
  );
}

function analyzeThemeCss(css, filename = THEME_CSS_PATH) {
  const scopedStyleRules = [];
  const unscopedStyleRules = [];

  function walk(rules, inScreenMedia, inDarkScope) {
    for (const rule of rules) {
      if (rule.type === "style") {
        if (inScreenMedia && inDarkScope) {
          scopedStyleRules.push(rule.value);
        } else {
          unscopedStyleRules.push({
            line: rule.value.loc?.line ?? null,
            selectors: rule.value.selectors,
          });
        }
        if (Array.isArray(rule.value.rules) && rule.value.rules.length > 0) {
          walk(rule.value.rules, inScreenMedia, inDarkScope);
        }
      } else if (rule.type === "media") {
        walk(rule.value.rules ?? [], inScreenMedia || isScreenMediaRule(rule), inDarkScope);
      } else if (rule.type === "scope") {
        walk(rule.value.rules ?? [], inScreenMedia, inDarkScope || isDarkIsolatedScopeRule(rule));
      } else if (Array.isArray(rule.value?.rules)) {
        walk(rule.value.rules, inScreenMedia, inDarkScope);
      }
    }
  }

  transform({
    filename,
    code: Buffer.from(css),
    errorRecovery: false,
    visitor: {
      StyleSheet(sheet) {
        walk(sheet.rules, false, false);
      },
    },
  });

  return { scopedStyleRules, unscopedStyleRules };
}

function getAllDeclarations(styleRule) {
  const { declarations = [], importantDeclarations = [] } = styleRule.declarations ?? {};
  return [...declarations, ...importantDeclarations];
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

test("dashboard-theme.css encierra toda regla de estilo en @media screen + @scope y detecta fugas", () => {
  const css = readFileSync(THEME_CSS_PATH, "utf8");

  assert.doesNotMatch(
    css,
    /:not\([^)]*data-dashboard-theme-isolate/,
    "dashboard-theme.css no debe repetir exclusiones :not([data-dashboard-theme-isolate]...)",
  );

  const { scopedStyleRules, unscopedStyleRules } = analyzeThemeCss(css);
  assert.deepEqual(
    unscopedStyleRules,
    [],
    `No debe haber reglas de estilo fuera de @media screen + @scope: ${JSON.stringify(unscopedStyleRules)}`,
  );
  assert.ok(
    scopedStyleRules.length > 10,
    "Se esperaban reglas dentro de @media screen y @scope ([data-dashboard-theme=\"dark\"]) to ([data-dashboard-theme-isolate])",
  );

  const rootScopeRule = scopedStyleRules.find((rule) => isRootScopeSelector(rule.selectors));
  assert.ok(rootScopeRule, "Se esperaba una regla :scope dentro del @scope para la raíz oscura");

  const rootDecls = getAllDeclarations(rootScopeRule);
  assert.ok(
    rootDecls.some((d) => d.property === "color-scheme" && d.value?.dark === true),
    ":scope debe declarar color-scheme: dark",
  );
  assert.ok(
    rootDecls.some((d) => d.property === "custom" && d.value?.name === "--dashboard-canvas"),
    ":scope debe definir --dashboard-canvas",
  );
  assert.ok(
    rootDecls.some(
      (d) =>
        d.property === "unparsed" &&
        d.value?.propertyId?.property === "background-color" &&
        d.value?.value?.some((token) => token.type === "var" && token.value?.name?.ident === "--dashboard-canvas"),
    ),
    ":scope debe declarar background-color: var(--dashboard-canvas)",
  );
  assert.ok(
    rootDecls.some(
      (d) =>
        d.property === "unparsed" &&
        d.value?.propertyId?.property === "color" &&
        d.value?.value?.some((token) => token.type === "var" && token.value?.name?.ident === "--dashboard-title"),
    ),
    ":scope debe declarar color: var(--dashboard-title)",
  );

  // Casos negativos: el detector debe reportar fugas fuera de @scope (top-level o solo dentro de @media).
  const topLevelLeak = analyzeThemeCss(`${css}\n.bg-white{background:#fff}`);
  assert.equal(
    topLevelLeak.unscopedStyleRules.length,
    1,
    "El detector debe reportar una regla top-level agregada fuera de @scope",
  );

  const mediaOnlyLeak = analyzeThemeCss(
    `${css}\n@media screen { [data-dashboard-theme="dark"] .bg-white { background: #fff; } }`,
  );
  assert.equal(
    mediaOnlyLeak.unscopedStyleRules.length,
    1,
    "El detector debe reportar una regla dentro de @media screen pero fuera de @scope",
  );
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
