import { parse, type DefaultTreeAdapterTypes } from "parse5";

const safeTags = new Set([
  "html",
  "head",
  "body",
  "title",
  "meta",
  "style",
  "main",
  "header",
  "footer",
  "section",
  "article",
  "nav",
  "div",
  "span",
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "strong",
  "em",
  "small",
  "ul",
  "ol",
  "li",
  "hr",
  "br",
  "dl",
  "dt",
  "dd",
  "details",
  "summary",
  "fieldset",
  "legend",
  "label",
  "input",
  "a",
  "img",
]);
const common = new Set(["id", "class", "lang", "dir", "title", "role", "tabindex", "hidden"]);

function attributeAllowed(tag: string, name: string, value: string): boolean {
  if (common.has(name) || /^aria-[a-z-]+$/.test(name)) return true;
  if (tag === "meta")
    return (
      (name === "charset" && value.toLowerCase() === "utf-8") ||
      (name === "name" && value.toLowerCase() === "viewport") ||
      (name === "content" && /^[\w=.,\s-]+$/.test(value))
    );
  if (tag === "a" && name === "href") return /^#[\w-]+$/.test(value);
  if (tag === "label" && name === "for") return true;
  if (tag === "details" && name === "open") return true;
  if (tag === "input") {
    if (name === "type") return /^(radio|checkbox)$/i.test(value);
    return ["name", "value", "checked", "disabled"].includes(name);
  }
  if (tag === "img") {
    if (name === "src") return /^data:image\/(?:png|jpeg|webp);base64,[a-z\d+/]+={0,2}$/i.test(value);
    return ["alt", "width", "height"].includes(name);
  }
  return false;
}

function styleAllowed(nodes: readonly DefaultTreeAdapterTypes.ChildNode[]): boolean {
  for (const node of nodes) {
    if (!("value" in node)) return false;
    // リテラルのスタイルのみ。エスケープ・アット規則・リソース関数を許可しない。
    const text = node.value.replace(/\/\*[\s\S]*?\*\//g, "").toLowerCase();
    if (/[@\\]|url\s*\(|(?:image|image-set|src|paint)\s*\(/i.test(text)) return false;
  }
  return true;
}

export function isSelfContainedPage(html: string): boolean {
  if (!html || Buffer.byteLength(html, "utf8") > 100_000) return false;
  const document = parse(html);
  if (!document.childNodes.some((node) => node.nodeName === "#documentType")) return false;
  const visit = (node: DefaultTreeAdapterTypes.ChildNode): boolean => {
    if (!("tagName" in node)) return true;
    if (node.namespaceURI !== "http://www.w3.org/1999/xhtml" || !safeTags.has(node.tagName)) return false;
    if (!node.attrs.every(({ name, value, namespace }) => !namespace && attributeAllowed(node.tagName, name, value)))
      return false;
    if (node.tagName === "style") return styleAllowed(node.childNodes);
    return node.childNodes.every(visit);
  };
  return document.childNodes.every(visit);
}

export function pageTitle(html: string): string | undefined {
  const elementNamed = (nodes: readonly DefaultTreeAdapterTypes.ChildNode[], name: string) =>
    nodes.find((node): node is DefaultTreeAdapterTypes.Element => "tagName" in node && node.tagName === name);
  const root = elementNamed(parse(html).childNodes, "html");
  const head = root && elementNamed(root.childNodes, "head");
  const title = head && elementNamed(head.childNodes, "title");
  return (
    title?.childNodes
      .flatMap((node) => ("value" in node ? [node.value] : []))
      .join("")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 70) || undefined
  );
}
