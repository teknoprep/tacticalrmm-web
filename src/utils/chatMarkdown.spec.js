import { describe, it, expect } from "vitest";
import { renderChatMarkdown, cleanCostText, highlightShell } from "./chatMarkdown";

describe("renderChatMarkdown", () => {
  it("renders Markdown tables and highlighted code", () => {
    const html = renderChatMarkdown(
      "| a | b |\n| - | - |\n| 1 | 2 |\n\n```js\nconst x = 1;\n```",
    );
    expect(html).toContain("<table>");
    expect(html).toContain("<td>1</td>");
    expect(html).toContain("<pre class=\"hljs\">");
    expect(html).toContain("hljs-keyword");
  });

  it("escapes raw HTML instead of rendering it", () => {
    const html = renderChatMarkdown("<script>alert(1)</script> **bold**");
    expect(html).not.toContain("<script");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("<strong>bold</strong>");
  });

  it("drops javascript: links and opens safe links in a new tab", () => {
    const bad = renderChatMarkdown("[x](javascript:alert(1))");
    expect(bad).not.toMatch(/href="javascript:/i);

    const good = renderChatMarkdown("[docs](https://example.com/a)");
    expect(good).toContain('href="https://example.com/a"');
    expect(good).toContain('target="_blank"');
    expect(good).toContain('rel="noopener noreferrer"');
  });

  it("never renders remote images", () => {
    const html = renderChatMarkdown("![diagram](https://example.com/pic.png)");
    expect(html).not.toContain("<img");
    expect(html).toContain("diagram");
  });

  it("highlights shell commands for step details", () => {
    const html = highlightShell("systemctl status nginx && echo ok");
    expect(html).toContain("hljs-");
    expect(html).not.toContain("<script");
  });

  it("strips the money emoji from cost lines", () => {
    expect(cleanCostText("💲 This run: $0.01 · GPT")).toBe("This run: $0.01 · GPT");
    expect(cleanCostText("plain")).toBe("plain");
  });
});
