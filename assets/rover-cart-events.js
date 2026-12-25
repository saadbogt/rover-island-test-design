/**
 * Rover Island — cart change coordinator
 *
 * Every Rover component on the page needs the same two things after a cart change, so
 * one fetch serves all of them: this asks Shopify for the reward bar and gift picker
 * sections in a single request and hands the markup out. Before this, each component
 * fetched its own section, which meant three round trips for one quantity change.
 *
 * It deliberately never publishes Dawn's own cartUpdate event. Dawn's <cart-items>
 * answers that event by fetching /cart?section_id=main-cart-items and replacing itself
 * with that standalone render, where section.id is the literal string "main-cart-items"
 * rather than the template's real section id. Dawn then asks for a section by that wrong
 * name, gets nothing, and reports "There was an error while updating your cart".
 */
(function () {
  if (window.roverCartEventsReady) return;
  window.roverCartEventsReady = true;

  const routeRoot = () => window.Shopify?.routes?.root || '/';
  const WATCHED = ['main-cart-items', 'main-cart-footer'];

  let timer = null;
  let inFlight = null;

  function sectionIds() {
    // A component inside a [data-rover-section] wrapper is already rendered by Dawn
    // inside the cart request itself, so it needs nothing from here. On that page the
    // only component left over is the one in the cart notification, which is hidden,
    // and refetching for a hidden element would cost a request for nothing.
    const hasInlineRendering = !!document.querySelector('[data-rover-section][id]');
    const ids = new Set();

    document.querySelectorAll('rover-reward-bar[data-section-id], rover-gift-picker[data-section-id]').forEach((el) => {
      if (!el.dataset.sectionId) return;
      if (el.closest('[data-rover-section]')) return;
      if (hasInlineRendering && el.closest('#cart-notification')) return;
      ids.add(el.dataset.sectionId);
    });

    return [...ids];
  }

  async function announce() {
    const ids = sectionIds();
    if (ids.length === 0) return;

    inFlight?.abort();
    const request = new AbortController();
    inFlight = request;

    let sections = null;
    try {
      const url = `${window.location.pathname}?sections=${encodeURIComponent(ids.join(','))}`;
      const response = await fetch(url, { signal: request.signal, cache: 'no-store', credentials: 'same-origin' });
      if (response.ok && inFlight === request) sections = await response.json();
    } catch (error) {
      /* fall through: each component will fetch for itself */
    }

    if (inFlight === request) inFlight = null;

    try {
      document.dispatchEvent(new CustomEvent('rover:cart-changed', { detail: { sections } }));
    } catch (error) {
      /* the cart must keep working even if nothing is listening */
    }
  }

  function schedule() {

    window.clearTimeout(timer);
    timer = window.setTimeout(announce, 80);
  }

  function watch() {
    WATCHED.forEach((id) => {
      const element = document.getElementById(id);
      if (!element || element.dataset.roverWatched) return;
      element.dataset.roverWatched = 'true';
      new MutationObserver(schedule).observe(element, { childList: true, subtree: true });
    });
  }

  if (typeof subscribe === 'function' && typeof PUB_SUB_EVENTS !== 'undefined') {
    subscribe(PUB_SUB_EVENTS.cartUpdate, schedule);
  }
  document.addEventListener('rover:cart-dirty', schedule);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', watch, { once: true });
  } else {
    watch();
  }

  window.addEventListener('pageshow', (event) => {
    if (event.persisted) schedule();
  });
})();
