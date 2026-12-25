/**
 * Rover Island — phone gallery.
 *
 * Scroll-snap already does the paging, so this only keeps the dots in step,
 * jumps to a slide when a collage tile is tapped, and follows the variant
 * picker so choosing a shade still moves the gallery to that shade's photo.
 */
(() => {
  if (customElements.get('rover-gallery')) return;

  customElements.define(
    'rover-gallery',
    class RoverGallery extends HTMLElement {
      connectedCallback() {
        this.track = this.querySelector('[data-rg-track]');
        this.dots = [...this.querySelectorAll('[data-rg-dot]')];
        if (!this.track) return;

        this.onScroll = () => {
          if (this.raf) return;
          this.raf = requestAnimationFrame(() => {
            this.raf = null;
            this.markCurrent(Math.round(this.track.scrollLeft / this.track.clientWidth));
          });
        };
        this.track.addEventListener('scroll', this.onScroll, { passive: true });

        this.addEventListener('click', (event) => {
          const tile = event.target.closest('[data-rg-go]');
          if (tile) return this.goTo(Number(tile.dataset.rgGo));
          const dot = event.target.closest('[data-rg-dot]');
          if (dot) this.goTo(Number(dot.dataset.rgDot));
        });

        // a shade change should move the gallery, as it does in the theme's own one
        // Dawn does not announce a variant change to anything outside its own
        // gallery: it re-renders the product section and updates the hidden
        // id field. Watching that field covers every picker — dropdown,
        // swatch or radio — and every route Dawn might add later.
        this.variantMap = (() => {
          try { return JSON.parse(this.querySelector("[data-rg-variants]")?.textContent || "{}"); }
          catch { return {}; }
        })();

        this.syncVariant = () => {
          const field = this.closest(".product")?.querySelector("[name=id]")
            || document.querySelector("form[action*=\"/cart/add\"] [name=id]");
          // The observer fires on any change inside the product area, apps
          // included, so act only when the chosen variant is genuinely new.
          if (!field || field.value === this.lastVariant) return;
          this.lastVariant = field.value;
          const mediaId = this.variantMap[field.value];
          if (!mediaId) return;
          const slides = [...this.querySelectorAll("[data-rg-slide]")];
          const index = slides.findIndex((s) => s.dataset.rgMedia === String(mediaId));
          if (index > 0 && index !== this.current) this.goTo(index);
        };

        this.lastVariant = (this.closest(".product")?.querySelector("[name=id]")
          || document.querySelector("form[action*=\"/cart/add\"] [name=id]"))?.value;

        this.onVariant = () => {
          clearTimeout(this.variantTimer);
          this.variantTimer = setTimeout(this.syncVariant, 60);
        };
        document.addEventListener("change", this.onVariant);
        const host = this.closest(".product") || document.querySelector("product-info");
        if (host) {
          this.variantMo = new MutationObserver(this.onVariant);
          this.variantMo.observe(host, { childList: true, subtree: true });
        }
        // Only jump on arrival when the link already named a variant. Otherwise
        // the collage is the opening view, and it should stay that way.
        // Browsers restore a scroll position on a scrollable box too, so a
        // second visit can open partway down the row. The collage is the
        // intended first view, so start there unless a variant was asked for.
        if (!new URLSearchParams(location.search).has("variant")) {
          this.track.scrollLeft = 0;
          this.markCurrent(0);
        }

        if (new URLSearchParams(location.search).has("variant")) {
          this.lastVariant = null;
          this.syncVariant();
        }
      }

      disconnectedCallback() {
        this.track?.removeEventListener('scroll', this.onScroll);
        document.removeEventListener("change", this.onVariant);
        this.variantMo?.disconnect();
        clearTimeout(this.variantTimer);
      }

      goTo(index) {
        this.track.scrollTo({ left: index * this.track.clientWidth, behavior: 'smooth' });
        this.markCurrent(index);
      }

      markCurrent(index) {
        this.counter ||= this.querySelector("[data-rg-current]");
        if (this.counter) this.counter.textContent = String(index + 1);
        this.current = index;
        this.dots.forEach((dot, i) => dot.classList.toggle('is-on', i === index));
      }
    }
  );
})();
