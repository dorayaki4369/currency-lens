// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";
import { readSelectionText } from "@/lib/selection-text";

afterEach(() => {
  vi.restoreAllMocks();
  window.getSelection()?.removeAllRanges();
  document.body.replaceChildren();
});

/** Renders markup and selects all of it, or only the element matched by a selector. */
function select(markup: string, selector?: string): Selection {
  document.body.innerHTML = markup;
  const range = document.createRange();
  range.selectNodeContents(
    selector === undefined ? document.body : document.querySelector(selector)!,
  );
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  return selection;
}

describe("readSelectionText", () => {
  it("restores the decimal point before superscript cents", () => {
    expect(readSelectionText(select("<p>$19<sup>99</sup></p>"))).toBe("$19.99");
  });

  it("restores the decimal point before cents raised with vertical-align", () => {
    expect(
      readSelectionText(
        select(
          '<p><span>$</span><span>199</span>\n<span style="vertical-align: super">00</span></p>',
        ),
      ),
    ).toBe("$199.00");
  });

  it("finds the whole-unit digits outside the wrapper of the cents", () => {
    expect(
      readSelectionText(select("<p><span>$<b>24</b></span><span><sup>95</sup></span></p>")),
    ).toBe("$24.95");
  });

  it("restores each price in order", () => {
    expect(readSelectionText(select("<p>$19<sup>99</sup> or $1999<sup>99</sup></p>"))).toBe(
      "$19.99 or $1999.99",
    );
  });

  it("keeps text that already has a decimal point or has no superscript cents", () => {
    expect(readSelectionText(select("<p>$19.<sup>99</sup></p>"))).toBe("$19.99");
    expect(readSelectionText(select("<p>$199<sup>1</sup></p>"))).toBe("$1991");
    expect(readSelectionText(select("<p><sup>99</sup></p>"))).toBe("99");
    expect(readSelectionText(select("<p>$19<sup>99</sup></p>", "sup"))).toBe("99");
  });

  it("leaves an ordinary price with the same digits before a superscript price", () => {
    expect(readSelectionText(select("<p>$1999 or $19<sup>99</sup></p>"))).toBe(
      "$1999 or $19.99",
    );
    expect(readSelectionText(select("<p>$19<sup>99</sup> or $1999</p>"))).toBe(
      "$19.99 or $1999",
    );
  });

  it("keeps the selected text when it lacks the digits found in the range", () => {
    const selection = select("<p>$19<sup>99</sup></p>");
    expect(
      readSelectionText({
        rangeCount: 1,
        getRangeAt: () => selection.getRangeAt(0),
        toString: () => "$19",
      } as unknown as Selection),
    ).toBe("$19");
  });

  it("finds digits wrapped inside a superscript and skips digits that are not raised", () => {
    expect(readSelectionText(select("<p>$19<sup><span>99</span></sup></p>"))).toBe(
      "$19.99",
    );
    expect(readSelectionText(select("<p>$19<span>99</span></p>"))).toBe("$1999");
    expect(readSelectionText(select("<p>$19<sup><b>99</b>*</sup></p>"))).toBe("$1999*");
  });

  it("finds cents raised inside a raised wrapper that holds other text", () => {
    expect(
      readSelectionText(
        select('<p>$19<sup><span style="vertical-align: super">99</span>*</sup></p>'),
      ),
    ).toBe("$19.99*");
    expect(readSelectionText(select("<p>$19<sup><sup>99</sup></sup></p>"))).toBe("$19.99");
  });

  it("reads cents split across several text nodes in one superscript", () => {
    expect(
      readSelectionText(select("<p>$19<sup><span>9</span><span>9</span></sup></p>")),
    ).toBe("$19.99");
    expect(readSelectionText(select("<p>$19<sup>9<!-- split -->9</sup></p>"))).toBe(
      "$19.99",
    );
  });

  it("does not walk the page for a selection longer than the limit, such as a select-all", () => {
    const sections = Array.from(
      { length: 200 },
      (_, index) => `<section><p>Item ${index} costs $19<sup>99</sup></p></section>`,
    ).join("");
    const selection = select(sections);
    const createTreeWalker = vi.spyOn(document, "createTreeWalker");

    const text = readSelectionText(selection, 1_000);

    expect(text).toBe(selection.toString());
    expect(text).toContain("$1999");
    expect(createTreeWalker).not.toHaveBeenCalled();
  });

  it("reads no text outside the selection when the selected price sits in a large page", () => {
    const sections = Array.from(
      { length: 200 },
      () => '<section><p>$19<span style="vertical-align: super">99</span></p></section>',
    ).join("");
    document.body.innerHTML = `${sections}<p id="price">$24<sup>95</sup></p>${sections}`;
    const range = document.createRange();
    range.selectNodeContents(document.querySelector("#price")!);
    // Selecting across the page's top-level children makes the body the common ancestor.
    range.setStartBefore(document.querySelector("#price")!);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    const getComputedStyle = vi.spyOn(window, "getComputedStyle");
    const textContent = vi.spyOn(Element.prototype, "textContent", "get");

    expect(readSelectionText(selection)).toBe("$24.95");
    // Only the selected paragraph is styled; the 400 raised spans around it are not.
    expect(getComputedStyle.mock.calls.map(([element]) => element.id)).toEqual(["price"]);
    // The superscript and the text before it, not the 400 sections around them.
    expect(textContent.mock.calls.length).toBeLessThan(10);
  });

  it("leaves superscript digits whose whole-unit digits lie before the selection", () => {
    document.body.innerHTML = "<p>$19<sup>99</sup> now</p>";
    const range = document.createRange();
    range.setStartBefore(document.querySelector("sup")!);
    range.setEndAfter(document.querySelector("p")!.lastChild!);
    const selection = window.getSelection()!;
    selection.addRange(range);
    expect(readSelectionText(selection)).toBe("99 now");
  });

  it("ignores superscripts outside the selection", () => {
    document.body.innerHTML = "<p><span>$19</span><sup>99</sup></p>";
    const range = document.createRange();
    range.selectNodeContents(document.querySelector("span")!);
    const selection = window.getSelection()!;
    selection.addRange(range);
    expect(readSelectionText(selection)).toBe("$19");
  });

  it("reads a selection without a range or inside detached text", () => {
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    expect(readSelectionText(selection)).toBe("");

    const detached = document.createTextNode("$1999");
    const range = document.createRange();
    range.selectNodeContents(detached);
    expect(
      readSelectionText({
        rangeCount: 1,
        getRangeAt: () => range,
        toString: () => "$1999",
      } as unknown as Selection),
    ).toBe("$1999");
  });
});
