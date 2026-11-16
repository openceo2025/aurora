// ESLintのCSS processor。CSSを文字列として解析し、デザイン値の直書きを拒否する。
const colorLiteral = /#[\da-f]{3,8}\b|\b(?:rgb|hsl|oklch|lab)a?\(|\b(?:white|black|red|blue|green|gray|grey)\b/i;
const tokenProperties =
  /^(?:font(?:-size|-family|-weight)?|line-height|letter-spacing|border(?:-[\w]+)?-radius|box-shadow|text-shadow|(?:animation|transition)(?:-duration)?|margin(?:-[\w]+)?|padding(?:-[\w]+)?|(?:row-|column-)?gap)$/;
export function auditCss(css) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, (text) => text.replace(/[^\n]/g, " "));
  const errors = [];
  for (const match of clean.matchAll(/([\w-]+)\s*:\s*([^;{}]+)[;}]?/g)) {
    const [, property, value] = match;
    if (property.startsWith("--")) continue;
    const withoutVars = value.replace(/var\([^)]*\)/g, "");
    const badColor = colorLiteral.test(withoutVars);
    const badValue = tokenProperties.test(property) && /(?:\d*\.\d+|[1-9]\d*)(?:px|rem|em|ms|s)\b/.test(withoutVars);
    const badTypography = /^(font-weight|line-height)$/.test(property) && /[1-9]/.test(withoutVars);
    if (badColor || badValue || badTypography)
      errors.push({ property, line: clean.slice(0, match.index).split("\n").length });
  }
  return errors;
}
const message = "{{property}}の色・文字・余白・角・影・時間はui/tokensの変数を使ってください（CSS {{line}}行）。";
export default {
  processors: {
    css: {
      preprocess: (text) => [`export default ${JSON.stringify(text)};`],
      postprocess: (lists) => lists.flat(),
      supportsAutofix: false,
    },
  },
  rules: {
    "css-tokens": {
      meta: { type: "problem", schema: [], messages: { literal: message } },
      create: (context) => ({
        ExportDefaultDeclaration(node) {
          if (typeof node.declaration.value !== "string") return;
          for (const error of auditCss(node.declaration.value))
            context.report({ node, messageId: "literal", data: error });
        },
      }),
    },
    "inline-tokens": {
      meta: { type: "problem", schema: [], messages: { literal: message } },
      create: (context) => ({
        Property(node) {
          const name = node.key.name ?? node.key.value;
          if (
            typeof name !== "string" ||
            !/^(?:color|background(?:Color)?|font(?:Size|Family)?|borderRadius|boxShadow|textShadow|(?:animation|transition)Duration)$/.test(
              name,
            )
          )
            return;
          const value = node.value.value;
          if (
            (typeof value === "string" && !value.includes("var(") && colorLiteral.test(value)) ||
            (typeof value === "number" && value !== 0 && /Size|Radius|Duration/.test(name))
          )
            context.report({ node, messageId: "literal", data: { property: name, line: node.loc.start.line } });
        },
      }),
    },
  },
};
