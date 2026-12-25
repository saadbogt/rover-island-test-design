/* Keeps the product heading and the browser title in step with the chosen variant.
   The heading is already right when the page arrives; this only reacts to the
   shopper picking a different one. */
(() => {
  const root = document.querySelector("[data-rover-variant-title]");
  if (!root) return;

  let map = {};
  try { map = JSON.parse(root.querySelector("[data-rvt-map]")?.textContent || "{}"); } catch { map = {}; }

  const span = root.querySelector("[data-rvt-variant]");
  const prefix = root.dataset.rvtPrefix || "";
  const suffix = root.dataset.rvtSuffix || "";
  const sep = root.dataset.rvtSep || "-";
  const field = () => document.querySelector(".product [name=id]")
    || document.querySelector("form[action*=\"/cart/add\"] [name=id]");

  // Seed with what is already selected, so a crawler that never picks a shade
  // keeps the plain title the canonical page is indexed under.
  let last = field()?.value;

  const apply = () => {
    const el = field();
    if (!el || el.value === last) return;
    const label = map[el.value];
    if (label === undefined) return;
    last = el.value;
    if (span) span.textContent = label;
    document.title = prefix + (label ? " " + sep + " " + label : "") + suffix;
  };

  let timer;
  const schedule = () => { clearTimeout(timer); timer = setTimeout(apply, 60); };

  document.addEventListener("change", schedule);
  const host = document.querySelector("product-info") || root.closest(".product");
  if (host) new MutationObserver(schedule).observe(host, { childList: true, subtree: true });
})();
