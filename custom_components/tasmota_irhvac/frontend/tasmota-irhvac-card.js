/** Tasmota IRHVAC thermostat with long-press mode timers. No external dependencies. */
const MODES = {
  off: ['Off', 'mdi:power'], cool: ['Cool', 'mdi:snowflake'],
  dry: ['Dry', 'mdi:water'], heat: ['Heat', 'mdi:fire'],
  heat_cool: ['Heat/Cool', 'mdi:sun-snowflake'], auto: ['Auto', 'mdi:autorenew'],
  fan_only: ['Fan', 'mdi:fan'],
};

class TasmotaIrhvacCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({mode: 'open'});
    this._cancelPress = () => {
      clearTimeout(this._pressTimer);
      this._pressTimer = null;
    };
  }

  setConfig(config) {
    if (!config.entity?.startsWith('climate.')) throw new Error('A climate entity is required');
    this._cancelPress();
    this.shadowRoot.querySelector('dialog')?.close();
    this._config = {...config};
    this._generation = (this._generation || 0) + 1;
    this._selected = null;
    this._modeKey = null;
    this._thermostat = null;
    this._build();
    if (this._hass) this.hass = this._hass;
  }

  _build() {
    this.shadowRoot.innerHTML = `
      <style>
        :host{display:block}ha-card{overflow:hidden}
        .thermostat{--ha-card-border-width:0;--ha-card-box-shadow:none}
        .modes{display:flex;justify-content:center;gap:8px;padding:4px 16px 16px;flex-wrap:wrap}
        button,input{font:inherit;color:var(--primary-text-color)}
        button{cursor:pointer;border:0;border-radius:24px;padding:12px;background:var(--secondary-background-color,#eee)}
        button:focus-visible,input:focus-visible{outline:2px solid var(--primary-color);outline-offset:3px}
        button[aria-pressed=true]{color:var(--primary-color);background:var(--primary-color-light,rgba(3,169,244,.16))}
        button:disabled{opacity:.45;cursor:default}
        .mode{min-width:48px;min-height:48px;touch-action:pan-y;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
        .status{display:block;width:calc(100% - 32px);margin:0 16px 16px;text-align:center;font-size:14px}
        .panel{box-sizing:border-box;width:min(420px,calc(100vw - 32px));max-height:calc(100dvh - 48px);margin:auto;padding:24px;border:1px solid var(--divider-color,#424246);border-radius:24px;color:var(--primary-text-color,#e3e3e3);background:color-mix(in srgb,var(--card-background-color,#1c1c1e) 94%,var(--primary-text-color,#e3e3e3) 6%);box-shadow:0 24px 80px #0008;overflow:auto}
        .panel::backdrop{background:#000a;backdrop-filter:blur(4px)}
        .heading{display:flex;align-items:center;gap:12px;margin-bottom:12px}
        .timer-icon{display:grid;place-items:center;width:44px;height:44px;border-radius:14px;background:var(--secondary-background-color,#303034);color:var(--primary-color,#03a9f4)}
        .heading .close{margin-left:auto;width:36px;height:36px;padding:0;background:transparent;font-size:20px}
        h3:focus{outline:none}
        h3{margin:0;font-size:20px;font-weight:600}p{color:var(--secondary-text-color);font-size:14px;line-height:1.5;margin:0 0 24px}
        .presets{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:24px}
        .presets button{min-height:48px;padding:10px 8px;border:1px solid transparent;border-radius:14px;font-size:15px}
        .presets button[aria-pressed=true]{border-color:var(--primary-color,#03a9f4);font-weight:600}
        .custom{display:flex;align-items:center;justify-content:space-between;gap:16px;font-size:14px;color:var(--secondary-text-color)}
        .duration-field{display:flex;align-items:center;gap:10px;border:1px solid var(--divider-color,#555);border-radius:12px;padding:0 14px;background:var(--card-background-color,#1c1c1e)}
        .duration-field span{font-size:14px;color:var(--secondary-text-color)}
        input{box-sizing:border-box;width:74px;min-height:48px;padding:10px 0;border:0;background:transparent;font-size:16px}
        .actions{display:flex;flex-direction:column-reverse;gap:10px;margin-top:24px}
        .actions button{min-height:48px;border-radius:14px;font-weight:600}
        .actions .cancel{background:transparent;color:var(--secondary-text-color)}
        .primary{background:var(--primary-color,#03a9f4);color:var(--text-primary-color,#fff)}
        .error{color:var(--error-color,#db4437);margin:12px 0 0}
        [hidden]{display:none!important}
      </style>
      <ha-card>
        <div class="thermostat"></div>
        <div class="modes" role="group" aria-label="HVAC modes. Hold a mode to run it for a set duration."></div>
        <button class="status" hidden></button>
        <dialog class="panel" aria-labelledby="timer-heading" aria-describedby="timer-description">
          <div class="heading"><span class="timer-icon"><ha-icon icon="mdi:timer-outline"></ha-icon></span><h3 id="timer-heading" tabindex="-1"></h3><button class="close" aria-label="Close timer">✕</button></div>
          <p class="description" id="timer-description"></p>
          <div class="presets" role="group" aria-label="Timer duration"></div>
          <label class="custom">Custom duration <span class="duration-field"><input aria-label="Timer duration in minutes" type="number" min="1" max="1440" step="1" value="30" required><span>min</span></span></label>
          <div class="actions"><button class="cancel">Cancel off timer</button><button class="primary start">Start timer</button></div>
          <p class="error" role="alert" hidden></p>
        </dialog>
      </ha-card>`;
    const $ = s => this.shadowRoot.querySelector(s);
    $('.close').onclick = () => this._close();
    $('.status').onclick = () => {
      const timer = this._state()?.attributes.mode_timer;
      this._open(timer?.run_mode || timer?.hvac_mode);
    };
    $('.start').onclick = () => this._start();
    $('.cancel').onclick = () => this._service('cancel_mode_timer', {});
    $('.panel').oncancel = e => {e.preventDefault(); this._close();};
    $('.panel').onkeydown = e => {
      if (e.key !== 'Tab') return;
      const controls = [...$('.panel').querySelectorAll('button:not([disabled]),input:not([disabled])')]
        .filter(el => el.getClientRects().length > 0);
      const first = controls[0], last = controls[controls.length - 1];
      const active = this.shadowRoot.activeElement;
      if ((e.shiftKey && active === first) || (!e.shiftKey && active === last)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    $('.panel').onclick = e => {
      if (e.target !== $('.panel')) return;
      const rect = e.target.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) this._close();
    };
    for (const minutes of [1, 5, 10, 15, 30, 60]) {
      const button = document.createElement('button');
      button.textContent = `${minutes} min`;
      button.onclick = () => {$('input').value = minutes; this._updatePresets();};
      $('.presets').append(button);
    }
    $('input').oninput = () => this._updatePresets();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    const state = this._state();
    const modes = (state?.attributes.hvac_modes || []).filter(mode => MODES[mode]);
    const key = JSON.stringify(modes);
    if (key !== this._modeKey) {
      this._cancelPress();
      this._modeKey = key;
      const container = this.shadowRoot.querySelector('.modes');
      container.replaceChildren(...modes.map(mode => this._modeButton(mode)));
    }
    const unavailable = !state || ['unavailable', 'unknown'].includes(state.state);
    for (const button of this.shadowRoot.querySelectorAll('.mode')) {
      button.disabled = unavailable;
      button.setAttribute('aria-pressed', String(state?.state === button.dataset.mode));
    }
    if (this._thermostat) this._thermostat.hass = hass;
    else if (!this._loading) this._loadThermostat();
    this._updateStatus();
    if (this._selected) this._updatePanel();
  }

  _state() {return this._hass?.states[this._config.entity];}

  async _loadThermostat() {
    this._loading = true;
    const generation = this._generation;
    try {
      const helpers = await window.loadCardHelpers();
      if (generation !== this._generation) return;
      const attrs = this._state()?.attributes || {};
      const features = [];
      if (attrs.fan_modes?.length) features.push({type: 'climate-fan-modes', style: 'dropdown'});
      if (attrs.swing_modes?.length) features.push({type: 'climate-swing-modes', style: 'dropdown'});
      this._thermostat = helpers.createCardElement({
        type: 'thermostat', entity: this._config.entity,
        ...(this._config.name ? {name: this._config.name} : {}), features,
      });
      this._thermostat.hass = this._hass;
      this.shadowRoot.querySelector('.thermostat').replaceChildren(this._thermostat);
    } catch (error) {
      this.shadowRoot.querySelector('.thermostat').textContent = `Unable to load thermostat: ${error.message}`;
    } finally {
      this._loading = false;
    }
  }

  _modeButton(mode) {
    const button = document.createElement('button');
    button.className = 'mode';
    button.dataset.mode = mode;
    button.setAttribute('aria-label', `${MODES[mode][0]}. Hold, right click, or Shift+Enter for a duration timer.`);
    button.title = `${MODES[mode][0]} · Hold for timer`;
    const icon = document.createElement('ha-icon');
    icon.setAttribute('icon', MODES[mode][1]);
    button.append(icon);
    let held = false;
    let origin;
    button.onpointerdown = e => {
      if (e.button !== 0 || !e.isPrimary) return;
      this._cancelPress();
      held = false;
      origin = [e.clientX, e.clientY];
      this._pressTimer = setTimeout(() => {held = true; this._open(mode);}, 550);
    };
    button.onpointermove = e => {
      if (origin && Math.hypot(e.clientX-origin[0], e.clientY-origin[1]) > 10) {
        held = true; this._cancelPress();
      }
    };
    button.onpointerup = this._cancelPress;
    button.onpointercancel = () => {held = true; this._cancelPress();};
    button.onpointerleave = this._cancelPress;
    button.oncontextmenu = e => {e.preventDefault(); held = true; this._cancelPress(); this._open(mode);};
    button.onkeydown = e => {
      if (e.shiftKey && ['Enter', ' '].includes(e.key)) {
        e.preventDefault(); held = true; this._open(mode);
      }
    };
    button.onclick = e => {
      if (held) {held = false; e.preventDefault(); return;}
      this._hass.callService('climate', 'set_hvac_mode', {entity_id: this._config.entity, hvac_mode: mode})
        .catch(error => {this._open(mode); this._error(error.message);});
    };
    return button;
  }

  _open(mode) {
    if (!MODES[mode]) return;
    this._selected = mode;
    this._error('');
    const panel = this.shadowRoot.querySelector('.panel');
    if (!panel.open) panel.showModal();
    this._updatePanel();
    this._updatePresets();
    this.shadowRoot.querySelector('h3').focus({preventScroll: true});
  }

  _close() {
    const mode = this._selected;
    this._selected = null;
    this.shadowRoot.querySelector('.panel').close();
    this.shadowRoot.querySelector(`.mode[data-mode="${mode}"]`)?.focus({preventScroll: true});
  }

  _updatePanel() {
    const $ = s => this.shadowRoot.querySelector(s);
    const label = MODES[this._selected][0];
    const activity = {cool: "cooling", dry: "drying", heat: "heating"}[this._selected] || label.toLowerCase();
    $('#timer-heading').textContent = this._selected === 'off' ? 'Turn off in…' : `${label} for…`;
    $('.description').textContent = this._selected === 'off'
      ? 'Keep the current mode, then turn off.' : `Start ${activity} now, then turn off automatically.`;
    $('.start').textContent = this._selected === 'off' ? 'Set off timer' : `Start ${activity}`;
    const service = this._hass.services?.tasmota_irhvac?.start_mode_timer;
    const available = this._state() && !['unavailable', 'unknown'].includes(this._state().state);
    $('.start').disabled = this._busy || !service || !available;
    $('.cancel').hidden = !this._state()?.attributes.mode_timer;
    $('.cancel').disabled = this._busy;
    if (!service) this._error('Install the mode timer integration update and restart Home Assistant.');
  }

  _updatePresets() {
    const minutes = Number(this.shadowRoot.querySelector('input').value);
    for (const button of this.shadowRoot.querySelectorAll('.presets button'))
      button.setAttribute('aria-pressed', String(parseInt(button.textContent) === minutes));
  }

  _updateStatus() {
    const status = this.shadowRoot.querySelector('.status');
    const timer = this._state()?.attributes.mode_timer;
    status.hidden = !timer;
    if (timer) {
      const remaining = Math.max(0, Math.ceil((Date.parse(timer.ends_at)-Date.now()) / 60000));
      status.textContent = timer.run_mode && timer.run_mode !== 'off'
        ? `${MODES[timer.run_mode]?.[0] || timer.run_mode} · off in ${remaining} min`
        : `Off in ${remaining} min · Timer`;
    }
  }

  async _start() {
    const input = this.shadowRoot.querySelector('input');
    if (!input.reportValidity()) return;
    await this._service('start_mode_timer', {hvac_mode: this._selected, minutes: Number(input.value)});
  }

  async _service(service, data) {
    if (this._busy) return;
    this._busy = true;
    this._error('');
    this._updatePanel();
    try {
      await this._hass.callService('tasmota_irhvac', service, {entity_id: this._config.entity, ...data});
      this._close();
    } catch (error) {this._error(error.message);}
    finally {this._busy = false; if (this._selected) this._updatePanel();}
  }

  _error(message) {
    const error = this.shadowRoot.querySelector('.error');
    error.textContent = message;
    error.hidden = !message;
  }

  connectedCallback() {this._tick = setInterval(() => this._updateStatus(), 15000);}
  disconnectedCallback() {clearInterval(this._tick); this._cancelPress(); this.shadowRoot.querySelector('dialog')?.close();}
  getCardSize() {return 6;}
  static getStubConfig(hass) {
    return {entity: Object.keys(hass.states).find(id => id.startsWith('climate.')) || ''};
  }
}

customElements.define('tasmota-irhvac-card', TasmotaIrhvacCard);
window.customCards = window.customCards || [];
window.customCards.push({type: 'tasmota-irhvac-card', name: 'Tasmota IRHVAC', description: 'Thermostat with long-press mode timers.'});
