/* Tiny <ion-icon> replacement: renders inline SVG from the icon set embedded at build time
   (replaces the ~100KB ionicons runtime + per-icon requests from unpkg.com). Same markup, same `name` attribute,
   so existing HTML/CSS/JS (including theme-toggle's setAttribute('name', ...)) keeps working. */
(() => {
  const ICONS = __ICONS__;
  class IonIcon extends HTMLElement {
    static get observedAttributes() { return ['name']; }
    connectedCallback() { this.render(); }
    attributeChangedCallback() { if (this.isConnected) this.render(); }
    render() {
      const name = this.getAttribute('name');
      if (name === this._name) return;
      this._name = name;
      const icon = ICONS[name];
      if (!icon) { this.textContent = ''; return; }
      this.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" class="ionicon" viewBox="' + icon[0] + '" focusable="false" aria-hidden="true">' + icon[1] + '</svg>';
      if (this.getAttribute('aria-hidden') !== 'true' && (!this.hasAttribute('aria-label') || this._autoLabel)) {
        this.setAttribute('role', 'img');
        this.setAttribute('aria-label', name.replace(/-/g, ' '));
        this._autoLabel = true;
      }
    }
  }
  if (!customElements.get('ion-icon')) customElements.define('ion-icon', IonIcon);
})();
