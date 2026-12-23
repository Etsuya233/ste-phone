export interface BackAction {
  onClick(): void;
  disabled?: boolean;
}
// A system key only commits on release. Dismissing the menu at pointerdown would
// make the same press also navigate away from the underlying page.
export function outsideBackLayer(event: Event, owner: Element) {
  const path = event.composedPath();
  return (
    !path.includes(owner) &&
    !path.some((item) => item instanceof Element && item.hasAttribute("data-system-back"))
  );
}

type Layer = "page" | "menu" | "dialog";
const actions = new WeakMap<HTMLElement, BackAction>();

// The owner stays mounted with its page, even on systems without a visible Back button.
// React detaches the ref before replacing a handler or removing the owner.
export function backAction(action: BackAction | undefined, layer: Layer = "page") {
  if (!action) {
    return undefined;
  }
  return (owner: HTMLElement | null) => {
    if (!owner) {
      return;
    }
    owner.dataset.backLayer = layer;
    actions.set(owner, action);
    return () => {
      delete owner.dataset.backLayer;
      actions.delete(owner);
    };
  };
}

// Ignore retained pages, previews and background apps. A disabled action still owns Back:
// never bypass a pending save by falling through to the page underneath.
export function currentBack(scope: Element, layer: Layer) {
  const owners = scope.querySelectorAll<HTMLElement>('[data-back-layer="' + layer + '"]');
  const top = [...owners].findLast((owner) => !owner.closest("[hidden], [inert]"));
  return top && actions.get(top);
}
