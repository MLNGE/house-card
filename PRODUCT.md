# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Home Assistant household members checking a visual home dashboard.

## Product Purpose

Turn a custom house scene into a live visual overview of home sensors, appliances, and conditions.

## Positioning

The card layers live Home Assistant data and interactive elements over a custom visual representation of the home, alongside weather and atmospheric animations.

## Operating Context

The card is configured as a custom Lovelace card and used within a Home Assistant dashboard. Household members use it to inspect home conditions at a glance and interact with configured elements.

## Capabilities and Constraints

- Implemented as a vanilla JavaScript Web Component for Home Assistant Lovelace.
- Supports sensor badges, weather effects, interactive lights and navigation hotspots, a thermostat badge, and a configurable power-station tile.
- Entity-backed UI updates from Home Assistant state; tile and badge configuration is exposed through the visual editor where supported.
- Weather animation effects respect the user's reduced-motion preference.
- ConnectLife appliance entities and their state/attribute schema have not yet been confirmed; the washer/dryer feature should use explicitly configured entities unless discovery is verified.

## Evidence on Hand

- `README.md` documents the card's house-scene visualization, sensor/weather features, power-station tile, and reduced-motion behavior.
- `house-card.js` contains the existing power-station tile, Home Assistant entity handling, and visual editor.
- No ConnectLife appliance entity examples or screenshots are currently documented.

## Product Principles

- Make live home data understandable at a glance within a visual house scene.
- Keep each represented device tied to its current Home Assistant state.
- Preserve the card's configurable, Home Assistant-native dashboard behavior.
