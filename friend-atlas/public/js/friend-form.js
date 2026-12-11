// The add / edit friend dialog, including address lookup and placing the pin
// by hand on the map.
import { STATES } from './lib/us.js';
import { validateFriend } from './lib/validate.js';
import { addressKey, hasAnyAddress } from './lib/geocoding.js';
import { h, formatPhone } from './util.js';

const FIELDS = ['name', 'occupation', 'university', 'phone', 'street', 'city', 'state', 'zip', 'notes'];
const ADDRESS_FIELDS = ['street', 'city', 'state', 'zip'];

export class FriendForm {
  /**
   * @param opts.store    ApiStore | LocalStore
   * @param opts.mapView  MapView
   * @param opts.onSaved(friend, { isNew })
   */
  constructor(opts) {
    this.opts = opts;
    this.dialog = document.getElementById('friend-dialog');
    this.form = document.getElementById('friend-form');
    this.title = document.getElementById('friend-form-title');
    this.error = document.getElementById('friend-form-error');
    this.status = document.getElementById('location-status');
    this.saveBtn = document.getElementById('friend-save');
    this.pickBanner = document.getElementById('pick-banner');

    const stateSelect = this.form.elements.state;
    stateSelect.append(...STATES.map((s) => h('option', { value: s.code }, s.name)));

    this.form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.#save();
    });
    this.dialog.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => this.dialog.close()));
    this.form.elements.phone.addEventListener('blur', (e) => { e.target.value = formatPhone(e.target.value); });
    for (const f of ADDRESS_FIELDS) {
      this.form.elements[f].addEventListener('input', () => this.#onAddressEdited());
    }
    document.getElementById('locate-btn').addEventListener('click', () => this.#locate());
    document.getElementById('pick-btn').addEventListener('click', () => this.#pickOnMap());
    document.getElementById('pick-cancel').addEventListener('click', () => this.#endPick(null));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.pickBanner.hidden) this.#endPick(null);
    });
  }

  open(friend = null) {
    this.editing = friend;
    this.form.reset();
    this.error.textContent = '';
    this.allowNoPin = false;
    this.saveBtn.textContent = 'Save friend';
    this.title.textContent = friend ? `Edit ${friend.name}` : 'Add a friend';
    for (const f of FIELDS) this.form.elements[f].value = friend?.[f] ?? '';
    this.location = friend && Number.isFinite(friend.lat)
      ? { lat: friend.lat, lng: friend.lng, source: friend.locationSource || 'geocoded', forKey: addressKey(friend), label: '' }
      : null;
    this.#renderStatus();
    this.dialog.showModal();
    this.form.elements.name.focus();
  }

  #values() {
    const v = {};
    for (const f of FIELDS) v[f] = this.form.elements[f].value;
    return v;
  }

  #address() {
    const v = this.#values();
    return { street: v.street.trim(), city: v.city.trim(), state: v.state, zip: v.zip.trim() };
  }

  #locationIsStale() {
    // Hand-placed pins stay put; looked-up pins follow address edits.
    return this.location && this.location.source !== 'manual' && this.location.forKey !== addressKey(this.#address());
  }

  #onAddressEdited() {
    this.allowNoPin = false;
    this.saveBtn.textContent = 'Save friend';
    this.#renderStatus();
  }

  #renderStatus(message, kind) {
    const el = this.status;
    el.dataset.kind = kind || '';
    if (message) {
      el.textContent = message;
      return;
    }
    if (!this.location) {
      el.textContent = hasAnyAddress(this.#address())
        ? 'The address will be looked up when you save.'
        : 'No pin yet. Enter an address or place the pin on the map.';
    } else if (this.#locationIsStale()) {
      el.textContent = 'Address changed: it will be looked up again when you save.';
    } else if (this.location.source === 'manual') {
      el.textContent = '📍 Pin placed by hand.';
      el.dataset.kind = 'ok';
    } else {
      el.textContent = `📍 ${this.location.label || 'Pin set from the address.'}${this.location.approximate ? ' (approximate: street not found, using the city)' : ''}`;
      el.dataset.kind = this.location.approximate ? 'warn' : 'ok';
    }
  }

  async #geocode() {
    const address = this.#address();
    const result = await this.opts.store.geocode(address);
    if (!result) return null;
    this.location = {
      lat: result.lat,
      lng: result.lng,
      source: 'geocoded',
      forKey: addressKey(address),
      label: result.label,
      approximate: Boolean(result.approximate),
    };
    // Fill in what the lookup learned, without overwriting what was typed.
    const els = this.form.elements;
    if (!els.state.value && result.state) els.state.value = result.state;
    if (!els.city.value.trim() && result.city) els.city.value = result.city;
    if (!els.zip.value.trim() && /^\d{5}$/.test(result.zip)) els.zip.value = result.zip;
    this.location.forKey = addressKey(this.#address());
    return this.location;
  }

  async #locate() {
    if (!hasAnyAddress(this.#address())) {
      this.#renderStatus('Enter a street, city or ZIP code first.', 'warn');
      return;
    }
    const btn = document.getElementById('locate-btn');
    btn.disabled = true;
    this.#renderStatus('Looking up the address…');
    try {
      const prev = this.location?.source === 'manual' ? this.location : null;
      if (prev) this.location = null; // "Find address" overrides a hand-placed pin
      const hit = await this.#geocode();
      if (!hit) {
        this.location = prev;
        this.#renderStatus('Address not found. Check it, or place the pin on the map.', 'error');
      } else {
        this.#renderStatus();
      }
    } catch (err) {
      this.#renderStatus(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  }

  #pickOnMap() {
    const name = this.form.elements.name.value.trim() || 'your friend';
    document.getElementById('pick-name').textContent = name;
    this.dialog.close();
    this.pickBanner.hidden = false;
    this.opts.mapView.startPick((latlng) => this.#endPick(latlng), { center: this.location });
  }

  #endPick(latlng) {
    this.opts.mapView.stopPick();
    this.pickBanner.hidden = true;
    if (latlng) {
      this.location = { ...latlng, source: 'manual', forKey: addressKey(this.#address()), label: '' };
      this.allowNoPin = false;
      this.saveBtn.textContent = 'Save friend';
    }
    this.#renderStatus();
    this.dialog.showModal();
  }

  async #save() {
    this.error.textContent = '';
    const values = this.#values();
    const { errors } = validateFriend(values);
    if (Object.keys(errors).length) {
      const [field, msg] = Object.entries(errors)[0];
      this.error.textContent = msg;
      this.form.elements[field]?.focus();
      return;
    }

    this.saveBtn.disabled = true;
    try {
      if (this.#locationIsStale()) this.location = null;
      if (!this.location && hasAnyAddress(this.#address()) && !this.allowNoPin) {
        this.#renderStatus('Looking up the address…');
        let hit = null;
        let lookupError = null;
        try {
          hit = await this.#geocode();
        } catch (err) {
          lookupError = err;
        }
        if (!hit) {
          this.#renderStatus(
            lookupError ? lookupError.message : 'Address not found.',
            'error',
          );
          this.error.textContent = 'Check the address, place the pin on the map, or save without a pin.';
          this.allowNoPin = true;
          this.saveBtn.textContent = 'Save without pin';
          return;
        }
        this.#renderStatus();
      }

      const payload = { ...this.#values() };
      payload.phone = formatPhone(payload.phone);
      if (this.location) {
        payload.lat = this.location.lat;
        payload.lng = this.location.lng;
        payload.locationSource = this.location.source;
      } else {
        payload.lat = null;
        payload.lng = null;
      }
      const isNew = !this.editing;
      const saved = isNew
        ? await this.opts.store.create(payload)
        : await this.opts.store.update(this.editing.id, payload);
      this.dialog.close();
      this.opts.onSaved(saved, { isNew });
    } catch (err) {
      this.error.textContent = err.message || 'Could not save';
    } finally {
      this.saveBtn.disabled = false;
    }
  }
}
