// Activhome Bar V2 - v0.1.4
//
// CHANGELOG v0.1.4:
// - CORRECTIF INSTALLATION: hacs.json indiquait le nom et le fichier de la carte
//   Activhome Bar (v1). Désormais : « Activhome Bar V2 » / activhome-bar-v2.js.
//   Code de la carte identique à la v0.1.3.
//
// CHANGELOG v0.1.3:
// - CORRECTIF: éditeur visuel vide avec les versions récentes de Home Assistant.
//   HA peut appeler setConfig() avant d'insérer l'éditeur dans la page : la zone de
//   dessin (shadowRoot) n'existait pas encore, le rendu échouait sans bruit et n'était
//   jamais retenté. La zone de dessin est désormais créée dès la construction.
// - CORRECTIF INSTALLATION: hacs.json enregistré sans BOM (caractère invisible en tête
//   de fichier) ; HACS refusait la mise à jour (« missing the hacs.json file »).
//
// CHANGELOG v0.1.2:
// - FIX NAVIGATION: les actions navigate délèguent désormais la navigation à Home Assistant via hass-action.
// - FIX NAVIGATION: suppression du fallback history.pushState(), afin de préserver correctement l’historique des subviews et la flèche Retour.
// - Aucun autre changement du rendu, de l’éditeur, des actions, de la visibilité ou du comportement tactile.
//
// CHANGELOG v0.1.1:
// - FIX UI: force le texte sous les icônes en blanc (#FFFFFF), indépendamment du thème.
// - Aucun autre changement du rendu, de l’éditeur, des actions ou du comportement tactile.
//
// CHANGELOG v0.2.6:
// - FIX EDITOR: le champ Nom des items utilise désormais le sélecteur texte natif Home Assistant.
// - Aucun changement du rendu, des actions, de la visibilité ou du comportement tactile.
//
// Activhome Bar - v0.2.5
//
// CHANGELOG v0.2.5:
// - ADD: prise en charge de l'action "url" via window.open().
// - Support des URL externes et des schémas d'application comme doorbird://.
//
// Activhome Bar - v0.2.4
//
// CHANGELOG v0.2.4:
// - Revert: suppression des essais de prise en charge de l'action "url".
// - Le comportement d'origine de _doAction() est restauré.
// - Les autres fonctionnalités restent inchangées.
//
// Activhome Bar - v0.1.8 (iPad WKWebView : suppression totale état visuel natif)
// Type: custom:activhome-bar-v2
//
// CHANGELOG v0.1.6:
// - OPTION: single_row (1 seule ligne) : adapte automatiquement le nombre de colonnes au nombre d’items visibles.
// - PERF: émission config-changed dé-bouncée dans l’éditeur (réduit la latence).
// - CSS: tiles shrinkables (min-width:0) + labels ellipsis robustes.
//
// CHANGELOG v0.1.5:
// - FIX UI: champ Thème "Aucun" (plus de chevauchement), valeur sentinelle __none__.
// - UI: "Barre (global)" repliable + libellés plus pédagogiques.
//
// CHANGELOG v0.1.4:
// - REMPLACEMENT: Édition de la visibilité via l'UI native HA (ha-card-conditions-editor)
//   au lieu du JSON manuel.
//
// ADD v0.1.3:
// - show_icons (global) + show_icon (per item override)
// - visibility (Lovelace-like) per item: state / and / or / not
// - dock=top default top=56 if top not explicitly set
// - Editor labels + help text blocks (UI more user-friendly)

(() => {
  const DEFAULTS = {
    style: "transparent",
    theme: "",
    accent_color: "",
    fixed: true,

    dock: "bottom",
    top: 0,

    bottom: 0,
    left: 12,
    right: 12,
    z_index: 3,

    columns: 11,
    gap: 6,

    // Layout
    single_row: false,
    icon_size: 32,
    label_size: 20,
    tile_height: 56,
    padding: 2,

    show_icons: true,

    items: [],
  };

  function fireEvent(node, type, detail = {}, options = {}) {
    const event = new CustomEvent(type, {
      bubbles: options.bubbles ?? true,
      composed: options.composed ?? true,
      cancelable: options.cancelable ?? false,
      detail,
    });
    node.dispatchEvent(event);
    return event;
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function safeNum(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function isDefined(v) {
    return v !== undefined && v !== null;
  }

  // Ensure a stable, human-friendly key order when Home Assistant serializes YAML.
  // (HA preserves insertion order; emitting a normalized object keeps `type:` at the top.)
  function normalizeConfigOrder(cfg) {
    const c = cfg || {};
    const out = {};

    // Required Lovelace key first
    if (c.type) out.type = c.type;

    // Global options (roughly in the order a user reads the YAML)
    const orderedKeys = [
      "style",
      "theme",
      "accent_color",
      "fixed",
      "dock",
      "top",
      "bottom",
      "left",
      "right",
      "z_index",
      "columns",
      "gap",
      "single_row",
      "show_icons",
      "icon_size",
      "label_size",
      "tile_height",
      "padding",
      "items",
    ];

    orderedKeys.forEach((k) => {
      if (Object.prototype.hasOwnProperty.call(c, k) && c[k] !== undefined) out[k] = c[k];
    });

    // Keep any extra keys (future-proof) at the end, without losing them.
    Object.keys(c).forEach((k) => {
      if (k === "type") return;
      if (orderedKeys.includes(k)) return;
      if (c[k] !== undefined) out[k] = c[k];
    });

    return out;
  }

  // Try to scroll the Lovelace edit dialog to a given element.
  // `scrollIntoView()` can be insufficient with nested shadow roots; this helper
  // searches for a real scrollable ancestor (dialog content) and adjusts scrollTop.
  function _findHaDialogScroller() {
    // Try to locate the Lovelace "Edit card" dialog scroll container (shadow DOM aware).
    const haRoot = document.querySelector("body > home-assistant");
    const editCard = haRoot?.shadowRoot?.querySelector("hui-dialog-edit-card");
    const editDash = haRoot?.shadowRoot?.querySelector("hui-dialog-edit-dashboard");
    const host = editCard || editDash;
    const haDialog = host?.shadowRoot?.querySelector("ha-dialog");
    const mwc = haDialog?.shadowRoot?.querySelector("mwc-dialog");
    const scroller =
      mwc?.shadowRoot?.querySelector(".mdc-dialog__content") ||
      mwc?.shadowRoot?.querySelector(".mdc-dialog__surface") ||
      haDialog;
    return scroller || null;
  }

  function scrollToInEditor(el, { topOffset = 24, behavior = "smooth" } = {}) {
    if (!el) return;

    // 1) If a known HA edit dialog scroller exists, scroll it directly (most reliable).
    const tryScrollEditDialog = () => {
      try {
        const ha = document.querySelector("body > home-assistant");
        const haRoot = ha && ha.shadowRoot;
        const dlg = haRoot && haRoot.querySelector("hui-dialog-edit-card");
        const dlgRoot = dlg && dlg.shadowRoot;
        const haDialog = dlgRoot && dlgRoot.querySelector("ha-dialog");
        const haDialogRoot = haDialog && haDialog.shadowRoot;
        const scroller =
          (haDialogRoot && haDialogRoot.querySelector(".mdc-dialog__content")) ||
          (dlgRoot && dlgRoot.querySelector(".content")) ||
          null;

        if (scroller && scroller.scrollHeight > scroller.clientHeight + 4) {
          const rEl = el.getBoundingClientRect();
          const rSc = scroller.getBoundingClientRect();
          scroller.scrollTop = Math.max(0, scroller.scrollTop + (rEl.top - rSc.top - topOffset));
          return true;
        }
      } catch (e) {
        // ignore
      }
      return false;
    };

    if (tryScrollEditDialog()) return;

    // 2) Walk up through regular DOM + shadow hosts to find a scroll container.
    const isScrollable = (node) => {
      if (!(node instanceof HTMLElement)) return false;
      const cs = getComputedStyle(node);
      const oy = cs.overflowY;
      const ox = cs.overflowX;
      return (
        (oy === "auto" || oy === "scroll" || ox === "auto" || ox === "scroll") &&
        node.scrollHeight > node.clientHeight + 4
      );
    };

    let n = el;
    for (let i = 0; i < 80 && n; i++) {
      if (n instanceof HTMLElement && isScrollable(n)) break;
      const root = n.getRootNode && n.getRootNode();
      n = n.parentNode || (root && root.host) || null;
    }

    if (n instanceof HTMLElement && isScrollable(n)) {
      const rEl = el.getBoundingClientRect();
      const rSc = n.getBoundingClientRect();
      n.scrollTop = Math.max(0, n.scrollTop + (rEl.top - rSc.top - topOffset));
      return;
    }

    // 3) Last resort: native scrollIntoView (works sometimes, but not always inside HA dialogs).
    try {
      el.scrollIntoView({ behavior, block: "start", inline: "nearest" });
    } catch (e) {
      el.scrollIntoView();
    }
  }

  // --- Optional Home Assistant theme support -------------------------------
  function _getThemeVars(hass, themeName) {
    const themes = hass?.themes?.themes;
    if (!themes || !themeName) return null;
    const theme = themes[themeName];
    if (!theme) return null;

    if (theme.modes && (theme.modes.light || theme.modes.dark)) {
      const modeKey = hass.themes?.darkMode ? "dark" : "light";
      return theme.modes[modeKey] || theme.modes.light || theme.modes.dark || null;
    }
    return theme;
  }

  function _clearTheme(el, prevVars) {
    if (!el || !prevVars) return;
    Object.keys(prevVars).forEach((k) => {
      const cssVar = k.startsWith("--") ? k : `--${k}`;
      el.style.removeProperty(cssVar);
    });
  }

  function _applyTheme(el, hass, themeName, prevVars) {
    const vars = _getThemeVars(hass, themeName);
    if (!vars) return null;

    _clearTheme(el, prevVars);
    Object.entries(vars).forEach(([key, val]) => {
      const cssVar = key.startsWith("--") ? key : `--${key}`;
      el.style.setProperty(cssVar, String(val));
    });
    return vars;
  }
  // -------------------------------------------------------------------------

  function stylePresetCss(styleName) {
    const s = (styleName || "transparent").toLowerCase();
    switch (s) {
      case "activhome":
        return `
          ha-card {
            background-color: rgba(0,0,0,0.40);
            border: 1px solid rgba(255,255,255,0.15);
            border-radius: 16px;
            box-shadow: none;
          }`;
      case "glass":
        return `
          ha-card{
            background: rgba(255,255,255,0.10);
            border-radius: 16px;
            box-shadow: none;
            backdrop-filter: blur(10px);
            -webkit-backdrop-filter: blur(10px);
          }`;
      case "dark_glass":
        return `
          ha-card{
            border-radius: 16px;
            background: rgba(15, 15, 15, 0.55);
            box-shadow: 0 8px 20px rgba(0, 0, 0, 0.45);
            backdrop-filter: blur(8px);
            -webkit-backdrop-filter: blur(8px);
            border: 1px solid rgba(255, 255, 255, 0.12);
          }`;
      case "minimal_matte":
        return `
          ha-card{
            border-radius: 0px;

            /* Fallback (si color-mix indispo) */
            background: rgba(15, 15, 15, 0.55);

            /* Fond basé sur l'accent, transparence EXACTE = 0.55 */
            background: color-mix(in srgb, var(--ah-accent-color, rgb(15,15,15)) 55%, transparent);

            box-shadow: 0 4px 6px rgba(0, 0, 0, 0.45);
            padding: 2px 4px !important;
            backdrop-filter: blur(8px);
            -webkit-backdrop-filter: blur(8px);
            border: none;
          }`;
      case "solid":
        return `
          ha-card{
            background: var(--card-background-color, rgba(0,0,0,0.2));
            border-radius: 16px;
            box-shadow: none;
          }`;
      case "neon_pulse":
        return `
          ha-card {
            border-radius: 16px;
            background: rgba(10, 10, 10, 0.45);
            border: 1px solid rgba(255, 0, 180, 0.4);
            box-shadow:
              0 0 12px rgba(255, 0, 180, 0.5),
              0 0 24px rgba(255, 0, 180, 0.3),
              0 8px 20px rgba(0, 0, 0, 0.4);
            animation: ah_neon_pulse 12s linear infinite;
            transition: box-shadow 0.4s ease, border-color 0.4s ease, background 0.4s ease;
            will-change: box-shadow, border-color;
          }
          @keyframes ah_neon_pulse {
            0% { border-color: rgba(255, 0, 180, 0.5); box-shadow: 0 0 12px rgba(255, 0, 180, 0.6), 0 0 24px rgba(255, 0, 180, 0.35), 0 8px 20px rgba(0, 0, 0, 0.4); }
            25% { border-color: rgba(0, 180, 255, 0.5); box-shadow: 0 0 12px rgba(0, 180, 255, 0.6), 0 0 24px rgba(0, 180, 255, 0.35), 0 8px 20px rgba(0, 0, 0, 0.4); }
            50% { border-color: rgba(0, 255, 120, 0.5); box-shadow: 0 0 12px rgba(0, 255, 120, 0.6), 0 0 24px rgba(0, 255, 120, 0.35), 0 8px 20px rgba(0, 0, 0, 0.4); }
            75% { border-color: rgba(255, 140, 0, 0.5); box-shadow: 0 0 12px rgba(255, 140, 0, 0.6), 0 0 24px rgba(255, 140, 0, 0.35), 0 8px 20px rgba(0, 0, 0, 0.4); }
            100% { border-color: rgba(255, 0, 180, 0.5); box-shadow: 0 0 12px rgba(255, 0, 180, 0.6), 0 0 24px rgba(255, 0, 180, 0.35), 0 8px 20px rgba(0,  0, 0, 0.4); }
          }`;
      case "neon_glow":
        return `
          ha-card{
            --ah-accent: var(--ah-accent-color, var(--primary-color, #00ffff));
            border-radius: 16px;
            background: rgba(10, 10, 10, 0.45);
            border: 1px solid color-mix(in oklab, var(--ah-accent) 55%, transparent);
            box-shadow: 0 0 10px color-mix(in oklab, var(--ah-accent) 55%, transparent), 0 0 20px color-mix(in oklab, var(--ah-accent) 35%, transparent), 0 8px 20px rgba(0, 0, 0, 0.4);
            transition: box-shadow 0.3s ease;
          }
          ha-card:hover{
            box-shadow: 0 0 14px color-mix(in oklab, var(--ah-accent) 70%, transparent), 0 0 26px color-mix(in oklab, var(--ah-accent) 45%, transparent), 0 10px 24px rgba(0, 0, 0, 0.45);
          }`;
      case "primary_breathe":
        return `
          ha-card{
            --ah-accent: var(--ah-accent-color, var(--primary-color));
            border-radius: 16px;
            background: linear-gradient(120deg, color-mix(in oklab, var(--ah-accent) 20%, rgba(12,12,12,0.55)), rgba(12,12,12,0.55));
            border: 1px solid color-mix(in oklab, var(--ah-accent) 60%, transparent);
            box-shadow: 0 0 10px color-mix(in oklab, var(--ah-accent) 40%, transparent), 0 8px 20px rgba(0, 0, 0, 0.40);
            transition: box-shadow 0.25s ease, border-color 0.25s ease, background 0.25s ease;
            animation: ah_breathe 5.5s ease-in-out infinite;
            will-change: transform, box-shadow;
            transform: translateZ(0);
          }
          @keyframes ah_breathe {
            0% { transform: translateZ(0) scale(1.00); }
            50% { transform: translateZ(0) scale(1.01); }
            100% { transform: translateZ(0) scale(1.00); }
          }`;
      case "primary_tint":
        return `
          ha-card{
            --ah-accent: var(--ah-accent-color, var(--primary-color));
            border-radius: 16px;
            background: linear-gradient(120deg, color-mix(in oklab, var(--ah-accent) 18%, rgba(12,12,12,0.55)), rgba(12,12,12,0.55));
            border: 1px solid color-mix(in oklab, var(--ah-accent) 65%, transparent);
            box-shadow: 0 0 12px color-mix(in oklab, var(--ah-accent) 45%, transparent), 0 8px 20px rgba(0, 0, 0, 0.40);
            transition: box-shadow 0.25s ease, border-color 0.25s ease, background 0.25s ease;
          }
          ha-card:hover{
            box-shadow: 0 0 16px color-mix(in oklab, var(--ah-accent) 60%, transparent), 0 10px 24px rgba(0, 0, 0, 0.42);
            border-color: color-mix(in oklab, var(--ah-accent) 80%, transparent);
          }`;
      case "transparent":
      default:
        return `
          ha-card{
            background: rgba(0,0,0,0);
            border: none;
            box-shadow: none;
          }`;
    }
  }

  function detectEditMode(hostEl) {
    if (document?.body?.classList?.contains("edit-mode")) return true;
    const haRoot = document.querySelector("body > home-assistant");
    const inEditDashboardMode = hostEl?.parentElement?.closest("hui-card-edit-mode") != null;
    const inEditCardMode = !!haRoot?.shadowRoot
      ?.querySelector("hui-dialog-edit-card")
      ?.shadowRoot?.querySelector("ha-dialog");
    const inPreviewMode = hostEl?.parentElement?.closest(".card > .preview") != null;
    return !!(inEditDashboardMode || inEditCardMode || inPreviewMode);
  }

  // ---------------- Visibility Logic ----------------
  function evalVisibilityRule(hass, rule) {
    if (!rule) return true;
    const cond = String(rule.condition || "").toLowerCase();

    if (cond === "state") {
      const ent = rule.entity;
      if (!ent) return false;
      const st = hass?.states?.[ent]?.state;
      if (Array.isArray(rule.state)) return rule.state.includes(st);
      if (typeof rule.state === "string") return st === rule.state;
      return false;
    }

    if (cond === "numeric_state") {
      const ent = rule.entity;
      if (!ent) return false;
      const stObj = hass?.states?.[ent];
      if (!stObj) return false;
      const val = parseFloat(stObj.state);
      if (isNaN(val)) return false;

      if (rule.above !== undefined && val <= rule.above) return false;
      if (rule.below !== undefined && val >= rule.below) return false;
      return true;
    }

    if (cond === "user") {
      const users = rule.users;
      const curr = hass?.user?.id;
      if (!users || !curr) return false;
      return users.includes(curr);
    }

    if (cond === "screen") {
      const media = rule.media_query;
      if (!media) return true;
      return window.matchMedia(media).matches;
    }

    if (cond === "and") {
      const list = Array.isArray(rule.conditions) ? rule.conditions : [];
      return list.every((r) => evalVisibilityRule(hass, r));
    }
    if (cond === "or") {
      const list = Array.isArray(rule.conditions) ? rule.conditions : [];
      return list.some((r) => evalVisibilityRule(hass, r));
    }
    if (cond === "not") {
      const list = Array.isArray(rule.conditions) ? rule.conditions : [];
      return !list.some((r) => evalVisibilityRule(hass, r));
    }

    return true;
  }

  function evalItemVisible(hass, item) {
    const vis = item?.visibility;
    if (!vis) return true;
    if (Array.isArray(vis)) return vis.every((r) => evalVisibilityRule(hass, r));
    if (typeof vis === "object") return evalVisibilityRule(hass, vis);
    return true;
  }
  // ------------------------------------------------------------

  class ActivhomeBar extends HTMLElement {
    set hass(hass) {
      this._hass = hass;

      // Home Assistant appelle set hass très souvent.
      // On évite de reconstruire tout le DOM à chaque changement d'état.
      // On ne re-render que si la visibilité des items change.
      const newFingerprint = (this._config?.items || [])
        .map((it) => evalItemVisible(hass, it) ? "1" : "0")
        .join("");

      if (newFingerprint !== this._visibilityFingerprint) {
        this._visibilityFingerprint = newFingerprint;
        this._render();
      }
    }

    setConfig(config) {
      this._config = { ...DEFAULTS, ...(config || {}) };
      if (!Array.isArray(this._config.items)) this._config.items = [];

      // Force le rendu initial après changement de configuration.
      this._visibilityFingerprint = null;
      this._render();
    }

    getCardSize() { return 1; }

    connectedCallback() {
      if (!this.shadowRoot) this.attachShadow({ mode: "open" });

      // Force le rendu initial à l'attachement.
      this._visibilityFingerprint = null;
      this._render();
    }

    _doAction(item) {
      const hass = this._hass;
      if (!hass || !item) return;

      const tap = item.tap_action;

      if (tap && typeof tap === "object") {
        const act = { ...tap };

        const fallbackEntity = item.entity || act.entity || act.entity_id;
        if (fallbackEntity && !act.entity && !act.entity_id && !act.target) {
          act.entity = fallbackEntity;
        }

        const a = String(act.action || "more-info").toLowerCase();

        if (a === "url") {
          const url = String(
            act.url_path ||
            act.url ||
            ""
          ).trim();

          if (!url) return;

          window.open(url);
          return;
        }

        try {
          if (typeof hass.callAction === "function") {
            hass.callAction(act);
            return;
          }
        } catch (e) {}

        if (a === "navigate") {
          const path = String(act.navigation_path || act.navigationPath || "").trim();
          if (!path) return;
          fireEvent(this, "hass-action", { config: item, action: "tap" });
          return;
        }

        if (a === "more-info") {
          const ent = act.entity || act.entity_id || item.entity;
          if (!ent) return;
          fireEvent(this, "hass-more-info", { entityId: ent });
          return;
        }

        if (a === "toggle") {
          const ent = act.entity || act.entity_id || item.entity;
          if (!ent) return;
          hass.callService("homeassistant", "toggle", { entity_id: ent });
          return;
        }

        if (a === "call-service" || a === "perform-action") {
          const svc = String(act.service || act.perform_action || "").trim();
          if (!svc.includes(".")) return;
          const [domain, service] = svc.split(".");
          const sd = (act.service_data && typeof act.service_data === "object") ? act.service_data : {};
          const target = act.target && typeof act.target === "object" ? act.target : {};
          const payload = { ...sd, ...target };
          hass.callService(domain, service, payload);
          return;
        }

        try {
          fireEvent(this, "hass-action", { config: act });
          return;
        } catch (e) {
          return;
        }
      }

      const action = String(tap || "more-info").toLowerCase();

      if (action === "navigate") {
        const path = String(item.navigation_path || "").trim();
        if (!path) return;
        fireEvent(this, "hass-action", { config: item, action: "tap" });
        return;
      }
      if (action === "more-info") {
        if (!item.entity) return;
        fireEvent(this, "hass-more-info", { entityId: item.entity });
        return;
      }
      if (action === "call-service") {
        const svc = String(item.service || "").trim();
        if (!svc.includes(".")) return;
        const [domain, service] = svc.split(".");
        hass.callService(domain, service, item.service_data || {});
        return;
      }
      if (action === "toggle") {
        if (!item.entity) return;
        hass.callService("homeassistant", "toggle", { entity_id: item.entity });
        return;
      }
      if (item.entity) fireEvent(this, "hass-more-info", { entityId: item.entity });
    }

    _render() {
      if (!this.shadowRoot || !this._config) return;
      const hass = this._hass;
      const cfg = this._config;
      const editMode = detectEditMode(this);
      const fixed = !!cfg.fixed && !editMode;
      const dock = String(cfg.dock || "bottom").toLowerCase() === "top" ? "top" : "bottom";
      const themeName = String(cfg.theme || "").trim();
      const presetCss = stylePresetCss(cfg.style);

      // Filter visible items (MUST be before single_row columns computation)
      const renderedItems = (cfg.items || []).filter((it) => evalItemVisible(hass, it));

      const columnsCfg = Math.max(1, Math.floor(safeNum(cfg.columns, 11)));
      // single_row: garantit 1 seule ligne en adaptant automatiquement le nombre de colonnes
      // au nombre d’items visibles (comme ton ancien grid mod-card).
      const columns = cfg.single_row ? Math.max(1, renderedItems.length) : columnsCfg;

      const gap = Math.max(0, safeNum(cfg.gap, 6));
      const iconSize = Math.max(16, safeNum(cfg.icon_size, 32));
      const labelSize = Math.max(10, safeNum(cfg.label_size, 20));
      const tileHeight = Math.max(40, safeNum(cfg.tile_height, 56));
      const padding = Math.max(0, safeNum(cfg.padding, 2));

      const left = Math.max(0, safeNum(cfg.left, 12));
      const right = Math.max(0, safeNum(cfg.right, 12));

      const topExplicit = Object.prototype.hasOwnProperty.call(cfg, "top");
      const top = Math.max(0, safeNum(cfg.top, dock === "top" && !topExplicit ? 56 : 0));
      const bottom = Math.max(0, safeNum(cfg.bottom, 0));
      const zIndex = Math.max(0, safeNum(cfg.z_index, 3));
      const showIconsGlobal = cfg.show_icons !== false;

      this.shadowRoot.innerHTML = `
        <style>
          :host{ display:block; }
          .wrap.fixed{
            position: fixed;
            left: ${left}px;
            right: ${right}px;
            ${dock === "top" ? `top: ${top}px;` : `bottom: ${bottom}px;`}
            z-index: ${zIndex};
            pointer-events: none;
          }
          .wrap.fixed > ha-card{ pointer-events: auto; }
          .wrap.edit{ position: relative; pointer-events: auto; }

          ha-card{
            padding: ${padding}px !important;
            border: none;
            box-shadow: none;
            color: var(--primary-text-color);
          }
          ${presetCss}

          .grid{
            display:grid;
            grid-template-columns: repeat(${columns}, minmax(0, 1fr));
            gap: ${gap}px;
            align-items: center;
          }
          .tile{
            height: ${tileHeight}px;
            display:flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 4px;
            background: transparent;
            border: none;
            padding: 2px 4px;
            margin: 0;
            border-radius: 12px;
            cursor: pointer;
            min-width: 0;
            color: var(--primary-text-color);

            font: inherit;
            /* Coupe TOUT état natif WebKit/WKWebView */
            -webkit-tap-highlight-color: transparent;
            -webkit-touch-callout: none;
            -webkit-user-select: none;
            user-select: none;
            touch-action: manipulation;
            outline: none;
            /* Pas de :hover, pas de :active en CSS — géré en JS uniquement */
          }

          /* Supprime tout état focus natif */
          .tile:focus,
          .tile:focus-visible,
          .tile:focus-within,
          .tile:active,
          .tile:hover {
            outline: none !important;
            box-shadow: none !important;
            background: transparent !important;
          }

          /* Hover uniquement sur vrai pointeur souris */
          @media (hover: hover) and (pointer: fine) {
            .tile:hover { background: rgba(255,255,255,0.10) !important; }
          }

          .ico{ --mdc-icon-size: ${iconSize}px; }
          .lbl{
            color: #FFFFFF;
            font-size: ${labelSize}px;
            font-weight: var(--ha-font-weight-normal, var(--paper-font-body1_-_font-weight, 500));
            line-height: 1.1;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            min-width: 0;
            max-width: 100%;
          }
          .tile.noIcon{ gap: 2px; }
        </style>

        <div class="wrap ${fixed ? "fixed" : "edit"}">
          <ha-card>
            <div class="grid">
              ${renderedItems
                .map((it, idx) => {
                  const name = escapeHtml(it.name || "");
                  const icon = String(it.icon || "").trim();
                  const iconColor = String(it.icon_color || "").trim();
                  const showIconItem = isDefined(it.show_icon) ? !!it.show_icon : showIconsGlobal;
                  const hasIcon = showIconItem && !!icon;
                  const iconStyle = iconColor ? ` style="color:${escapeHtml(iconColor)};"` : "";
                  return `
                    <div class="tile ${hasIcon ? "" : "noIcon"}" role="button" tabindex="0" data-idx="${idx}" aria-label="${name}">
                      ${hasIcon ? `<ha-icon class="ico" icon="${escapeHtml(icon)}"${iconStyle}></ha-icon>` : ``}
                      <div class="lbl">${name}</div>
                    </div>
                  `;
                })
                .join("")}
            </div>
          </ha-card>
        </div>
      `;

      const cardEl = this.shadowRoot.querySelector("ha-card");
      if (cardEl) {
        if (themeName) {
          this._appliedThemeVars = _applyTheme(cardEl, hass, themeName, this._appliedThemeVars);
        } else if (this._appliedThemeVars) {
          _clearTheme(cardEl, this._appliedThemeVars);
          this._appliedThemeVars = null;
        }
        const acc = String(cfg.accent_color || "").trim();
        if (acc) cardEl.style.setProperty("--ah-accent-color", acc);
        else cardEl.style.removeProperty("--ah-accent-color");
      }

      const btns = this.shadowRoot.querySelectorAll(".tile");
      btns.forEach((btn) => {

        btn.addEventListener("pointerdown", () => {
          // Flash visuel immédiat — 100% JS, aucun état CSS natif impliqué
          btn.style.setProperty("background", "rgba(255,255,255,0.16)", "important");
        });

        const clearPress = () => {
          btn.style.removeProperty("background");
        };

        btn.addEventListener("pointerup", (ev) => {
          ev.stopPropagation();
          clearPress();

          const idx = Number(btn.getAttribute("data-idx"));
          const item = renderedItems[idx];
          this._doAction(item);

          // Sécurité : WKWebView peut remettre un état après l'action
          setTimeout(clearPress, 50);
          setTimeout(clearPress, 150);
        });

        btn.addEventListener("pointercancel", clearPress);
        btn.addEventListener("pointerleave", clearPress);

        // Accessibilité clavier
        btn.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter" || ev.key === " ") {
            ev.preventDefault();
            const idx = Number(btn.getAttribute("data-idx"));
            const item = renderedItems[idx];
            this._doAction(item);
          }
        });
      });
    }

    static getConfigElement() {
      return document.createElement("activhome-bar-v2-editor");
    }

    static getStubConfig() {
      return {
        type: "custom:activhome-bar-v2",
        style: "transparent",
        items: [
          { name: "Accueil", icon: "mdi:home", tap_action: "navigate", navigation_path: "/" },
          { name: "Exemple", icon: "mdi:star", entity: "light.example", tap_action: "more-info" },
        ],
      };
    }
  }

  // -------------------------- Editor V2 (single-item UI) ----------------------------
  class ActivhomeBarEditor extends HTMLElement {
    constructor() {
      super();
      // v0.1.3 : zone de dessin créée tout de suite, quel que soit l'ordre d'appel de HA
      this.attachShadow({ mode: "open" });
    }

    set hass(hass) {
      this._hass = hass;
      if (this._globalFieldsEl) this._buildGlobalFields();
      const condEditors = this.shadowRoot ? this.shadowRoot.querySelectorAll("ha-card-conditions-editor") : [];
      condEditors.forEach(ed => ed.hass = hass);
    }

    setConfig(config) {
      this._config = { ...DEFAULTS, ...(config || {}) };
      if (!Array.isArray(this._config.items)) this._config.items = [];
      if (this._selectedIndex == null) this._selectedIndex = 0;
      this._selectedIndex = Math.max(0, Math.min(this._selectedIndex, Math.max(0, this._config.items.length - 1)));
      this._ensureRendered();
      this._syncAll();
    }

    connectedCallback() {
      if (!this.shadowRoot) this.attachShadow({ mode: "open" });
      this._ensureRendered();
      this._syncAll();
    }

    _emitConfigChanged() {
      if (this._emitTimer) window.clearTimeout(this._emitTimer);
      this._emitTimer = window.setTimeout(() => {
        this._emitTimer = null;
        fireEvent(this, "config-changed", { config: normalizeConfigOrder(this._config) });
      }, 60);
    }

    _ensureRendered() {
      if (this._rendered) return;
      if (!this.shadowRoot) this.attachShadow({ mode: "open" });
      this._rendered = true;
      this.shadowRoot.innerHTML = `
        <style>
          .wrap{ display:grid; gap:12px; max-width:100%; min-width:0; }
          .box{ padding:10px; border-radius:12px; border:1px solid rgba(255,255,255,0.10); background:rgba(0,0,0,0.02); max-width:100%; min-width:0; }
          .row{ display:flex; align-items:center; justify-content:space-between; gap:10px; }
          .title{ font-weight:600; }
          .hint{ opacity:.85; font-size:12px; line-height:1.35; }
          .mini{ font-size:12px; opacity:.8; }
          button{ padding:6px 10px; border-radius:10px; border:1px solid rgba(255,255,255,0.18); background:rgba(0,0,0,0.10); cursor:pointer; min-width:0; }
          button:hover{ background:rgba(255,255,255,0.08); }
          button:disabled{ opacity:.35; cursor:default; }
          .danger{ border-color:rgba(255,0,0,0.30); }
          details > summary{ list-style:none; }
          details > summary::-webkit-details-marker{ display:none; }
          .fields{ display:grid; gap:10px; }
          .field{ display:grid; gap:4px; min-width:0; }
          .field-label{ font-size:13px; opacity:.95; }
          .field-help{ font-size:12px; opacity:.75; line-height:1.35; }
          ha-selector, ha-textfield, ha-entity-picker{ width:100%; min-width:0; }
          ha-card-conditions-editor{ display:block; margin-top:8px; }

          .item-nav-shell{ display:flex; align-items:center; gap:6px; margin-top:10px; }
          .item-nav{ display:flex; gap:6px; overflow-x:auto; flex:1; padding:2px 0; scrollbar-width:thin; }
          .item-tab{ min-width:34px; height:34px; padding:0 10px; border-radius:10px; }
          .item-tab.active{ background:var(--primary-color, #03a9f4); color:var(--text-primary-color, #fff); border-color:transparent; }
          .item-card{ margin-top:10px; }
          .item-header{ display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:10px; }
          .item-actions{ display:flex; align-items:center; justify-content:center; gap:8px; margin:8px 0 14px; }
          .icon-btn{ width:40px; height:36px; display:inline-flex; align-items:center; justify-content:center; padding:0; }
          .icon-btn ha-icon{ --mdc-icon-size:20px; }
        </style>
        <div class="wrap">
          <details class="box">
            <summary class="row" style="cursor:pointer;">
              <div class="title">Barre (global)</div>
              <div class="mini"><span id="barToggleLabel">Ouvrir</span></div>
            </summary>
            <div style="margin-top:10px;">
              <div id="globalFields" class="fields"></div>
              <div class="hint" style="margin-top:10px;">
                <div><b>Fixer la barre</b> : barre “collée à l’écran” (position fixe). Désactivée automatiquement quand tu édites le dashboard.</div>
                <div><b>Dock</b> : place la barre en haut ou en bas.</div>
                <div><b>Marges</b> : distance aux bords de l’écran.</div>
                <div><b>Priorité</b> : z-index = au-dessus / en dessous des autres éléments.</div>
              </div>
            </div>
          </details>

          <div class="box">
            <div class="row">
              <div class="title">Items</div>
              <button id="addBtn" type="button">+ Ajouter</button>
            </div>
            <div id="itemNav"></div>
            <div id="itemEditor"></div>
          </div>
        </div>`;

      this._globalFieldsEl = this.shadowRoot.getElementById("globalFields");
      const barDetails = this.shadowRoot.querySelector("details.box");
      const barToggleLabel = this.shadowRoot.getElementById("barToggleLabel");
      const syncBarToggleLabel = () => {
        if (!barToggleLabel || !barDetails) return;
        barToggleLabel.textContent = barDetails.open ? "Fermer" : "Ouvrir";
      };
      if (barDetails) {
        barDetails.addEventListener("toggle", syncBarToggleLabel);
        syncBarToggleLabel();
      }

      this.shadowRoot.getElementById("addBtn").addEventListener("click", () => {
        const items = Array.isArray(this._config.items) ? [...this._config.items] : [];
        items.push({ name: "Nouveau", icon: "", tap_action: "more-info", entity: "" });
        this._selectedIndex = items.length - 1;
        this._config = { ...this._config, items };
        this._renderItems();
        this._emitConfigChanged();
      });
    }

    _getThemeOptions() {
      const themeNames = Object.keys(this._hass?.themes?.themes || {}).sort((a, b) => a.localeCompare(b));
      return [{ label: "Aucun", value: "__none__" }].concat(themeNames.map((t) => ({ label: t, value: t })));
    }

    _buildGlobalFields() {
      if (!this._globalFieldsEl || !this._config) return;
      this._globalFieldsEl.innerHTML = "";
      const defs = [
        { key:"style", label:"Style visuel", selector:{ select:{ options:[
          {label:"Transparent",value:"transparent"},{label:"Activhome",value:"activhome"},{label:"Glass",value:"glass"},{label:"Dark glass",value:"dark_glass"},{label:"Minimal Matte",value:"minimal_matte"},{label:"Solid",value:"solid"},{label:"Neon Pulse",value:"neon_pulse"},{label:"Neon Glow",value:"neon_glow"},{label:"Primary + Breathe",value:"primary_breathe"},{label:"Primary Tint",value:"primary_tint"}], mode:"dropdown"}}, help:"Habillage visuel de la barre.", get:()=>this._config.style ?? "transparent", set:(v)=>({style:v||"transparent"}) },
        { key:"theme", label:"Thème (optionnel)", selector:{select:{options:this._getThemeOptions(),mode:"dropdown"}}, help:"Applique un thème Home Assistant au composant.", get:()=>this._config.theme ? this._config.theme : "__none__", set:(v)=>(v==="__none__"||v===""?{theme:undefined}:{theme:v}) },
        { key:"accent_color", label:"Couleur d’accent (optionnel)", selector:{text:{}}, help:"Couleur principale utilisée par certains styles.", get:()=>this._config.accent_color ?? "", set:(v)=>({accent_color:(v||"").trim()||undefined}) },
        { key:"dock", label:"Position (haut / bas)", selector:{select:{mode:"dropdown",options:[{label:"Bas",value:"bottom"},{label:"Haut",value:"top"}]}}, help:"Place la barre en bas ou en haut de l’écran.", get:()=>this._config.dock ?? "bottom", set:(v)=>({dock:v==="top"?"top":"bottom"}) },
        { key:"fixed", label:"Fixer la barre à l’écran", selector:{boolean:{}}, help:"La barre reste visible en position fixe.", get:()=>this._config.fixed ?? true, set:(v)=>({fixed:!!v}) },
        { key:"columns", label:"Nombre de tuiles (colonnes)", selector:{number:{min:1,max:20,mode:"box"}}, help:"Largeur de la grille.", get:()=>this._config.columns ?? 11, set:(v)=>({columns:safeNum(v,11)}) },
        { key:"single_row", label:"Forcer une seule ligne (auto)", selector:{boolean:{}}, help:"Adapte automatiquement le nombre de colonnes.", get:()=>!!this._config.single_row, set:(v)=>({single_row:!!v}) },
        { key:"gap", label:"Espace entre tuiles (px)", selector:{number:{min:0,max:24,mode:"box"}}, help:"Distance entre chaque tuile.", get:()=>this._config.gap ?? 6, set:(v)=>({gap:safeNum(v,6)}) },
        { key:"left", label:"Marge gauche (px)", selector:{number:{min:0,max:80,mode:"box"}}, help:"Décale la barre depuis le bord gauche.", get:()=>this._config.left ?? 12, set:(v)=>({left:safeNum(v,12)}) },
        { key:"right", label:"Marge droite (px)", selector:{number:{min:0,max:80,mode:"box"}}, help:"Décale la barre depuis le bord droit.", get:()=>this._config.right ?? 12, set:(v)=>({right:safeNum(v,12)}) },
        { key:"top", label:"Marge haut (px)", selector:{number:{min:0,max:120,mode:"box"}}, help:"Décale la barre depuis le haut.", get:()=>this._config.top ?? 0, set:(v)=>({top:safeNum(v,0)}) },
        { key:"bottom", label:"Marge bas (px)", selector:{number:{min:0,max:120,mode:"box"}}, help:"Décale la barre depuis le bas.", get:()=>this._config.bottom ?? 0, set:(v)=>({bottom:safeNum(v,0)}) },
        { key:"z_index", label:"Priorité d’affichage (z-index)", selector:{number:{min:0,max:999,mode:"box"}}, help:"Plus c’est haut, plus la barre passe au-dessus.", get:()=>this._config.z_index ?? 3, set:(v)=>({z_index:safeNum(v,3)}) },
        { key:"show_icons", label:"Afficher les icônes (global)", selector:{boolean:{}}, help:"Active/désactive l’affichage des icônes.", get:()=>this._config.show_icons !== false, set:(v)=>({show_icons:!!v}) },
        { key:"icon_size", label:"Taille des icônes (px)", selector:{number:{min:16,max:64,mode:"box"}}, help:"Taille des icônes.", get:()=>this._config.icon_size ?? 32, set:(v)=>({icon_size:safeNum(v,32)}) },
        { key:"label_size", label:"Taille du texte (px)", selector:{number:{min:10,max:28,mode:"box"}}, help:"Taille du label sous l’icône.", get:()=>this._config.label_size ?? 20, set:(v)=>({label_size:safeNum(v,20)}) },
        { key:"tile_height", label:"Hauteur des tuiles (px)", selector:{number:{min:40,max:90,mode:"box"}}, help:"Hauteur totale de chaque tuile.", get:()=>this._config.tile_height ?? 56, set:(v)=>({tile_height:safeNum(v,56)}) },
        { key:"padding", label:"Marge interne (padding) (px)", selector:{number:{min:0,max:20,mode:"box"}}, help:"Padding interne de la carte.", get:()=>this._config.padding ?? 2, set:(v)=>({padding:safeNum(v,2)}) },
      ];
      const updateConfig = (patch) => {
        const next = { ...this._config, ...patch };
        if (!next.theme) delete next.theme;
        if (!next.accent_color) delete next.accent_color;
        if (next.dock !== "top") next.dock = "bottom";
        this._config = next;
        this._emitConfigChanged();
      };
      defs.forEach((d) => {
        const field = document.createElement("div"); field.className="field";
        const label = document.createElement("div"); label.className="field-label"; label.textContent=d.label; field.appendChild(label);
        const sel = document.createElement("ha-selector"); sel.hass=this._hass; sel.selector=d.selector; sel.value=d.get();
        sel.addEventListener("value-changed", (ev)=>updateConfig(d.set(ev.detail?.value))); field.appendChild(sel);
        if (d.help) { const help=document.createElement("div"); help.className="field-help"; help.textContent=d.help; field.appendChild(help); }
        this._globalFieldsEl.appendChild(field);
      });
    }

    _syncAll() { if (!this._config) return; this._buildGlobalFields(); this._renderItems(); }

    _renderItems() {
      const nav = this.shadowRoot.getElementById("itemNav");
      const wrap = this.shadowRoot.getElementById("itemEditor");
      if (!nav || !wrap) return;
      const getItems = () => Array.isArray(this._config.items) ? this._config.items : [];
      const items = getItems();
      if (items.length === 0) {
        nav.innerHTML = "";
        wrap.innerHTML = `<div class="hint" style="margin-top:10px;">Aucun item. Utilise « + Ajouter ».</div>`;
        return;
      }
      this._selectedIndex = Math.max(0, Math.min(this._selectedIndex ?? 0, items.length - 1));
      nav.innerHTML = `<div class="item-nav-shell"><div class="item-nav"></div></div>`;
      const navRow = nav.querySelector(".item-nav");
      items.forEach((_, i) => {
        const b=document.createElement("button"); b.type="button"; b.className="item-tab"+(i===this._selectedIndex?" active":""); b.textContent=String(i+1);
        b.addEventListener("click",()=>{ this._selectedIndex=i; this._renderItems(); }); navRow.appendChild(b);
      });
      wrap.innerHTML="";
      const idx=this._selectedIndex; const item=items[idx];
      const box=document.createElement("div"); box.className="item-card";
      const header=document.createElement("div"); header.className="item-header";
      header.innerHTML=`<div><div><b>#${idx+1}</b> — <span class="itemTitle">${escapeHtml(item.name||"Item")}</span></div><div class="mini itemMeta">${escapeHtml(typeof item.tap_action==="string"?item.tap_action:(item.tap_action?.action||"action"))}${item.entity?" • "+escapeHtml(item.entity):""}</div></div>`;
      box.appendChild(header);

      const actions=document.createElement("div"); actions.className="item-actions";
      const mkBtn=(icon,title,cls="")=>{ const b=document.createElement("button"); b.type="button"; b.className="icon-btn "+cls; b.title=title; b.innerHTML=`<ha-icon icon="${icon}"></ha-icon>`; return b; };
      const leftBtn=mkBtn("mdi:arrow-left","Déplacer à gauche"); const rightBtn=mkBtn("mdi:arrow-right","Déplacer à droite");
      const dupBtn=mkBtn("mdi:content-duplicate","Dupliquer"); const delBtn=mkBtn("mdi:delete","Supprimer","danger");
      leftBtn.disabled=idx===0; rightBtn.disabled=idx===items.length-1;
      leftBtn.addEventListener("click",()=>{ if(idx===0)return; const next=[...getItems()]; [next[idx-1],next[idx]]=[next[idx],next[idx-1]]; this._selectedIndex=idx-1; this._config={...this._config,items:next}; this._renderItems(); this._emitConfigChanged(); });
      rightBtn.addEventListener("click",()=>{ const next=[...getItems()]; if(idx>=next.length-1)return; [next[idx+1],next[idx]]=[next[idx],next[idx+1]]; this._selectedIndex=idx+1; this._config={...this._config,items:next}; this._renderItems(); this._emitConfigChanged(); });
      dupBtn.addEventListener("click",()=>{ const next=[...getItems()]; const copy=JSON.parse(JSON.stringify(next[idx]||{})); next.splice(idx+1,0,copy); this._selectedIndex=idx+1; this._config={...this._config,items:next}; this._renderItems(); this._emitConfigChanged(); });
      delBtn.addEventListener("click",()=>{ const next=[...getItems()]; next.splice(idx,1); this._selectedIndex=Math.min(idx,Math.max(0,next.length-1)); this._config={...this._config,items:next}; this._renderItems(); this._emitConfigChanged(); });
      [leftBtn,rightBtn,dupBtn,delBtn].forEach(b=>actions.appendChild(b)); box.appendChild(actions);

      const content=document.createElement("div");
      const addLabel=(txt,bold=false)=>{ const l=document.createElement("div"); l.className="mini"; l.style.marginTop="10px"; if(bold) l.style.fontWeight="bold"; l.textContent=txt; content.appendChild(l); };
      addLabel("Nom",true);
      const nameField=document.createElement("ha-selector"); nameField.hass=this._hass; nameField.selector={text:{}}; nameField.value=item.name||"";
      nameField.addEventListener("value-changed",(ev)=>{ const v=ev.detail?.value??""; const next=[...getItems()]; next[idx]={...(next[idx]||{}),name:v}; this._config={...this._config,items:next}; const t=header.querySelector(".itemTitle"); if(t)t.textContent=v||"Item"; this._emitConfigChanged(); }); content.appendChild(nameField);
      addLabel("Icône (optionnel)",true);
      const iconSelector=document.createElement("ha-selector"); iconSelector.hass=this._hass; iconSelector.selector={icon:{}}; iconSelector.value=item.icon||"";
      iconSelector.addEventListener("value-changed",(ev)=>{ const next=[...getItems()]; next[idx]={...(next[idx]||{}),icon:ev.detail?.value??""}; this._config={...this._config,items:next}; this._emitConfigChanged(); }); content.appendChild(iconSelector);
      addLabel("Couleur de l’icône (optionnel — sinon couleur par défaut)");
      const colorSelector=document.createElement("ha-selector"); colorSelector.hass=this._hass; colorSelector.selector={select:{mode:"dropdown",options:[{label:"Par défaut",value:""},{label:"Blanc",value:"white"},{label:"Orange",value:"orange"},{label:"Rouge",value:"red"},{label:"Jaune",value:"yellow"},{label:"Vert",value:"lime"},{label:"Bleu",value:"deepskyblue"}]}}; colorSelector.value=item.icon_color||"";
      colorSelector.addEventListener("value-changed",(ev)=>{ const v=ev.detail?.value??""; const next=[...getItems()]; const patch={...(next[idx]||{})}; if(v)patch.icon_color=v; else delete patch.icon_color; next[idx]=patch; this._config={...this._config,items:next}; this._emitConfigChanged(); }); content.appendChild(colorSelector);
      addLabel("Entité (optionnel — utilisée aussi comme fallback pour certaines actions)");
      const entityPicker=document.createElement("ha-entity-picker"); entityPicker.hass=this._hass; entityPicker.value=item.entity||""; entityPicker.allowCustomEntity=true;
      entityPicker.addEventListener("value-changed",(ev)=>{ const v=ev.detail?.value||""; const next=[...getItems()]; next[idx]={...(next[idx]||{}),entity:v}; this._config={...this._config,items:next}; const m=header.querySelector(".itemMeta"); if(m){const ta=typeof next[idx].tap_action==="string"?next[idx].tap_action:(next[idx].tap_action?.action||"action"); m.textContent=`${ta}${v?" • "+v:""}`;} this._emitConfigChanged(); }); content.appendChild(entityPicker);
      addLabel("Action au clic (éditeur natif Home Assistant)",true);
      const selector=document.createElement("ha-selector"); selector.hass=this._hass; selector.selector={ui_action:{}}; selector.value=item.tap_action&&typeof item.tap_action==="object"?item.tap_action:{action:(item.tap_action||"more-info")};
      selector.addEventListener("value-changed",(ev)=>{ const raw=ev.detail?.value||{action:"more-info"}; const v=(raw&&typeof raw==="object")?{...raw}:raw; selector.value=v; if(typeof selector.requestUpdate==="function")selector.requestUpdate(); const next=[...getItems()]; next[idx]={...(next[idx]||{}),tap_action:v}; this._config={...this._config,items:next}; const m=header.querySelector(".itemMeta"); if(m){const ta=typeof v==="string"?v:(v.action||"action"); m.textContent=`${ta}${next[idx].entity?" • "+next[idx].entity:""}`;} this._emitConfigChanged(); }); content.appendChild(selector);

      const visDetails=document.createElement("details"); visDetails.className="box"; visDetails.style.marginTop="12px";
      const visSummary=document.createElement("summary"); visSummary.className="row"; visSummary.style.cursor="pointer"; visSummary.innerHTML=`<div class="title">Visibilité</div><div class="mini">Ouvrir / fermer</div>`; visDetails.appendChild(visSummary);
      const cond=document.createElement("ha-card-conditions-editor"); cond.hass=this._hass;
      const setCondValue=(editor,value)=>{ const raw=Array.isArray(value)?value:(value?[value]:[]); const v=raw.map(c=>(c&&typeof c==="object"?{...c}:c)); if("conditions" in editor)editor.conditions=v; if("value" in editor)editor.value=v; if(typeof editor.requestUpdate==="function")editor.requestUpdate(); Promise.resolve().then(()=>{ if(typeof editor.requestUpdate==="function")editor.requestUpdate(); }); };
      setCondValue(cond,item.visibility||[]);
      visDetails.addEventListener("toggle",()=>{ if(visDetails.open && typeof cond.requestUpdate==="function")cond.requestUpdate(); });
      cond.addEventListener("value-changed",(ev)=>{ const v=ev.detail?.value??ev.detail?.conditions??[]; const vNorm=Array.isArray(v)?v:(v?[v]:[]); const next=[...getItems()]; next[idx]={...(next[idx]||{}),visibility:vNorm}; this._config={...this._config,items:next}; this._emitConfigChanged(); setCondValue(cond,vNorm); });
      const visBody=document.createElement("div"); visBody.style.marginTop="10px"; visBody.appendChild(cond); visDetails.appendChild(visBody); content.appendChild(visDetails);
      box.appendChild(content); wrap.appendChild(box);

      requestAnimationFrame(()=>{ const active=navRow.querySelector('.item-tab.active'); if(active&&active.scrollIntoView) active.scrollIntoView({block:'nearest',inline:'nearest'}); });
    }
  }

  if (!customElements.get("activhome-bar-v2")) {
    customElements.define("activhome-bar-v2", ActivhomeBar);
  }
  if (!customElements.get("activhome-bar-v2-editor")) {
    customElements.define("activhome-bar-v2-editor", ActivhomeBarEditor);
  }

  window.customCards = window.customCards || [];
  if (!window.customCards.find((c) => c.type === "activhome-bar-v2")) {
    window.customCards.push({
      type: "activhome-bar-v2",
      name: "Activhome Bar V2 (Top/Bottom)",
      description: "Activhome Bar V2 - nouvel éditeur visuel à item unique.",
    });
  }
})();
