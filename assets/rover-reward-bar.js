/**
 * Rover Island — Reward progress bar
 *
 * The bar is rendered by Liquid (snippets/rover-reward-bar.liquid), so every amount,
 * currency and translation is handled server-side. This element only swaps in the
 * fresh markup after a cart change.
 *
 * rover-cart-events fetches that markup once for every Rover component on the page and
 * passes it along, so the bar normally makes no request of its own.
 */
if (!customElements.get('rover-reward-bar')) {
  customElements.define(
    'rover-reward-bar',
    class RoverRewardBar extends HTMLElement {
      connectedCallback() {
        this.sectionId = this.dataset.sectionId || 'rover-reward-bar';
        this.controller = new AbortController();
        this.request = null;

        document.addEventListener(
          'rover:cart-changed',
          (event) => this.refresh(event?.detail?.sections?.[this.sectionId]),
          { signal: this.controller.signal }
        );

        this.watchForFirstView();
      }

      disconnectedCallback() {
        this.controller?.abort();
        this.request?.abort();
        this.observer?.disconnect();
      }

      /* State ---------------------------------------------------------------- */

      get root() {
        return this.querySelector('[data-rrb-root]');
      }

      get reachedCount() {
        return Number(this.root?.dataset.reached || 0);
      }

      get nextGoal() {
        return this.root?.dataset.nextGoal || '';
      }

      /* Refresh -------------------------------------------------------------- */

      swap(html, reachedBefore) {
        const source = new DOMParser().parseFromString(html, 'text/html').querySelector('rover-reward-bar');
        this.innerHTML = source ? source.innerHTML : '';
        this.hidden = this.innerHTML.trim().length === 0;
        if (this.reachedCount > reachedBefore) this.track('select_promotion', this.reachedCount);
      }

      async refresh(html) {
        const reachedBefore = this.reachedCount;

        if (typeof html === 'string') {
          this.swap(html, reachedBefore);
          return;
        }

        this.request?.abort();
        const request = new AbortController();
        this.request = request;

        try {
          const url = `${window.Shopify?.routes?.root || '/'}?section_id=${encodeURIComponent(this.sectionId)}`;
          const response = await fetch(url, { signal: request.signal, cache: 'no-store', credentials: 'same-origin' });
          if (!response.ok || this.request !== request) return;
          this.swap(await response.text(), reachedBefore);
        } catch (error) {
          /* refreshing must never break the page */
        }
      }

      /* Tracking ------------------------------------------------------------- */

      watchForFirstView() {
        if (!('IntersectionObserver' in window)) return;

        this.observer = new IntersectionObserver(
          (entries) => {
            if (!entries.some((entry) => entry.isIntersecting)) return;
            this.observer.disconnect();
            this.track('view_promotion', this.reachedCount);
          },
          { threshold: 0.4 }
        );

        this.observer.observe(this);
      }

      track(eventName, tiersReached) {
        /* Two bars can live in one page (block + cart notification), and both swap on
           the same cart change. Without this guard GA4 would count every promotion
           twice, and a quantity nudge inside one tier would repeat view_promotion. */
        const store = window.__roverPromoSeen || (window.__roverPromoSeen = new Map());
        const key = eventName + "|" + tiersReached + "|" + (this.nextGoal || "all");
        const last = store.get(key);
        const onceOnly = eventName === "view_promotion";
        if (last !== undefined && (onceOnly || Date.now() - last < 2000)) return;
        store.set(key, Date.now());

        if (typeof window.roverTrack !== 'function' || !this.root) return;

        window.roverTrack(eventName, {
          promotion_id: 'rover_reward_bar',
          promotion_name: this.nextGoal || 'All rewards unlocked',
          creative_name: 'reward_progress_bar',
          creative_slot: this.dataset.placement || 'product_page',
          tiers_reached: tiersReached,
          currency: this.dataset.currency || undefined,
        });
      }
    }
  );
}
