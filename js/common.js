// Shared helpers for every Yayasan Sabah 60 Tahun page. Loaded after the Firebase SDK and firebase-config.js.
(function () {
    'use strict';

    const YS60 = (window.YS60 = window.YS60 || {});

    // ---------- App constants ----------
    YS60.TOTAL_SLOTS = 300;          // prize slots / ticket grid size
    YS60.SLOTS_PER_PAGE = 25;        // prize display page size
    YS60.DEFAULTS = {
        slotSeconds: 5, slotMin: 3, slotMax: 15,
        cardFontSize: 71,
        winnerFontSize: 32, prizeNameFontSize: 14
    };
    // Lucky-number counter to claim the prize at, by prize number (inclusive ranges).
    YS60.COUNTER_RANGES = [
        { from: 1, to: 50, counter: 1 },
        { from: 51, to: 100, counter: 2 },
        { from: 101, to: 150, counter: 3 },
        { from: 151, to: 200, counter: 4 }
    ];

    // ---------- Firebase ----------
    firebase.initializeApp(window.YS60_FIREBASE_CONFIG);
    YS60.db = firebase.database();

    // Ref to drawResults, or to drawResults/<path>.
    YS60.ref = function (path) {
        return YS60.db.ref(path ? 'drawResults/' + path : 'drawResults');
    };

    // Firebase stores arrays as objects when keys are sparse, and drops empty arrays entirely.
    // This turns any of those shapes into a plain array.
    YS60.toArray = function (val) {
        if (val == null) return [];
        if (Array.isArray(val)) return val.filter(function (x) { return x != null; });
        if (typeof val !== 'object') return [];
        return Object.keys(val)
            .filter(function (k) { return /^\d+$/.test(k); })
            .sort(function (a, b) { return Number(a) - Number(b); })
            .map(function (k) { return val[k]; });
    };

    // Old data sometimes stored items as {data: "..."} objects. Turn anything into a trimmed string.
    YS60.cleanName = function (item) {
        if (item == null) return '';
        if (typeof item === 'object' && item.data != null) return String(item.data).trim();
        return String(item).trim();
    };

    YS60.uniq = function (arr) {
        return Array.from(new Set(arr));
    };

    // Splits pasted text on commas, pipes or new lines.
    YS60.parseList = function (text) {
        return YS60.uniq(
            String(text || '').split(/[,|\n]+/).map(function (s) { return s.trim(); }).filter(Boolean)
        );
    };

    // Shared ticket view: pool = not yet drawn, drawn = already won.
    YS60.readState = function (data) {
        data = data || {};
        return {
            pool: YS60.uniq(YS60.toArray(data.items).map(YS60.cleanName).filter(Boolean)),
            drawn: YS60.uniq(YS60.toArray(data.drawnItems).map(YS60.cleanName).filter(Boolean)),
            history: YS60.toArray(data.allResults).map(String),
            prizes: YS60.toArray(data.prizes).map(function (p) { return String(p || '').trim(); }),
            displaySettings: data.displaySettings || {}
        };
    };

    // Flatten draw history ("a, b" per draw) into a single winners list in draw order.
    YS60.flattenWinners = function (history) {
        return history.flatMap(function (r) {
            return String(r).split(/,\s*/).map(function (w) { return w.trim(); }).filter(Boolean);
        });
    };

    // ---------- Sound (mute is shared across all pages) ----------
    const MUTE_KEY = 'ys60.muted';
    YS60.isMuted = function () { return localStorage.getItem(MUTE_KEY) === '1'; };
    YS60.setMuted = function (muted) {
        localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
        document.dispatchEvent(new CustomEvent('ys60:mute', { detail: { muted: muted } }));
    };
    YS60.toggleMuted = function () {
        YS60.setMuted(!YS60.isMuted());
        return YS60.isMuted();
    };
    // Returns the Audio object so the caller can pause it. Does not play when muted.
    YS60.playSound = function (src, opts) {
        const audio = new Audio(src);
        audio.loop = !!(opts && opts.loop);
        if (!YS60.isMuted()) {
            audio.play().catch(function (e) { console.warn('Audio blocked:', e); });
        }
        return audio;
    };

    // ---------- Notifications ----------
    // kind: 'info' | 'success' | 'error'. Uses a live region, so screen readers announce it.
    YS60.toast = function (message, kind) {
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
    YS60.watchConnection = function () {
        let banner = null;
        let timer = null;
        YS60.db.ref('.info/connected').on('value', function (snap) {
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
    YS60.save = function (promise, okMessage) {
        return promise.then(function () {
            if (okMessage) YS60.toast(okMessage, 'success');
            return true;
        }).catch(function (err) {
            console.error(err);
            YS60.toast("Couldn't save: " + (err.message || 'check your connection'), 'error');
            return false;
        });
    };

    // ---------- Misc ----------
    YS60.toggleFullscreen = function (el) {
        if (!document.fullscreenElement) {
            (el.requestFullscreen || el.webkitRequestFullscreen || function () {}).call(el);
        } else {
            (document.exitFullscreen || document.webkitExitFullscreen || function () {}).call(document);
        }
    };

    YS60.csvEscape = function (value) {
        return '"' + String(value).replace(/"/g, '""') + '"';
    };

    YS60.downloadCSV = function (filename, rows) {
        const csv = rows.map(function (row) { return row.map(YS60.csvEscape).join(','); }).join('\r\n');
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

    YS60.sleep = function (ms) {
        return new Promise(function (resolve) { setTimeout(resolve, Math.max(0, ms)); });
    };

    YS60.pickRandom = function (arr, count) {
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

    YS60.clamp = function (n, min, max, fallback) {
        const v = parseInt(n, 10);
        if (Number.isNaN(v)) return fallback;
        return Math.min(max, Math.max(min, v));
    };

    // Keeps the page-level mute button text and aria state in sync.
    YS60.bindMuteButton = function (button) {
        function paint(muted) {
            button.setAttribute('aria-pressed', String(muted));
            button.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
            button.title = muted ? 'Sound off (click to turn on)' : 'Sound on (click to mute)';
            button.innerHTML = '<i class="fas ' + (muted ? 'fa-volume-xmark' : 'fa-volume-high') + '" aria-hidden="true"></i>';
        }
        paint(YS60.isMuted());
        button.addEventListener('click', function () { YS60.toggleMuted(); });
        document.addEventListener('ys60:mute', function (e) { paint(e.detail.muted); });
    };
})();
