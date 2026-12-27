// Browser history for «layers» (dialogs, photo viewer, an active search) and pages.
// Phone back button / browser back closes the last layer first, then goes to the previous page,
// instead of leaving the site. Every layer owns one history entry (state { layer: id }) that has the same URL as the page below it.
import { useEffect, useRef } from 'react';

let seq = 0, pendingBack = 0;
const stack = [];   // layers that are open, last = top: { id, close }
const waiting = []; // history writes that must wait until a back() we started has finished

const idle = (fn) => (pendingBack ? waiting.push(fn) : fn());
const goBack = () => { pendingBack += 1; history.back(); };

/** Add a page entry (used for page navigation). */
export function pushPage(url) { idle(() => history.pushState(null, '', url)); }

/** Open a layer; returns a function that removes it when the app closes it itself (not through Back). */
export function pushLayer(close) {
  const layer = { id: ++seq, close };
  stack.push(layer);
  idle(() => history.pushState({ layer: layer.id }, '', location.href));
  return () => {
    const i = stack.indexOf(layer);
    if (i < 0) return; // already closed by the Back button
    stack.splice(i, 1);
    // drop its entry, if it is still the current one; otherwise it stays behind and is skipped when reached
    idle(() => { if (history.state?.layer === layer.id) goBack(); });
  };
}

/** Wire the popstate listener; `onPage` is called with every navigation so the page can follow the URL. */
export function listenHistory(onPage) {
  if (history.state?.layer) history.replaceState(null, '', location.href); // reload on a layer entry: it is gone
  const f = (e) => {
    if (pendingBack) {
      pendingBack -= 1;
      if (!pendingBack) { const fns = waiting.splice(0); fns.forEach((fn) => fn()); }
      onPage();
      return;
    }
    const at = e.state?.layer;
    // back past the top layers: close them (several if the user jumped further back)
    while (stack.length && stack[stack.length - 1].id !== at) {
      if (at && !stack.some((l) => l.id === at)) break; // an old, closed entry: handled below
      stack.pop().close();
    }
    onPage();
    // we landed on an entry of a layer that is no longer open (forward button, or it was closed from the app): skip it
    if (at && !stack.some((l) => l.id === at)) goBack();
  };
  addEventListener('popstate', f);
  return () => removeEventListener('popstate', f);
}

/** While `active`, Back calls `onBack` (which should close the thing). */
export function useBackLayer(active, onBack) {
  const cb = useRef(onBack); cb.current = onBack;
  useEffect(() => {
    if (!active) return undefined;
    return pushLayer(() => cb.current());
  }, [active]);
}
