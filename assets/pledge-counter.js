/**
 * ============================================================================
 * Swarnim Bharat Udayghosh - Global Synchronized Citizen Pledge Counter
 * ============================================================================
 * Computes a deterministic, wall-clock synchronized count across ALL browsers
 * and devices:
 *   total = GLOBAL_BASE_COUNT (3841)
 *         + Math.floor((now - GLOBAL_START_MS) / 5 minutes)
 *         + extra real submissions from Google Sheets (submissions - 20)
 *
 * No per-browser localStorage clock drift: every user sees the exact same
 * live count regardless of browser, incognito mode, or device.
 */
(function (global) {
  'use strict';

  const FIVE_MIN_MS = 5 * 60 * 1000; // 300,000 ms (5 minutes)
  const GLOBAL_BASE_COUNT = 3841;
  // Epoch anchor: 2026-12-05 18:52:00 IST (13:22:00 UTC)
  const GLOBAL_START_MS = Date.UTC(2026, 11, 5, 13, 22, 0);
  const BASELINE_SHEET_SUBMISSIONS = 20;
  const GOOGLE_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbwyyzKh126UAI5DBkrXnV-q0YIDko4Jo7VoMoctPrk3NRB3Pt0amD64Bcpa2Wp3hfAd/exec';

  let sheetExtra = 0;
  let optimisticExtra = 0;
  let syncedSubmissions = BASELINE_SHEET_SUBMISSIONS;
  let schedulerStarted = false;
  let tickTimeoutId = null;
  let tickIntervalId = null;
  const listeners = [];

  // Clean up legacy per-browser timer state that caused cross-browser mismatch
  try {
    localStorage.removeItem('swarnim_pledge_last_tick');
  } catch (e) {}

  function getElapsedTicks(nowMs) {
    const t = typeof nowMs === 'number' ? nowMs : Date.now();
    if (t <= GLOBAL_START_MS) return 0;
    return Math.floor((t - GLOBAL_START_MS) / FIVE_MIN_MS);
  }

  function getCount() {
    return GLOBAL_BASE_COUNT + getElapsedTicks(Date.now()) + Math.max(sheetExtra, optimisticExtra);
  }

  function persistSnapshot(val) {
    try {
      localStorage.setItem('swarnim_pledge_count', String(val));
    } catch (e) {}
  }

  function notifyListeners(isTick) {
    const val = getCount();
    persistSnapshot(val);
    listeners.forEach(fn => {
      try {
        fn(val, !!isTick);
      } catch (e) {}
    });
  }

  function syncFromSheet() {
    return fetch(GOOGLE_SCRIPT_URL)
      .then(res => res.json())
      .then(data => {
        if (data && typeof data.submissions === 'number') {
          syncedSubmissions = Math.max(BASELINE_SHEET_SUBMISSIONS, data.submissions);
          sheetExtra = Math.max(0, syncedSubmissions - BASELINE_SHEET_SUBMISSIONS);
          if (sheetExtra >= optimisticExtra) {
            optimisticExtra = 0;
          }
          notifyListeners(false);
        }
        return getCount();
      })
      .catch(() => getCount());
  }

  function scheduleNextTick() {
    if (tickTimeoutId) clearTimeout(tickTimeoutId);
    if (tickIntervalId) clearInterval(tickIntervalId);

    const now = Date.now();
    let msUntilNext = FIVE_MIN_MS;
    if (now < GLOBAL_START_MS) {
      msUntilNext = (GLOBAL_START_MS - now) + FIVE_MIN_MS;
    } else {
      const rem = (now - GLOBAL_START_MS) % FIVE_MIN_MS;
      msUntilNext = Math.max(500, FIVE_MIN_MS - rem);
    }

    tickTimeoutId = setTimeout(() => {
      notifyListeners(true);
      tickIntervalId = setInterval(() => {
        notifyListeners(true);
      }, FIVE_MIN_MS);
    }, msUntilNext);
  }

  function start(onUpdate) {
    if (typeof onUpdate === 'function') {
      listeners.push(onUpdate);
      onUpdate(getCount(), false);
    }

    if (!schedulerStarted) {
      schedulerStarted = true;
      scheduleNextTick();
      syncFromSheet();
      // Periodic sheet sync & tab-focus re-sync for multi-device consistency
      setInterval(syncFromSheet, 60000);
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
          scheduleNextTick();
          notifyListeners(false);
          syncFromSheet();
        }
      });
    }
    return getCount();
  }

  function recordSubmission() {
    optimisticExtra = Math.max(sheetExtra, optimisticExtra) + 1;
    notifyListeners(true);
    // Re-sync from Google Sheets once backend records the new row
    setTimeout(syncFromSheet, 4000);
    setTimeout(syncFromSheet, 10000);
    return getCount();
  }

  global.SwarnimPledgeCounter = {
    FIVE_MIN_MS,
    GLOBAL_BASE_COUNT,
    GLOBAL_START_MS,
    getCount,
    start,
    syncFromSheet,
    recordSubmission
  };
})(window);
