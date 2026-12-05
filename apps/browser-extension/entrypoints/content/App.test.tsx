// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CurrencyCode } from "@cl/currency";
import type { Config } from "@/lib/currency";
import type { DetectedCurrency } from "@/lib/currency-detection";
import type { QuickConversion } from "@/entrypoints/content/components/FloatingIcon";

const mocks = vi.hoisted(() => ({
  conversion: {
    convert: vi.fn<
      (
        detectedCurrency: DetectedCurrency | null,
        targetCurrencies: readonly CurrencyCode[],
      ) => Promise<void>
    >(() => Promise.resolve()),
    data: null,
    error: null,
    loading: false,
    reset: vi.fn<() => void>(),
  },
  detections: [] as DetectedCurrency[],
  floating: {
    setFloating: vi.fn<(element: HTMLElement | null) => void>(),
    setReference: vi.fn<(reference: unknown) => void>(),
  },
  quickConversion: null as QuickConversion | null,
  selection: null as { readonly rect: DOMRect; readonly text: string } | null,
  useQuickConversion: vi.fn<(...arguments_: unknown[]) => void>(),
  useCurrencyDetection: vi.fn<(...arguments_: unknown[]) => void>(),
}));

vi.mock("@floating-ui/react-dom", () => ({
  autoUpdate: vi.fn<() => void>(),
  flip: vi.fn<() => { readonly name: string }>(() => ({ name: "flip" })),
  offset: vi.fn<() => { readonly name: string }>(() => ({ name: "offset" })),
  shift: vi.fn<() => { readonly name: string }>(() => ({ name: "shift" })),
  size: vi.fn<(options: unknown) => { readonly name: string; readonly options: unknown }>(
    (options) => ({ name: "size", options }),
  ),
  useFloating: vi.fn<() => unknown>(() => ({
    floatingStyles: { position: "fixed" },
    refs: mocks.floating,
  })),
}));

vi.mock("@/entrypoints/content/hooks/useSelection", () => ({
  useSelection: () => mocks.selection,
}));

vi.mock("@/entrypoints/content/hooks/useCurrencyDetection", () => ({
  useCurrencyDetection: (...arguments_: unknown[]) => {
    mocks.useCurrencyDetection(...arguments_);
    return mocks.detections;
  },
}));

vi.mock("@/entrypoints/content/hooks/useQuickConversion", () => ({
  useQuickConversion: (...arguments_: unknown[]) => {
    mocks.useQuickConversion(...arguments_);
    return mocks.quickConversion;
  },
}));

vi.mock("@/entrypoints/content/hooks/useConversion", () => ({
  useConversion: () => mocks.conversion,
}));

import App from "@/entrypoints/content/App";
import { size } from "@floating-ui/react-dom";

const DETECTION: DetectedCurrency = {
  amount: 10,
  currencyCode: "USD",
  index: 0,
  originalText: "$10",
};

const CONFIG: Config = {
  favorites: ["JPY"],
  symbolOverrides: { $: "USD" },
  theme: "light",
};

beforeEach(() => {
  mocks.conversion.convert.mockReset();
  mocks.conversion.reset.mockReset();
  mocks.detections = [];
  mocks.floating.setFloating.mockReset();
  mocks.floating.setReference.mockReset();
  mocks.quickConversion = null;
  mocks.selection = null;
  mocks.useCurrencyDetection.mockReset();
  mocks.useQuickConversion.mockReset();
  document.documentElement.lang = "";
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("content App", () => {
  it("caps the card to the height the page leaves below or above the selection", async () => {
    installBrowser(() => Promise.resolve(successfulConfig(CONFIG)));
    render(<App />);
    await act(async () => {});
    const options = vi.mocked(size).mock.calls.at(-1)?.[0] as
      | {
          readonly apply: (state: {
            readonly availableHeight: number;
            readonly elements: { readonly floating: HTMLElement };
          }) => void;
          readonly padding: number;
        }
      | undefined;
    expect(options?.padding).toBe(12);
    const floating = document.createElement("dialog");
    const apply = (availableHeight: number) =>
      options?.apply({ availableHeight, elements: { floating } });

    apply(320.5);
    expect(floating.style.getPropertyValue("--conversion-card-max-height")).toBe("320.5px");
    apply(-8);
    expect(floating.style.getPropertyValue("--conversion-card-max-height")).toBe("0px");
  });

  it("shows the top conversion on the trigger and opens the card from it", async () => {
    installBrowser(() => Promise.resolve(successfulConfig(CONFIG)));
    mocks.selection = { rect: new DOMRect(5, 6, 7, 8), text: "$10" };
    mocks.detections = [DETECTION];
    mocks.quickConversion = {
      amount: { text: "¥1,547", value: 1547 },
      currencyCode: "JPY",
      pending: false,
    };

    render(<App />);
    const trigger = await screen.findByRole("button", {
      name: "¥1,547 (Japanese Yen). Show all conversions",
    });

    expect(mocks.useQuickConversion).toHaveBeenLastCalledWith(DETECTION, CONFIG, "en");
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog", { name: "Conversion result" })).toBeDefined();
    expect(mocks.useQuickConversion).toHaveBeenLastCalledWith(undefined, CONFIG, "en");
  });

  it("leaves the page locale empty without lang so the domain precedes the browser", async () => {
    installBrowser(() => Promise.resolve(successfulConfig(CONFIG)));
    mocks.selection = { rect: new DOMRect(5, 6, 7, 8), text: "$10" };
    mocks.detections = [DETECTION];

    render(<App />);
    await screen.findByRole("button", { name: "Convert selected price" });

    expect(mocks.useCurrencyDetection).toHaveBeenCalledWith("$10", {
      browserLocale: "en-US",
      pageHostname: window.location.hostname,
      pageLocale: undefined,
      symbolOverrides: { $: "USD" },
    });
  });

  it("loads configuration, positions the trigger, converts, and restores focus", async () => {
    const browserMock = installBrowser(() => Promise.resolve(successfulConfig(CONFIG)));
    const rect = new DOMRect(5, 6, 7, 8);
    mocks.selection = { rect, text: "$10" };
    mocks.detections = [DETECTION];
    document.documentElement.lang = "fr-FR";

    const { rerender } = render(<App />);
    const trigger = await screen.findByRole("button", { name: "Convert selected price" });

    expect(trigger.closest('[data-theme="light"]')).not.toBeNull();
    expect(mocks.useCurrencyDetection).toHaveBeenCalledWith("$10", {
      browserLocale: "en-US",
      pageHostname: window.location.hostname,
      pageLocale: "fr-FR",
      symbolOverrides: { $: "USD" },
    });
    const virtualReference = mocks.floating.setReference.mock.calls.at(-1)?.[0] as {
      getBoundingClientRect: () => DOMRect;
      getClientRects: () => DOMRect[];
    };
    expect(virtualReference.getBoundingClientRect()).toBe(rect);
    expect(virtualReference.getClientRects()).toEqual([rect]);

    fireEvent.click(trigger);
    await waitFor(() => {
      expect(mocks.conversion.convert).toHaveBeenCalledWith(DETECTION, ["JPY"]);
    });
    expect(screen.getByRole("dialog", { name: "Conversion result" })).toBeDefined();

    const changedDetection: DetectedCurrency = {
      ...DETECTION,
      amount: 20,
      originalText: "$20",
    };
    mocks.detections = [changedDetection];
    rerender(<App />);
    await waitFor(() => {
      expect(mocks.conversion.convert).toHaveBeenLastCalledWith(changedDetection, ["JPY"]);
    });

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Convert selected price" })).toBe(
        document.activeElement,
      );
    });
    expect(mocks.conversion.reset).toHaveBeenCalled();
    // The configuration subscribes once for the page; the card adds one for its chart colors.
    expect(browserMock.storage.onChanged.addListener).toHaveBeenCalledTimes(2);
  });

  it("keeps focus on an outside target when that pointer dismisses the card", async () => {
    installBrowser(() => Promise.resolve(successfulConfig(CONFIG)));
    mocks.selection = { rect: new DOMRect(0, 0, 10, 10), text: "$10" };
    mocks.detections = [DETECTION];
    render(
      <>
        <button type="button">Host action</button>
        <App />
      </>,
    );
    const trigger = await screen.findByRole("button", { name: "Convert selected price" });
    fireEvent.click(trigger);
    const hostAction = screen.getByRole("button", { name: "Host action" });
    hostAction.focus();

    fireEvent.pointerDown(hostAction);

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(document.activeElement).toBe(hostAction);
  });

  it("keeps the editable conversion open when the DOM selection disappears", async () => {
    installBrowser(() => Promise.resolve(successfulConfig(CONFIG)));
    mocks.selection = { rect: new DOMRect(0, 0, 10, 10), text: "$10" };
    mocks.detections = [DETECTION];
    const { rerender } = render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Convert selected price" }));
    expect(screen.getByRole("dialog")).toBeDefined();

    mocks.detections = [];
    rerender(<App />);

    await waitFor(() => expect(screen.getByRole("dialog")).toBeDefined());
    expect(screen.getByRole<HTMLInputElement>("spinbutton", { name: "Amount" }).value).toBe(
      "10",
    );
  });

  it("resets the previous conversion when the selection changes while the card is closed", async () => {
    installBrowser(() => Promise.resolve(successfulConfig(CONFIG)));
    mocks.selection = { rect: new DOMRect(0, 0, 10, 10), text: "$10" };
    mocks.detections = [DETECTION];
    const { rerender } = render(<App />);
    await screen.findByRole("button", { name: "Convert selected price" });
    mocks.conversion.reset.mockClear();

    mocks.selection = { rect: new DOMRect(0, 0, 10, 10), text: "$20" };
    rerender(<App />);

    await waitFor(() => expect(mocks.conversion.reset).toHaveBeenCalledOnce());
  });

  it("converts an edited source amount and clears the stale result", async () => {
    installBrowser(() => Promise.resolve(successfulConfig(CONFIG)));
    mocks.selection = { rect: new DOMRect(0, 0, 10, 10), text: "$10" };
    mocks.detections = [DETECTION];
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Convert selected price" }));
    await waitFor(() => expect(mocks.conversion.convert).toHaveBeenCalledOnce());
    mocks.conversion.reset.mockClear();

    fireEvent.change(screen.getByRole("spinbutton", { name: "Amount" }), {
      target: { value: "25" },
    });

    await waitFor(() => {
      expect(mocks.conversion.convert).toHaveBeenLastCalledWith(
        expect.objectContaining({ amount: 25, currencyCode: "USD" }),
        ["JPY"],
      );
    });
    expect(mocks.conversion.reset).toHaveBeenCalled();
  });

  it("keeps the current result when an edit preserves the source amount", async () => {
    installBrowser(() => Promise.resolve(successfulConfig(CONFIG)));
    mocks.selection = { rect: new DOMRect(0, 0, 10, 10), text: "$10" };
    mocks.detections = [DETECTION];
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Convert selected price" }));
    await waitFor(() => expect(mocks.conversion.convert).toHaveBeenCalledOnce());
    mocks.conversion.reset.mockClear();

    fireEvent.change(screen.getByRole("spinbutton", { name: "Amount" }), {
      target: { value: "10.0" },
    });

    await act(async () => {
      await Promise.resolve();
    });
    expect(mocks.conversion.reset).not.toHaveBeenCalled();
    expect(mocks.conversion.convert).toHaveBeenCalledOnce();
  });

  it("does not convert again when only the target order changes", async () => {
    const browserMock = installBrowser(() =>
      Promise.resolve(successfulConfig({ ...CONFIG, favorites: ["JPY", "EUR"] })),
    );
    mocks.selection = { rect: new DOMRect(0, 0, 10, 10), text: "$10" };
    mocks.detections = [DETECTION];
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Convert selected price" }));
    await waitFor(() => expect(mocks.conversion.convert).toHaveBeenCalledOnce());

    act(() =>
      browserMock.getStorageListener()(
        { config: { newValue: { ...CONFIG, favorites: ["EUR", "JPY"] } } },
        "sync",
      ),
    );

    await waitFor(() => {
      expect(
        screen.getAllByRole("listitem").map((item) => item.textContent?.slice(0, 3)),
      ).toEqual(["EUR", "JPY"]);
    });
    expect(mocks.conversion.convert).toHaveBeenCalledOnce();
  });

  it("applies only relevant sync storage changes without reloading", async () => {
    const updatedConfig: Config = { ...CONFIG, favorites: ["EUR"], theme: "dark" };
    const sendMessage = vi
      .fn<() => Promise<unknown>>()
      .mockResolvedValue(successfulConfig(CONFIG));
    const browserMock = installBrowser(sendMessage);
    mocks.selection = { rect: new DOMRect(0, 0, 10, 10), text: "$10" };
    mocks.detections = [DETECTION];
    const { container } = render(<App />);
    await screen.findByRole("button", { name: "Convert selected price" });
    const listener = browserMock.getStorageListener();

    act(() => listener({ config: {} }, "local"));
    act(() => listener({ unrelated: {} }, "sync"));
    expect(sendMessage).toHaveBeenCalledOnce();

    act(() => listener({ config: { newValue: updatedConfig } }, "sync"));
    await waitFor(() => {
      expect(container.querySelector('[data-theme="dark"]')).not.toBeNull();
    });
    expect(sendMessage).toHaveBeenCalledOnce();
  });

  it("ignores an older configuration response", async () => {
    const first = Promise.withResolvers<unknown>();
    const sendMessage = vi.fn<() => Promise<unknown>>(() => first.promise);
    const browserMock = installBrowser(sendMessage);
    mocks.selection = { rect: new DOMRect(0, 0, 10, 10), text: "$10" };
    mocks.detections = [DETECTION];
    const { container } = render(<App />);
    const listener = browserMock.getStorageListener();

    act(() => listener({ config: { newValue: { ...CONFIG, theme: "dark" } } }, "sync"));
    await act(async () => {
      first.resolve(successfulConfig(CONFIG));
      await first.promise;
    });

    expect(container.querySelector('[data-theme="dark"]')).not.toBeNull();
    expect(container.querySelector('[data-theme="light"]')).toBeNull();
  });

  it("keeps configuration empty after a background failure", async () => {
    const sendMessage = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValue(new Error("offline"));
    const browserMock = installBrowser(sendMessage);
    mocks.selection = { rect: new DOMRect(0, 0, 10, 10), text: "$10" };
    mocks.detections = [DETECTION];
    const { container } = render(<App />);
    await waitFor(() => expect(sendMessage).toHaveBeenCalledOnce());

    expect(screen.queryByRole("button", { name: "Convert selected price" })).toBeNull();
    expect(container.querySelector('[data-theme="system"]')).not.toBeNull();

    act(() => browserMock.getStorageListener()({ config: {} }, "sync"));
    expect(sendMessage).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: "Convert selected price" })).toBeNull();
  });

  it("does not update state after unmount and removes the storage listener", async () => {
    const response = Promise.withResolvers<unknown>();
    const browserMock = installBrowser(() => response.promise);
    const { unmount } = render(<App />);

    unmount();
    await act(async () => {
      response.resolve(successfulConfig(CONFIG));
      await response.promise;
    });

    expect(browserMock.storage.onChanged.removeListener).toHaveBeenCalledOnce();
  });

  it("does not handle a rejection after unmount", async () => {
    const response = Promise.withResolvers<unknown>();
    installBrowser(() => response.promise);
    const { unmount } = render(<App />);

    unmount();
    await act(async () => {
      response.reject(new Error("late failure"));
      await expect(response.promise).rejects.toThrow("late failure");
    });

    expect(screen.queryByRole("button")).toBeNull();
  });

  it.each([
    ["there is no selection", [DETECTION], null, false],
    [
      "the selection has no supported money",
      [],
      { rect: new DOMRect(0, 0, 10, 10), text: "hello" },
      true,
    ],
  ])(
    "does not show the trigger when %s",
    async (_description, detections, selection, positionsSelection) => {
      installBrowser(() => Promise.resolve(successfulConfig(CONFIG)));
      mocks.detections = detections;
      mocks.selection = selection;
      render(<App />);

      await waitFor(() => expect(mocks.useCurrencyDetection).toHaveBeenCalled());

      expect(screen.queryByRole("button", { name: "Convert selected price" })).toBeNull();
      expect(mocks.floating.setReference).toHaveBeenCalledTimes(positionsSelection ? 1 : 0);
    },
  );
});

function successfulConfig(config: Config): unknown {
  return { data: config, success: true };
}

function installBrowser(sendMessage: () => Promise<unknown>) {
  type StorageListener = (changes: Record<string, unknown>, areaName: string) => void;
  const storageListeners = new Set<StorageListener>();
  const browserMock = {
    i18n: { getUILanguage: vi.fn<() => string>(() => "en-US") },
    runtime: { sendMessage: vi.fn<() => Promise<unknown>>(sendMessage) },
    storage: {
      onChanged: {
        addListener: vi.fn<
          (listener: (changes: Record<string, unknown>, areaName: string) => void) => void
        >((listener: StorageListener) => {
          storageListeners.add(listener);
        }),
        removeListener: vi.fn<(listener: StorageListener) => void>((listener) => {
          storageListeners.delete(listener);
        }),
      },
    },
    // Delivers a change to every subscriber, as the browser does.
    getStorageListener: (): StorageListener => {
      if (storageListeners.size === 0) {
        throw new Error("Storage listener was not registered");
      }
      return (changes, areaName) => {
        for (const listener of storageListeners) {
          listener(changes, areaName);
        }
      };
    },
  };
  vi.stubGlobal("browser", browserMock);
  return browserMock;
}
