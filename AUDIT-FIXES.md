# House Card — Audit Fix Ledger (v2.1.14 → v2.1.15)

Source: impeccable `audit` of `house-card.js` (static review, all 6,655 lines verified).
Score at audit: 10/20. This ledger tracks every finding; check items as they land.

## P1 — Major

- [x] F1 · Performance · Device→entity resolution scans all `hass.states` per state change (546, 2071, 2248, 2383, 2707). Fix: memoize `deviceId → entityIds` keyed by `hass.entities` registry identity; warned-check before resolve.
- [x] F2 · Performance · `_updateNavLinks` rebuilds innerHTML every hass tick, no diff (1970–2004). Fix: config-hash guard.
- [x] F3 · Integrity/Perf · `_render()` orphans ResizeObserver; delegation flags/hashes never reset → dead or skipped layers after config edit (370, 415, 1116, 1876, 2007, 2829, 5355, 5921). Fix: reset block in `setConfig`; null observer on disconnect; re-observe new `.card`.
- [x] F4 · A11y · Badges, window lights, nav hotspots, entity menus keyboard-inert divs (1105, 1780, 1998, 1480, 2992). WCAG 2.1.1/4.1.2. Fix: buttons + aria-label/aria-pressed + click/Enter/Space; menus get menu semantics, focus-on-open, Escape, focus return.
- [x] F5 · Responsive · Menu `touchstart` preventDefault blocks scroll, activates on touch-down (1571–1576, 3007–3010). Fix: activate on `click`; passive outside-close.
- [x] F6 · Security · Unescaped entity strings in innerHTML: power tile (2314–2351), power menu (2991–2997), raw state passthrough (2126). Fix: `escapeHtml` for all state/name/unit interpolations.
- [x] F7 · Integrity · `house-countdown-presets` light-DOM `<style>` restyles every dashboard button (6140–6155). Fix: shadow DOM.

## P2 — Minor

- [x] F8 · Perf/leak · Menu lifecycle: 150ms delayed document listeners, body MutationObserver, menus survive disconnect (1602–1614, 3035–3038, 414–429). Fix: instance-tracked menu, cleanup on close/disconnect, no MutationObserver.
- [x] F9 · Perf · Aurora ~1000 point objects + 5 gradients per frame (6053–6095). Fix: direct two-pass lineTo; cached per-wave gradient + globalAlpha.
- [x] F10 · Responsive · Long-press: no touchcancel, no callout suppression, mid-press rebuild drops taps/misanchors menus (1138–1146, 1204–1206, 1063, 1745). Fix: touchcancel handlers, re-query live node by index, CSS user-select/callout suppression.
- [x] F11 · A11y · Reduced-motion ignores spark pulse, decoration animations, gaming blobs (3972–3980, 4004–4009, 4701–4711). WCAG 2.2.2. Fix: extend reduce blocks.
- [x] F12 · Theming · Dialogs/menus hard-code dark palette + non-HA font (4142–4146, 1333–1336). Fix: HA theme tokens with dark fallbacks.
- [x] F13 · A11y · Badge name #aaa ≈4.4:1 at 0.75 scrim; opacity configurable to 0 (4715, 623). Fix: floor effective badge opacity at 0.35, brighten name color, nav-label scrim. (Rendered contrast check still pending — no live HA instance here.)
- [x] F14 · Integrity · Duplicate `window.customCards` registration (6119, 6651). Fix: remove trailing push.
- [x] F15 · A11y/Perf · Editor rebuilds sliders every setConfig → keyboard focus loss (6390–6397, 6638–6646). Fix: build once, update values in place.
- [x] F16 · A11y · `alt="decoration"` announced per image (3208). Fix: `alt=""`.

## P3 — Polish

- [x] F17 · Perf micro-batch · reuse matchMedia (662, 5399); hoist moon epoch (3487); cache sky-layer lookup (3416); batch menu dimension reads (1542–1548, 2999–3005); delete dead badge throttle branch (1048–1057); hoist suffix sort (2051); compact rain/snow in place (5746, 5772); guard unchanged aircraft attribute writes (917–965); skip already-empty container clears (1218, 2244, 2715); hass identity guard (364).
- [x] F18 · A11y · Reduced-motion indeterminate laundry bar reads as 36% (5085–5088, 5110–5121). Fix: hide fill under reduce.

## Verification

- [x] `node --check house-card.js` → SYNTAX_OK
- [x] Targeted behavior checks (happy-dom harness, 27/27 passed): hot-path scan count, nav diff, delegation reset after setConfig, keyboard activation, menu semantics/Escape, HTML escaping, presets shadow DOM, editor slider focus, reduced-motion CSS coverage.
- [x] Version incremented exactly once (2.1.14 → 2.1.15).

## Notes

- Deliberately not changed: fixed 350px card height (design choice), badge `backdrop-filter` (ships `badge_blur` toggle), gaming blob transform-only keyframes (compositor-safe).
- Rendered/on-device checks (contrast over live sky, physical touch gestures) remain open; no live HA instance available in this environment.

## Verification run (post-fix)

`node --check house-card.js` → SYNTAX_OK. Harness: happy-dom + Node, 27/27 passing.

| Check | Result |
|---|---|
| 30 consecutive `hass` ticks → 0 full-state scans | PASS |
| Registry change invalidates the device cache | PASS |
| Nav DOM nodes survive state ticks | PASS |
| Badge / window light / nav hotspot are labeled buttons | PASS |
| Badge click and window click still fire actions | PASS |
| setConfig round-trip: badges, windows, ResizeObserver still live | PASS |
| Long-press menu: `role=menu`, menuitems, focus-on-open, Escape, focus return | PASS |
| Menuitem click opens more-info and closes menu | PASS |
| `<img onerror>` sensor state stays text in the power tile | PASS |
| Aurora gradient allocated once across frames | PASS |
| Countdown presets: shadow DOM, no global `<style>` leak, service call | PASS |
| Editor keeps the same slider node and focus across setConfig | PASS |
| Version, single picker registration, reduced-motion coverage, no MutationObserver watchdog, empty decoration alt | PASS |
