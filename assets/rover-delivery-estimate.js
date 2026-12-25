/**
 * Rover Island — delivery estimate and cut-off countdown
 *
 * Liquid supplies the rules (cut-off hour, lead time, non-working days, wording) and
 * this works out the date in the store's own timezone, so the estimate is the same for
 * a shopper in Dubai and one on a phone set to another country.
 *
 * It never invents a promise: if the cart is past today's cut-off the estimate moves to
 * the next working day, and the countdown only shows while today's cut-off can still be
 * met.
 */
if (!customElements.get('rover-delivery-estimate')) {
  customElements.define(
    'rover-delivery-estimate',
    class RoverDeliveryEstimate extends HTMLElement {
      connectedCallback() {
        this.textEl = this.querySelector('[data-rde-text]');
        this.countdownEl = this.querySelector('[data-rde-countdown]');

        this.minDays = Number(this.dataset.min || 1);
        this.maxDays = Number(this.dataset.max || 2);
        this.cutoffHour = Number(this.dataset.cutoff || 16);
        this.offsetMinutes = this.parseOffset(this.dataset.offset);
        this.closedDays = String(this.dataset.closed || '')
          .split(',')
          .map((value) => Number(value.trim()))
          .filter((value) => !Number.isNaN(value));

        this.render();
        this.timer = window.setInterval(() => this.render(), 30000);
      }

      disconnectedCallback() {
        window.clearInterval(this.timer);
      }

      parseOffset(value) {
        const match = /^([+-])(\d{2})(\d{2})$/.exec(String(value || '+0400'));
        if (!match) return 240;
        const minutes = Number(match[2]) * 60 + Number(match[3]);
        return match[1] === '-' ? -minutes : minutes;
      }

      /** "Now" as a Date whose UTC fields read as the store's local clock. */
      storeNow() {
        const now = new Date();
        return new Date(now.getTime() + (this.offsetMinutes + now.getTimezoneOffset()) * 60000);
      }

      isClosed(date) {
        return this.closedDays.includes(date.getDay());
      }

      addWorkingDays(from, days) {
        const date = new Date(from.getTime());
        let left = days;
        while (left > 0) {
          date.setDate(date.getDate() + 1);
          if (!this.isClosed(date)) left -= 1;
        }
        return date;
      }

      dayLabel(date, reference) {
        const tomorrow = new Date(reference.getTime());
        tomorrow.setDate(tomorrow.getDate() + 1);

        if (date.toDateString() === tomorrow.toDateString() && this.dataset.textTomorrow) {
          return this.dataset.textTomorrow;
        }
        return date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
      }

      render() {
        const now = this.storeNow();
        const beforeCutoff = now.getHours() < this.cutoffHour && !this.isClosed(now);

        let shipFrom = new Date(now.getTime());
        if (!beforeCutoff) shipFrom = this.addWorkingDays(shipFrom, 1);
        while (this.isClosed(shipFrom)) shipFrom.setDate(shipFrom.getDate() + 1);

        const earliest = this.addWorkingDays(shipFrom, Math.max(this.minDays, 1));
        const latest = this.addWorkingDays(shipFrom, Math.max(this.maxDays, this.minDays));

        const range =
          earliest.toDateString() === latest.toDateString()
            ? this.dayLabel(earliest, now)
            : `${this.dayLabel(earliest, now)} - ${latest.toLocaleDateString(undefined, { weekday: 'short' })}`;

        if (this.textEl && this.dataset.textBy) {
          this.textEl.innerHTML = this.dataset.textBy.replace('[range]', `<strong>${range}</strong>`);
        }

        if (!this.countdownEl) return;

        if (!beforeCutoff) {
          this.countdownEl.hidden = true;
          return;
        }

        const cutoff = new Date(now.getTime());
        cutoff.setHours(this.cutoffHour, 0, 0, 0);
        const minutesLeft = Math.max(Math.floor((cutoff - now) / 60000), 0);
        const hours = Math.floor(minutesLeft / 60);
        const minutes = minutesLeft % 60;

        const pattern = hours > 0 ? this.dataset.textHm || '[h]h [m]m' : this.dataset.textM || '[m]m';
        const time = pattern.replace('[h]', hours).replace('[m]', minutes);

        this.countdownEl.hidden = false;
        this.countdownEl.textContent = (this.dataset.textOrderIn || 'Order in [time]').replace('[time]', time);
      }
    }
  );
}
