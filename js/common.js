// Shared helpers for every Yayasan Sabah 60 Tahun page. Loaded after the Firebase SDK and firebase-config.js.
(function () {
    'use strict';

    const MAKYS = (window.MAKYS = window.MAKYS || {});

    // ---------- App constants ----------
    MAKYS.TOTAL_SLOTS = 300;          // prize slots / ticket grid size
    MAKYS.SLOTS_PER_PAGE = 25;        // prize display page size
    MAKYS.DEFAULTS = {
        slotSeconds: 5, slotMin: 3, slotMax: 15,
        cardFontSize: 71,
        winnerFontSize: 32, prizeNameFontSize: 14
    };
    // Lucky-number counter to claim the prize at, by prize number (inclusive ranges).
    MAKYS.COUNTER_RANGES = [
        { from: 1, to: 50, counter: 1 },
        { from: 51, to: 100, counter: 2 },
        { from: 101, to: 150, counter: 3 },
        { from: 151, to: 200, counter: 4 }
    ];

    // ---------- Firebase ----------
    firebase.initializeApp(window.MAKYS_FIREBASE_CONFIG);
    MAKYS.db = firebase.database();

    // Ref to drawResults, or to drawResults/<path>.
    MAKYS.ref = function (path) {
        return MAKYS.db.ref(path ? 'drawResults/' + path : 'drawResults');
    };

    // Firebase stores arrays as objects when keys are sparse, and drops empty arrays entirely.
    // This turns any of those shapes into a plain array.
    MAKYS.toArray = function (val) {
        if (val == null) return [];
        if (Array.isArray(val)) return val.filter(function (x) { return x != null; });
        if (typeof val !== 'object') return [];
        return Object.keys(val)
            .filter(function (k) { return /^\d+$/.test(k); })
            .sort(function (a, b) { return Number(a) - Number(b); })
            .map(function (k) { return val[k]; });
    };

    // Old data sometimes stored items as {data: "..."} objects. Turn anything into a trimmed string.
    MAKYS.cleanName = function (item) {
        if (item == null) return '';
        if (typeof item === 'object' && item.data != null) return String(item.data).trim();
        return String(item).trim();
    };

    MAKYS.uniq = function (arr) {
        return Array.from(new Set(arr));
    };

    // Splits pasted text on commas, pipes or new lines.
    MAKYS.parseList = function (text) {
        return MAKYS.uniq(
            String(text || '').split(/[,|\n]+/).map(function (s) { return s.trim(); }).filter(Boolean)
        );
    };

    // Shared ticket view: pool = not yet drawn, drawn = already won.
    MAKYS.readState = function (data) {
        data = data || {};
        return {
            pool: MAKYS.uniq(MAKYS.toArray(data.items).map(MAKYS.cleanName).filter(Boolean)),
            drawn: MAKYS.uniq(MAKYS.toArray(data.drawnItems).map(MAKYS.cleanName).filter(Boolean)),
            history: MAKYS.toArray(data.allResults).map(String),
            prizes: MAKYS.toArray(data.prizes).map(function (p) { return String(p || '').trim(); }),
            displaySettings: data.displaySettings || {}
        };
    };

    // Flatten draw history ("a, b" per draw) into a single winners list in draw order.
    MAKYS.flattenWinners = function (history) {
        return history.flatMap(function (r) {
            return String(r).split(/,\s*/).map(function (w) { return w.trim(); }).filter(Boolean);
        });
    };

    // ---------- Sound (mute is shared across all pages) ----------
    const MUTE_KEY = 'makys.muted';
    MAKYS.isMuted = function () { return localStorage.getItem(MUTE_KEY) === '1'; };
    MAKYS.setMuted = function (muted) {
        localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
        document.dispatchEvent(new CustomEvent('makys:mute', { detail: { muted: muted } }));
    };
    MAKYS.toggleMuted = function () {
        MAKYS.setMuted(!MAKYS.isMuted());
        return MAKYS.isMuted();
    };
    // Returns the Audio object so the caller can pause it. Does not play when muted.
    MAKYS.playSound = function (src, opts) {
        const audio = new Audio(src);
        audio.loop = !!(opts && opts.loop);
        if (!MAKYS.isMuted()) {
            audio.play().catch(function (e) { console.warn('Audio blocked:', e); });
        }
        return audio;
    };

    // ---------- Notifications ----------
    // kind: 'info' | 'success' | 'error'. Uses a live region, so screen readers announce it.
    MAKYS.toast = function (message, kind) {
        let region = document.getElementById('toast-region');
        if (!region) {
            region = document.createElement('div');
            region.id = 'toast-region';
            region.className = 'toast-region';
            region.setAttribute('role', 'status');
            region.setAttribute('aria-live', 'polite');
            document.body.appendChild(region);
        }
        const el = document.createElement('div');
        el.className = 'toast toast-' + (kind || 'info');
        el.textContent = message;
        region.appendChild(el);
        setTimeout(function () { el.classList.add('leaving'); }, 3200);
        setTimeout(function () { el.remove(); }, 3600);
    };

    // Shows a banner when this device loses its connection to Firebase.
    MAKYS.watchConnection = function () {
        let banner = null;
        let timer = null;
        MAKYS.db.ref('.info/connected').on('value', function (snap) {
            clearTimeout(timer);
            if (snap.val() === true) {
                if (banner) { banner.remove(); banner = null; }
                return;
            }
            // Wait a moment so brief blips don't flash the banner.
            timer = setTimeout(function () {
                if (banner) return;
                banner = document.createElement('div');
                banner.className = 'offline-banner';
                banner.setAttribute('role', 'alert');
                banner.textContent = "Can't sync with the server. Check the internet connection. Changes may not save.";
                document.body.prepend(banner);
            }, 2500);
        });
    };

    // Writes that fail should tell the user instead of failing silently.
    MAKYS.save = function (promise, okMessage) {
        return promise.then(function () {
            if (okMessage) MAKYS.toast(okMessage, 'success');
            return true;
        }).catch(function (err) {
            console.error(err);
            MAKYS.toast("Couldn't save: " + (err.message || 'check your connection'), 'error');
            return false;
        });
    };

    // ---------- Misc ----------
    MAKYS.toggleFullscreen = function (el) {
        if (!document.fullscreenElement) {
            (el.requestFullscreen || el.webkitRequestFullscreen || function () {}).call(el);
        } else {
            (document.exitFullscreen || document.webkitExitFullscreen || function () {}).call(document);
        }
    };

    MAKYS.csvEscape = function (value) {
        return '"' + String(value).replace(/"/g, '""') + '"';
    };

    MAKYS.downloadCSV = function (filename, rows) {
        const csv = rows.map(function (row) { return row.map(MAKYS.csvEscape).join(','); }).join('\r\n');
        const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    };

    MAKYS.sleep = function (ms) {
        return new Promise(function (resolve) { setTimeout(resolve, Math.max(0, ms)); });
    };

    MAKYS.pickRandom = function (arr, count) {
        // Fisher-Yates shuffle using crypto randomness, then take the first `count`.
        const copy = arr.slice();
        const rand = new Uint32Array(copy.length);
        crypto.getRandomValues(rand);
        for (let i = copy.length - 1; i > 0; i--) {
            const j = rand[i] % (i + 1);
            const t = copy[i]; copy[i] = copy[j]; copy[j] = t;
        }
        return copy.slice(0, count);
    };

    MAKYS.clamp = function (n, min, max, fallback) {
        const v = parseInt(n, 10);
        if (Number.isNaN(v)) return fallback;
        return Math.min(max, Math.max(min, v));
    };

    // Keeps the page-level mute button text and aria state in sync.
    MAKYS.bindMuteButton = function (button) {
        function paint(muted) {
            button.setAttribute('aria-pressed', String(muted));
            button.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
            button.title = muted ? 'Sound off (click to turn on)' : 'Sound on (click to mute)';
            button.innerHTML = '<i class="fas ' + (muted ? 'fa-volume-xmark' : 'fa-volume-high') + '" aria-hidden="true"></i>';
        }
        paint(MAKYS.isMuted());
        button.addEventListener('click', function () { MAKYS.toggleMuted(); });
        document.addEventListener('makys:mute', function (e) { paint(e.detail.muted); });
    };
})();
