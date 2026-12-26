/**
 * Rover Island — free gift picker and gift trim
 *
 * Liquid decides everything: how many gifts the cart has earned, which gifts are
 * offered, and which gift lines are no longer entitled. These elements only send the
 * cart request and swap in fresh markup, which rover-cart-events fetches once for the
 * whole page.
 *
 * Tracking: only select_promotion is sent through window.roverTrack. The add itself
 * goes through /cart/add.js, which Shopify's own Customer Events pixel already reports
 * as product_added_to_cart, so firing our own add_to_cart here would double count it.
 */
(function () {
  const routeRoot = () => window.Shopify?.routes?.root || '/';

  /* Dawn's cart sections -------------------------------------------------- */

  /* Each rendered section has to go back into the one container it came from. Writing
     a section's HTML into the wrong container leaves Dawn looking for nodes that are no
     longer there, which makes it report an error even when the cart is correct. */
  function cartSectionTargets() {
    const targets = [];
    const items = document.getElementById('main-cart-items');
    const footer = document.getElementById('main-cart-footer');

    if (items?.dataset.id) targets.push({ key: items.dataset.id, containerId: 'main-cart-items', selector: '.js-contents' });
    if (footer?.dataset.id) targets.push({ key: footer.dataset.id, containerId: 'main-cart-footer', selector: '.js-contents' });
    if (document.getElementById('cart-icon-bubble')) {
      targets.push({ key: 'cart-icon-bubble', containerId: 'cart-icon-bubble', selector: null });
    }

    document.querySelectorAll("[data-rover-section][id]").forEach((element) => {
      targets.push({ key: element.dataset.roverSection, containerId: element.id, tag: element.tagName.toLowerCase() });
    });

    return targets;
  }

  function applySections(sections) {
    if (!sections) return;

    cartSectionTargets().forEach(({ key, containerId, selector, tag }) => {
      const html = sections[key];
      const container = document.getElementById(containerId);
      if (!html || !container) return;

      const parsed = new DOMParser().parseFromString(html, 'text/html');
      let incoming;
      if (tag) {
        incoming = parsed.querySelector(tag);
      } else if (selector) {
        incoming = parsed.querySelector(`#${containerId} ${selector}`);
      } else {
        incoming = parsed.getElementById(containerId) || parsed.querySelector('.shopify-section');
      }
      const current = !tag && selector ? container.querySelector(selector) : container;

      if (incoming && current) current.innerHTML = incoming.innerHTML;
    });
  }

  async function postCart(path, body) {
    const sections = cartSectionTargets().map((target) => target.key);
    const response = await fetch(`${routeRoot()}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(Object.assign({ sections, sections_url: window.location.pathname }, body)),
    });
    if (!response.ok) throw new Error('Cart request failed');

    const data = await response.json();
    applySections(data.sections);

    document.dispatchEvent(new CustomEvent('rover:cart-dirty', { detail: { source: 'rover-gift' } }));
    return data;
  }

  /* Dawn marks the cart busy while it updates a line. Changing the cart during that
     window races with Dawn's own re-render, so wait for it to finish first. When Dawn
     is not busy this costs nothing. */

  function cartIsBusy() {
    const items = document.getElementById('main-cart-items') || document.getElementById('CartDrawer-CartItems');
    return !!items && items.classList.contains('cart__items--disabled');
  }

  async function waitForCartIdle(timeout = 5000) {
    if (!cartIsBusy()) return;

    const started = Date.now();
    while (cartIsBusy() && Date.now() - started < timeout) {
      await new Promise((resolve) => window.setTimeout(resolve, 60));
    }
    await new Promise((resolve) => window.setTimeout(resolve, 150));
  }

  /* Picker ---------------------------------------------------------------- */

  if (!customElements.get('rover-gift-picker')) {
    customElements.define(
      'rover-gift-picker',
      class RoverGiftPicker extends HTMLElement {
        connectedCallback() {
          this.sectionId = this.dataset.sectionId || 'rover-gift-picker';
          this.controller = new AbortController();
          this.request = null;

          this.addEventListener('click', (event) => this.onClick(event), { signal: this.controller.signal });

          document.addEventListener(
            'rover:cart-changed',
            (event) => this.refresh(event?.detail?.sections?.[this.sectionId]),
            { signal: this.controller.signal }
          );
        }

        disconnectedCallback() {
          this.controller?.abort();
          this.request?.abort();
        }

        async onClick(event) {
          const button = event.target.closest('[data-rgp-add]');
          if (!button || button.disabled) return;

          event.preventDefault();
          button.disabled = true;
          button.classList.add('is-busy');

          try {
            await waitForCartIdle();
            await postCart('cart/add.js', {
              items: [{ id: Number(button.dataset.variantId), quantity: 1, properties: { _gift: 'yes' } }],
            });

            if (typeof window.roverTrack === 'function') {
              window.roverTrack('select_promotion', {
                promotion_id: 'rover_free_gift',
                promotion_name: button.dataset.giftTitle || 'Free gift',
                creative_name: 'gift_picker',
                creative_slot: this.dataset.placement || 'cart',
              });
            }
          } catch (error) {
            button.disabled = false;
            button.classList.remove('is-busy');
          }
        }

        swap(html) {
          const source = new DOMParser().parseFromString(html, 'text/html').querySelector('rover-gift-picker');
          this.innerHTML = source ? source.innerHTML : '';
        }

        async refresh(html) {
          if (typeof html === 'string') {
            this.swap(html);
            return;
          }

          this.request?.abort();
          const request = new AbortController();
          this.request = request;

          try {
            const url = `${routeRoot()}?section_id=${encodeURIComponent(this.sectionId)}`;
            const response = await fetch(url, { signal: request.signal, cache: 'no-store', credentials: 'same-origin' });
            if (!response.ok || this.request !== request) return;
            this.swap(await response.text());
          } catch (error) {
            /* never break the cart */
          }
        }
      }
    );
  }

  /* Trim ------------------------------------------------------------------ */

  if (!customElements.get('rover-gift-trim')) {
    customElements.define(
      'rover-gift-trim',
      class RoverGiftTrim extends HTMLElement {
        static busy = false;

        connectedCallback() {
          queueMicrotask(() => this.trim());
        }

        async trim() {
          if (RoverGiftTrim.busy || !this.isConnected) return;

          let updates;
          try {
            updates = JSON.parse(this.dataset.updates || '{}');
          } catch (error) {
            return;
          }
          if (!updates || Object.keys(updates).length === 0) return;

          RoverGiftTrim.busy = true;
          try {
            await waitForCartIdle();
            /* One call per line: the key identifies a single line, so a gift can be
               removed without touching a line of the same product the customer paid for. */
            for (const [key, quantity] of Object.entries(updates)) {
              await postCart('cart/change.js', { id: key, quantity });
            }
          } catch (error) {
            /* leave the cart as it is; the next render tries again */
          } finally {
            RoverGiftTrim.busy = false;
          }
        }
      }
    );
  }
})();
