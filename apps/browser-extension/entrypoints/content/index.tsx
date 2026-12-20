import { StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createShadowRootUi } from "wxt/utils/content-script-ui/shadow-root";
import "@/assets/style.css";
import App from "@/entrypoints/content/App.tsx";

export default defineContentScript({
  cssInjectionMode: "ui",
  matches: ["<all_urls>"],
  async main(context) {
    // Most pages never see a selection, so the overlay and its stylesheet wait for the first one.
    await waitForFirstSelection();
    if (context.isInvalid) {
      return;
    }

    const ui = await createShadowRootUi<Root>(context, {
      name: "currency-lens-overlay",
      // assets/style.css stacks the host above the page; WXT's inline z-index loses to its reset.
      position: "overlay",
      isolateEvents: ["keydown", "keyup", "keypress", "pointerdown", "click"],
      onMount(container) {
        const root = createRoot(container);
        root.render(
          <StrictMode>
            <App />
          </StrictMode>,
        );
        return root;
      },
      onRemove(root) {
        root?.unmount();
      },
    });

    ui.mount();
  },
});

/** Resolves once the document holds a non-empty selection, including one present at injection. */
function waitForFirstSelection(): Promise<void> {
  return new Promise((resolve) => {
    if (hasSelection()) {
      resolve();
      return;
    }

    const handleSelectionChange = () => {
      if (!hasSelection()) {
        return;
      }
      document.removeEventListener("selectionchange", handleSelectionChange);
      resolve();
    };
    document.addEventListener("selectionchange", handleSelectionChange);
  });
}

/** Returns whether the document currently has a non-collapsed selection. */
function hasSelection(): boolean {
  const selection = document.getSelection();
  return selection !== null && !selection.isCollapsed;
}
