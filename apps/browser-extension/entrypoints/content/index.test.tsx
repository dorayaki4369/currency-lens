// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";

interface RootLike {
  readonly render: (node: unknown) => void;
  readonly unmount: () => void;
}

interface ShadowOptions {
  readonly isolateEvents: readonly string[];
  readonly name: string;
  readonly onMount: (container: HTMLElement) => RootLike;
  readonly onRemove: (mountedRoot?: RootLike) => void;
  readonly position: string;
}

interface ContentDefinition {
  readonly cssInjectionMode: string;
  readonly main: (context: unknown) => Promise<void>;
  readonly matches: readonly string[];
}

const mocks = vi.hoisted(() => ({
  createRoot: vi.fn<(container: HTMLElement) => RootLike>(),
  createShadowRootUi:
    vi.fn<
      (context: unknown, options: ShadowOptions) => Promise<{ readonly mount: () => void }>
    >(),
  mount: vi.fn<() => void>(),
  render: vi.fn<(node: unknown) => void>(),
  unmount: vi.fn<() => void>(),
}));

vi.mock("react-dom/client", () => ({
  createRoot: mocks.createRoot,
}));

vi.mock("wxt/utils/content-script-ui/shadow-root", () => ({
  createShadowRootUi: mocks.createShadowRootUi,
}));

afterEach(() => {
  document.getSelection()?.removeAllRanges();
  document.body.replaceChildren();
  vi.resetModules();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("content script entrypoint", () => {
  it("mounts and removes the React app inside an isolated overlay", async () => {
    const definitions: ContentDefinition[] = [];
    vi.stubGlobal("defineContentScript", (value: ContentDefinition) => {
      definitions.push(value);
      return value;
    });
    const root = { render: mocks.render, unmount: mocks.unmount };
    mocks.createRoot.mockReturnValue(root);
    const shadowOptions: ShadowOptions[] = [];
    mocks.createShadowRootUi.mockImplementation(
      (_context: unknown, value: ShadowOptions) => {
        shadowOptions.push(value);
        return Promise.resolve({ mount: mocks.mount });
      },
    );

    await import("@/entrypoints/content/index");
    const definition = definitions[0];
    if (definition === undefined) {
      throw new Error("Content script definition was not registered");
    }
    const context = { id: "content-context", isInvalid: false };
    selectText("$10");
    await definition.main(context);

    expect(definition.cssInjectionMode).toBe("ui");
    expect(definition.matches).toEqual(["<all_urls>"]);
    expect(mocks.createShadowRootUi).toHaveBeenCalledWith(
      context,
      expect.objectContaining({
        isolateEvents: ["keydown", "keyup", "keypress", "pointerdown", "click"],
        name: "currency-lens-overlay",
        position: "overlay",
      }),
    );
    expect(mocks.mount).toHaveBeenCalledOnce();

    const options = shadowOptions[0];
    if (options === undefined) {
      throw new Error("Shadow-root UI options were not provided");
    }
    const container = document.createElement("div");
    expect(options.onMount(container)).toBe(root);
    expect(mocks.createRoot).toHaveBeenCalledWith(container);
    expect(mocks.render).toHaveBeenCalledOnce();

    options.onRemove(root);
    options.onRemove(undefined);
    expect(mocks.unmount).toHaveBeenCalledOnce();
  });
});

describe("content script lazy mount", () => {
  it("creates the overlay only after the first non-empty selection", async () => {
    const definition = await loadDefinition();
    mocks.createShadowRootUi.mockResolvedValue({ mount: mocks.mount });

    const running = definition.main({ isInvalid: false });
    document.dispatchEvent(new Event("selectionchange"));
    await Promise.resolve();
    expect(mocks.createShadowRootUi).not.toHaveBeenCalled();

    selectText("€5");
    document.dispatchEvent(new Event("selectionchange"));
    await running;

    expect(mocks.createShadowRootUi).toHaveBeenCalledOnce();
    expect(mocks.mount).toHaveBeenCalledOnce();
  });

  it("skips the overlay when the context was invalidated while waiting", async () => {
    const definition = await loadDefinition();
    selectText("$10");

    await definition.main({ isInvalid: true });

    expect(mocks.createShadowRootUi).not.toHaveBeenCalled();
  });
});

/** Imports the entrypoint and returns the definition it registers. */
async function loadDefinition(): Promise<ContentDefinition> {
  const definitions: ContentDefinition[] = [];
  vi.stubGlobal("defineContentScript", (value: ContentDefinition) => {
    definitions.push(value);
    return value;
  });
  await import("@/entrypoints/content/index");
  const definition = definitions[0];
  if (definition === undefined) {
    throw new Error("Content script definition was not registered");
  }
  return definition;
}

/** Selects the contents of a new paragraph holding the given text. */
function selectText(text: string): void {
  const paragraph = document.createElement("p");
  paragraph.textContent = text;
  document.body.append(paragraph);
  const range = document.createRange();
  range.selectNodeContents(paragraph);
  const selection = document.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}
