# 🏠 House Card - Multi-Purpose Visualization

![alt text](image.png)

A **multi-purpose visualization card** for Home Assistant that transforms your dashboard into an immersive, dynamic display. Overlay sensor data, weather animations, and interactive controls on any custom background image — perfect for house floorplans, isometric buildings, garden layouts, or any visual representation of your smart home.

## ✨ What Makes This Card Special

This isn't just a sensor display — it's a **living visualization** that responds to real-world conditions:

| Feature | Description |
|---------|-------------|
| 🖼️ **Any Background** | Use your own images: house renders, floorplans, photos, pixel art |
| ⛈️ **Weather Animations** | Rain, snow, fog, lightning, clouds — all animated on canvas |
| ✈️ **Live Aircraft** | Follow nearby flights; click a plane for airport names, flight details, and a Flightradar24 link |
| ☀️ **Sun & Moon** | Realistic celestial bodies with accurate phases and animated glow |
| � **Sky Gradients** | Dynamic sunrise/sunset colors that transition smoothly throughout the day |
| 🌠 **Atmospheric Effects** | Shooting stars, seasonal particles (autumn leaves, cherry blossoms) |
| 🌌 **Aurora Borealis** | Northern lights animation triggered by NOAA aurora visibility sensor |
| 📊 **Sensor Badges** | Temperature, humidity, CO2, power — positioned anywhere |
| 🌡️ **Thermostat Badge** | Show a climate entity's current temperature, setpoint, and mode |
| 💡 **Interactive Lights** | Click windows to toggle lights with realistic glow effects |
| 🔗 **Navigation Hotspots** | Clickable areas to navigate between HA views |
| 🔋 **Power Station Tile** | Live stats tile with long-press menu to toggle AC/USB output switches |
| 🧺 **ConnectLife Washer & Dryer Tile** | Pick the washer and dryer devices; status, cycle progress, remaining time, and controls are discovered automatically |
| ⏱️ **Quick Countdown Presets** | Long-press a switch to set its countdown to 15, 30, or 45 minutes |

## Features

- ⛈️ **Weather Animations** - Rain, snow, fog, lightning, clouds, and stars
- ✈️ **Live Aircraft** - Follow curved east/west flights; click a plane to see airport names, IATA codes, callsign, altitude, direction, airline, aircraft model, and a Flightradar24 link
- ☀️ **Daytime Sun** - Realistic sun with subtle atmospheric glow and light beams
- 🌙 **Moon Phases** - Realistic moon rendering with accurate illumination and animated glow
- 🌅 **Sky Gradients** - Beautiful sunrise/sunset color transitions based on real sun elevation
- 🌠 **Shooting Stars** - Occasional shooting stars streak across the night sky
- 🍂 **Seasonal Particles** - Autumn leaves and spring cherry blossom petals
- 🌌 **Aurora Borealis** - Northern lights animation when NOAA sensor detects aurora visibility
- 📊 **Sensor Badges** - Display temperature, humidity, CO2, power consumption
- 🌡️ **Thermostat Badge** - Display a climate entity's current temperature, setpoint, and HVAC mode; tap to open More Info
- 💡 **Window Lights** - Link light entities to windows (glow when on, dark when off)
- 🔗 **Navigation Links** - Clickable hotspots to navigate to other HA views
- 🎮 **Gaming/Party Mode** - Ambient lighting effects
- 🖼️ **Seasonal Images** - Automatic day/night and seasonal background changes
- 🎄 **Christmas Mode** - Special images from Dec 14 - Jan 14
- 🔋 **Power Station Tile** - Live stats overlay with long-press context menu to toggle AC output and USB output switches
- 🧺 **ConnectLife Washer & Dryer Tile** - Pick the washer and dryer from the ConnectLife devices dropdown; the card discovers their status, remaining time, cycle progress, and start button. The washer water swirl and dryer heat arcs animate while their cycles run, and a compact progress bar is derived from remaining and total program time, showing an indeterminate sweep while running without time data. Tapping opens a details dialog with the selected program, phase, status, progress, remaining time, temperature, door, energy, and water where available; it links to the device page in Home Assistant.
- ⏱️ **Quick Countdown Presets** - Set a switch countdown to 15, 30, or 45 minutes with one tap

## Required Integrations

This card works with standard Home Assistant integrations:

### Core (Required)
- 🌤️ [Weather](https://www.home-assistant.io/integrations/weather/) - For weather animations and conditions
- ☀️ [Sun](https://www.home-assistant.io/integrations/sun/) - For day/night detection and sun rendering (built-in)
- 📅 [Season](https://www.home-assistant.io/integrations/season/) - For seasonal backgrounds and particles (built-in)

### Optional (Enhanced Features)
- 🌙 [Moon](https://www.home-assistant.io/integrations/moon/) - For accurate moon phase names (illumination calculated automatically)
- ☁️ [OpenWeatherMap](https://www.home-assistant.io/integrations/openweathermap/) - For cloud coverage data
- 🌌 [NOAA Aurora](https://www.home-assistant.io/integrations/noaa_aurora/) - For aurora borealis visibility alerts
- ✈️ [FlightRadar24](https://github.com/AlexandrErohin/home-assistant-flightradar24) - For live aircraft positions over the house scene
- 💨 Wind Speed/Direction sensors - For realistic animation effects

## Support

If you enjoy this card and want to support its development, you can buy me a coffee!

[![Buy Me A Coffee](https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png)](https://buymeacoffee.com/timgerr)

## Installation

### HACS (Recommended)
1. Open HACS in Home Assistant
2. Click the three dots menu (⋮) → **Custom repositories**
3. Add the repository URL:
   ```
   https://github.com/MLNGE/house-card
   ```
4. Select category: **Lovelace**
5. Click **Add** → Find "House Card" → Click **Download**
6. Restart Home Assistant
7. Add the resource to your Lovelace configuration (HACS usually does this automatically)

### Manual
1. Download `house-card.js` from the [latest release](https://github.com/MLNGE/house-card/releases)
2. Copy to `/config/www/community/house-card/`
3. Add the resource in your Lovelace configuration:
   ```yaml
   resources:
     - url: /local/community/house-card/house-card.js
       type: module
   ```

## Configuration

The visual editor groups settings into collapsible sections for appearance, weather and integrations, thermostat badge, visual effects, room and interactive-element mappings, power-station positioning, and debugging. Select a climate entity and position its thermostat badge with the X/Y sliders. Common settings use Home Assistant controls; complex mappings such as `rooms`, `window_lights`, `nav_links`, and `decorations` remain available in individual YAML editors. The Weather & Integrations section also exposes the optional cloud coverage, wind speed/direction, sun elevation, and moon phase sensors.

The card reports its layout size to Sections and Masonry views and renders the canvas at the device pixel ratio. Animations are time-based, so they run at the same speed on 60 Hz and 120 Hz displays. When nothing is animating, the card renders at 1 fps instead of every frame. With `prefers-reduced-motion: reduce`, animated weather effects are skipped and only the static sky, sun, moon, and stars are drawn.

```yaml
type: custom:house-card
title: "My Residence"  # Optional title (visual only)

# --- Global Visual Adjustments ---
scale: 1.0            # Scale factor for badges (0.8 = smaller, 1.2 = larger)
badge_opacity: 0.75   # Badge transparency (0.0 = fully transparent, 1.0 = fully opaque)
background_zoom: 1.0  # Zoom factor for background image (0.8 = zoom out, 1.2 = zoom in)
image_x_offset: 0     # Horizontal shift for background image in pixels (Negative = LEFT, Positive = RIGHT)
image_y_offset: 0     # Vertical shift for background image in pixels (Negative = UP, Positive = DOWN)

# --- Image Path ---
image_path: "/local/house-card-images/"

# --- Image Mapping Logic ---
# Logic: Checks Season → Time of Day → Weather
# Example: If true, looks for "winter_fog_day.png". If false/missing, falls back to "winter_day.png".
img_winter_day_fog: true    
img_winter_night_fog: false 
# Repeat for other seasons (summer, autumn, spring) and weather types (rainy, snowy, lightning) if desired.

# Note: Christmas Mode is active Dec 14 - Jan 14.
# Ensure you have 'winter_xmas_day.png' and 'winter_xmas_night.png' in your folder.

# --- Testing ---
# Force a specific weather state to test animations (fog, lightning, snowy, rainy, pouring)
# test_weather_state: fog 
# Force a specific season to test seasonal particles and background (spring, summer, autumn, winter)
# test_season_state: autumn
# Force day or night mode to test backgrounds and night animations (day, night)
# test_time_of_day: night
# Force aurora borealis animation to test without the NOAA sensor being active
# test_aurora: true

# --- Core Entities (REQUIRED) ---
weather_entity: weather.forecast_home
season_entity: sensor.season
sun_entity: sun.sun
# Note: The sun.sun entity provides elevation automatically via its 'elevation' attribute.
# If you have a separate sun elevation sensor, specify it here:
sun_elevation_entity: sensor.sun_solar_elevation  # Optional: Use if you have a separate elevation sensor
# Some users may need to enable the elevation attribute in the Sun integration settings
cloud_coverage_entity: sensor.openweathermap_cloud_coverage  # Optional (0-100%)
# When unset or unavailable, cloud coverage is read from the weather entity's cloud_coverage attribute.
party_mode_entity: input_boolean.gaming_mode  # Optional: Toggles "Gaming Ambient" light effects
aircraft_entity: sensor.flightradar24_current_in_area  # FlightRadar24 live aircraft (set to null to disable)

# --- Power Station Tile ---
# Select the power station device in the visual editor.
# The card auto-discovers all matching entities (battery %, power in/out, AC/USB output switches, etc.)
# from the selected device — no manual entity mapping needed.
# Long-press the tile to open a context menu with live stats and AC/USB output toggle switches.
# power_station_device_id: device id from the selector
power_station_x: 26       # Horizontal position % (0 = left, 100 = right)
power_station_y: 84       # Vertical position %
power_station_width: 34   # Width %
power_station_height: 18  # Height %

# --- Washer & Dryer Tile (ConnectLife) ---
# Select the washer and dryer in the visual editor, or set their device IDs here.
# The card discovers each appliance's machine status, remaining time, total program
# time, and start button from the selected device's ConnectLife entities.
# Cycle progress is derived from remaining time / total program time while a cycle runs.
# Tap an appliance to open a details dialog: live state and remaining time with a progress bar,
# plus door, temperature, energy, water, and spin-speed readings (with units). Program and phase
# labels appear only when the integration exposes readable names; raw numeric IDs are omitted.
# The dialog's "Open device page" link goes to the appliance's Home Assistant device page.
# washer_device_id: <connectlife washer device id>
# dryer_device_id: <connectlife dryer device id>
laundry_tile_x: 72       # Horizontal position % (0 = left, 100 = right)
laundry_tile_y: 82       # Vertical position % (0 = top, 100 = bottom)
laundry_tile_width: 24   # Width % (16-100)
laundry_tile_height: 16  # Height % (10-50)

# --- Thermostat Badge ---
# Select a climate entity in the visual editor. The badge shows current temperature,
# setpoint, and HVAC mode; tapping it opens the entity's Home Assistant More Info dialog.
thermostat_entity: climate.living_room
thermostat_title: Living Room  # Optional badge title (defaults to the climate entity's friendly name)
thermostat_x: 50          # Horizontal position % (0 = left, 100 = right)
thermostat_y: 50          # Vertical position % (0 = top, 100 = bottom)

# --- Moon Configuration ---
# Requires the Moon integration: https://www.home-assistant.io/integrations/moon/
moon_entity: sensor.moon_phase   # HA moon sensor (falls back to calculated if not set)
moon_position_x: 85              # Horizontal position % (default: 85)
moon_position_y: 15              # Vertical position % (default: 15)
moon_size: 1.0                   # Scale factor (0.5 = smaller, 1.5 = larger)
moon_glow: true                  # Enable animated glow effect (default: true)

# --- Sun Configuration ---
sun_position_x: 15               # Horizontal position % (default: 15)
sun_position_y: 20               # Vertical position % (default: 20)
sun_size: 1.0                    # Scale factor (0.5 = smaller, 1.5 = larger)
sun_glow: true                   # Enable animated glow effect (default: true)
sun_rays: true                   # Enable rotating sun rays (default: true)

# --- Sky Gradient Configuration ---
sky_gradient: true               # Enable dynamic sky color transitions (default: true)
sky_gradient_intensity: 0.8      # Gradient opacity (0.0-1.0, default: 0.8)
# Note: Gradient appears as subtle glow at top/bottom edges, center remains clear
test_elevation: 0                # Override sun elevation for testing (-90 to 90 degrees)

# --- Shooting Stars ---
shooting_stars: true             # Enable shooting stars at night (default: true)
shooting_star_frequency: 1       # 0-10 scale (1 = rare default, 10 = frequent)

# --- Seasonal Particles ---
# Autumn: falling leaves | Spring: cherry blossom petals
seasonal_particles: true         # Enable seasonal particles (default: true)
seasonal_particle_density: 10    # 0-10 scale (0 = none, 10 = default density)

# --- Rain ---
rain_intensity: 10               # 0-10 scale, multiplied by the weather state (0 = none, 10 = default)

# --- Performance ---
animation_fps: 30                # FPS cap for the sky scene (5-60, default: 30)
canvas_resolution: 1.0           # Canvas backing scale (0.5-1.0; lower = less pixel fill)
badge_blur: true                 # Glass blur on badges/tiles; false removes backdrop-filter
seasonal_particle_fps: 60        # Visual update rate for leaves/petals (10-60, default: 60)
# The sky scene throttles per effect: rain/snow 30 fps, aurora 24 fps, clouds 20 fps,
# and clear night skies 12 fps. Idle scenes only redraw once per second.
# Autumn leaves and spring petals are DOM elements animated by the browser compositor,
# so they stay smooth at display refresh rate without any canvas redraws.
# Canvas DPR is capped at 2x; use canvas_resolution below 1.0 for high-DPI displays.
# Set badge_blur: false if the dashboard spends GPU time re-blurring badges over
# animated weather; it removes the frosted-glass effect on badges and tiles.
# seasonal_particle_fps quantizes the CSS leaf/petal animations (steps timing);
# use seasonal_particle_density for a guaranteed reduction in particle work.

# --- Aurora Borealis ---
# Requires the NOAA Aurora integration: https://www.home-assistant.io/integrations/noaa_aurora/
# The animation displays wavering green/purple bands across the night sky
# when the binary sensor reports aurora visibility.
aurora_entity: binary_sensor.aurora_visibility_visibility_alert  # NOAA aurora binary sensor
aurora_intensity: 1.0            # Aurora brightness (0.5 = subtle, 2.0 = vivid)

# --- Wind Entities (For Animation Speed/Direction) ---
wind_speed_entity: sensor.wind_speed      # Wind Speed (unit_of_measurement is converted to km/h)
wind_direction_entity: sensor.wind_bearing  # Wind Bearing (degrees)

# --- Rooms / Badges Configuration ---
# Define sensors to display as badges over the house image.
# x: Horizontal position % (0 = left, 100 = right)
# y: Vertical position % (0 = top, 100 = bottom)
# unit: Custom unit string (default: "°"). Set to "W" for Power (Yellow Spark icon).
# decimals: Number of decimal places (default: 1). Set to 0 for integers.
# humidity_entity: Optional second value to display next to main value (e.g. "21° | 45%")
# dehumidifier_entity: Optional switch.* or humidifier.* entity; shows a small fan indicator that spins when on without enlarging the room badge
# flip_icon: true = Icon/dot on right side, text left-aligned (default: false = icon on left)
# weight: 1 = Include in calculation, 0 = Exclude
rooms:
  - name: "Living Room"
    entity: sensor.living_room_temperature
    humidity_entity: sensor.living_room_humidity  # Optional: Displays humidity next to temp
    x: 50
    y: 70
    weight: 1

  - name: "Bedroom"
    entity: sensor.bedroom_temperature
    dehumidifier_entity: humidifier.dehummi
    x: 20
    y: 30
    flip_icon: true   # Icon on right side instead of left
    weight: 1

  - name: "Total Power"
    entity: sensor.power_consumption
    unit: "W"        # Shows Yellow Spark icon instead of colored temp dot
    decimals: 0      # Shows "2050 W" instead of "2050.0 W"
    x: 80
    y: 80
    weight: 0

# --- Window Lights Configuration ---
# Link light entities to specific window regions on the house image.
# When the light is ON, the window glows. When OFF, the window appears dark.
# Clicking a window will toggle the light entity.
window_glow_intensity: 1.0   # Glow brightness (0.5 = dimmer, 1.5 = brighter)
window_glow_size: 1.0        # Glow spread size (0.5 = tighter, 2.0 = larger spread)
window_glow_color: "#FFA64D" # Default glow color for all windows (warm orange)
# Per-window options:
# color: Glow color when light is on (hex format, default: "#FFA64D" warm orange)
# skew_x/skew_y: Skew angles in degrees to match isometric perspective (e.g., skew_x: -30 for left-facing windows)
window_lights:
  - entity: light.living_room_lamp
    x: 25          # Position of window center (percentage)
    y: 60
    width: 8       # Size of the glow area
    height: 10
    skew_x: -30    # Skew angle for isometric perspective (degrees)
    skew_y: 0      # Vertical skew (degrees)
    color: "#FFA64D"  # Warm orange glow (optional)

  - entity: light.bedroom
    x: 70
    y: 45
    width: 6
    height: 8
    skew_x: 30     # Positive skew for right-facing windows
    color: "#FFFACD"  # Soft warm white

# --- Navigation Links Configuration ---
# Create invisible clickable hotspots that navigate to different HA views/tabs.
# Clicking the hotspot navigates to the specified path.
nav_links:
  - path: /lovelace/garage   # The HA view path to navigate to
    x: 80                     # Position of hotspot center (percentage)
    y: 70
    width: 15                 # Size of clickable area
    height: 20
    icon: "mdi:garage"        # Optional icon
    label: "Garage"           # Optional label

  - path: /lovelace/car
    x: 85
    y: 85
    width: 10
    height: 12

# --- Decorations (Images/Pets) ---
# Add image overlays for pets, garden gnomes, vehicles, or any decorative elements.
# Images should be PNG with transparency for best results.
decorations:
  - image: "/local/images/dog.png"   # Path to your image
    x: 75                             # Position (percentage)
    y: 85
    width: 8                          # Width (percentage)
    # height: auto                    # Height (auto = maintain aspect ratio)
    # animate: true                   # Animation: true/bounce, sway, or wag
    # flip_x: false                   # Mirror the image horizontally
    # opacity: 1.0                    # Transparency (0.0 - 1.0)

# --- Debug Modes ---
# Enable these to see colored outlines for positioning overlays:
# window_lights_debug: true   # Red dashed outlines for window lights
# nav_links_debug: true       # Green dashed outlines for navigation links
# decorations_debug: true     # Magenta dashed outlines for decorations

# Preview every tile even when its device or entity is missing.
# Thermostat, power station, laundry, and room badges render with
# placeholder values and a dashed outline so you can position them.
# debug_show_tiles: true

# --- Testing Sky Gradients ---
# Override sun elevation to preview different times of day:
# test_elevation: -20   # Deep night
# test_elevation: -6    # Civil twilight (deep blue)
# test_elevation: -2    # Pre-dawn/post-dusk (blue-purple)
# test_elevation: 0     # Sunrise/Sunset horizon (orange begins)
# test_elevation: 2     # Golden hour (intense orange/pink)
# test_elevation: 6     # Late golden hour (transitioning to day)
# test_elevation: 30    # Midday (clear blue sky)
```

## Position Reference

All positions use **percentages**:
- `x: 0` = left edge, `x: 100` = right edge
- `y: 0` = top edge, `y: 100` = bottom edge

Use debug modes to help with positioning overlays.

## Required Images

Place images in your configured `image_path`. In Home Assistant, that usually means creating a folder under `/config/www/` such as `/config/www/house-card-images/`. Keep that folder outside `/local/community/house-card/` so HACS updates do not remove it. Naming convention:
```
{season}_{timeofday}.png
{season}_{weather}_{timeofday}.png
winter_xmas_{timeofday}.png
```

Examples:
- `summer_day.png`
- `winter_night.png`
- `autumn_rainy_day.png`
- `winter_xmas_night.png`

## Changelog

### v2.1.17
- Drop the aircraft `has_landed` fallback; Flightradar24 2.8.0 removes that attribute and `on_ground` alone marks grounded aircraft

### v2.1.16
- Add a Debug option, **Preview All Tiles**, that shows the thermostat, power station, laundry, and room badges with placeholder values so they can be positioned before their devices exist
- Mark preview tiles with a dashed outline and keep configured-but-offline appliances visible while previewing
- Treat a room whose entity is missing or non-numeric as having no reading instead of throwing

### v2.1.15
- Make room badges, window lights, and navigation hotspots buttons that work with keyboard, switch access, and voice control
- Give the long-press menus real menu semantics with arrow-key navigation, Escape to close, and focus returned to the badge
- Scroll long entity menus normally on touch instead of toggling an item on touch-down
- Keep badges, window lights, and menus working after editing the card configuration
- Cut the per-state work that scanned every entity on each Home Assistant update, and stop rebuilding navigation links on each update
- Escape entity-provided text in the power-station tile, and follow the active Home Assistant theme in dialogs and menus
- Respect reduced motion for decoration animations, gaming-mode glow, and the power spark icon
- Keep the editor slider focused while dragging, and stop the countdown presets from restyling other dashboard buttons

### v2.1.14
- Redraw the washer and dryer as crisp inline SVG appliances with a control panel, porthole door, and feet
- Give the washer a water line and wash swirl and the dryer amber heat arcs so the two machines read apart at a glance

### v2.1.13
- Hide a laundry appliance as soon as its status becomes offline or unavailable, showing only the machines that are online
- Remove the laundry box entirely when every configured appliance is offline
- Close an open appliance dialog when its machine goes offline and return focus only when a tile still exists
- Keep the one-appliance tile compact with a capped machine drawing and a singular group label

### v2.1.12
- Give the compact two-row appliance tile breathing room: 3px above the divider when idle and 2px for the progress bar when running
- Hide the empty progress track on offline/unknown appliances in the narrow tile layout
- Slim the narrow-layout progress bar to 2px and tighten the compact labels so nothing sits on the divider

### v2.1.11
- Add AC, USB, and DC output switches to the power-station popup
- Show each switch's live state, disable it when the entity is unavailable, and hide outputs the device does not expose
- Keep the popup in sync when battery, charging time, or any output switch changes

### v2.1.10
- Replace the power-station popup's flight route with a battery-first layout: state chip, battery percentage and bar, and a remaining/charging-time caption
- Show input and output power with spaced units and put AC, USB, and DC output states in one row
- Stop reporting Idle, Charging, or Discharging when the flow sensors are unavailable; hide the state chip instead
- Give the power-station popup the appliance dialog's live updates and 36px device-page link target

### v2.1.9
- Show `left` after the remaining time so the large hero number reads unambiguously
- Keep total time in the metrics and state only the percentage under the progress bar
- Compact the dialog (three metric columns on wide dialogs, tighter spacing, shorter device-page link) so short cards no longer show a scrollbar

### v2.1.8
- Rework the appliance dialog around one progress hero: status, remaining time, and a progress bar
- Show readable door, temperature, energy, water, and spin-speed values with units
- Drop the program → phase route and omit raw numeric program/phase IDs
- Reflow the metrics into two columns (one on narrow cards) and enlarge the close button and device-page link targets

### v2.1.7
- Fix clicking the power-station tile immediately closing its dialog
- Make the power-station dialog behave like the flight dialogs: click the tile again to close, focus returns to the tile, and `aria-expanded` tracks the state
- Make the power-station tile keyboard accessible with Enter and Space to open, Escape to close, and a visible focus ring
- Keep long-press opening the power menu instead of the dialog

### v2.1.6
- Open power-station details in the same dialog box as flights and appliances when the tile is clicked
- Show input and output power, status, battery, remaining time, temperature, and AC/USB output state
- Add a device page link, live updates, and the shared close, Escape, and outside-click behavior
- Replace the previous `browser_mod` / More Info popup fallback for tile clicks

### v2.1.5
- Lay out the power-station tile like the appliance tiles: power-station icon on the left, stats above, battery bar and percentage at the bottom
- Shorten the power labels to `I` and `O` and tighten spacing so long titles and values fit on small tiles

### v2.1.4
- Give the power-station tile a full-width battery progress bar with the percentage beside it
- Label the power row IN and OUT and raise the smallest tile text to 9px
- Keep each row on one line, clip the tile cleanly, and hide the temperature below 120px wide
- Truncate long power-station titles with an ellipsis instead of overflowing

### v2.1.3
- Replace the tiny progress ring with a legible linear progress bar under each appliance
- Show only the useful value beneath each name: remaining time while running or paused, otherwise Done, Idle, Offline, or the status
- Keep 9px minimum text and switch to stacked rows on narrow tiles so names and times no longer truncate
- Hide the machine drawing on very narrow tiles so the text keeps full width

### v2.1.2
- Open an appliance details dialog when tapping the washer or dryer, reusing the flight dialog box
- Show the selected program, phase, status, progress, remaining time, temperature, door, energy, water, and spin speed where available
- Keep the dialog in sync with live state and close it with the close button, Escape, or a click outside
- Add an "Open in Home Assistant" action for the appliance controls

### v2.1.1
- Shrink the washer and dryer tile to a compact 24% x 16% default, with 16-100% width and 10-50% height sliders
- Scale the machine, door, and progress ring with the tile so they stay straight and centered at any size
- Show status and remaining time on one line and stop reserving space when remaining time is hidden

### v2.1.0
- Replace the washer and dryer entity pickers with ConnectLife device selectors; status, remaining time, total program time, and the start button are discovered from the selected devices
- Derive cycle progress from remaining and total program time while a cycle runs
- Show remaining time only during an active cycle and treat an `end` status as complete
- Note: `washer_device_id` and `dryer_device_id` replace the previous `washer_*` and `dryer_*` entity options

### v2.0.10
- Give the washer and dryer tile its own visual-editor section with position and size sliders matching the power-station tile
- Let the tile's Height slider resize the tile below its previous 84 px floor
- Fix the tile showing a partial progress ring when no progress entity is configured; idle and unavailable appliances now show an empty ring
- Apply `badge_blur: false` to the washer and dryer tile
- Warn when a configured washer or dryer entity is missing from Home Assistant

### v2.0.9
- Add an optional side-by-side washer and dryer tile with explicitly mapped status, progress, remaining-time, and controls entities
- Animate washer and dryer visuals from their current states, show a truthful progress ring, and honor reduced-motion preferences
- Add tile placement controls to the visual editor and document ConnectLife configuration

### v2.0.8
- Add `seasonal_particle_fps` (10-60, default 60) to cap the visual update rate of CSS-rendered leaves and petals
- Add the seasonal FPS slider to the Performance editor section

### v2.0.7
- Add a Performance section to the visual editor: animation FPS, canvas resolution scale, and badge glass blur
- Add `canvas_resolution` (0.5-1.0) to scale the canvas backing store down for high-DPI displays
- Add `badge_blur` to disable backdrop-filter on badges, thermostat, power tile, and flight dialog when blur over animated layers costs GPU time
- Cap canvas device-pixel ratio at 2x

### v2.0.6
- Replace the canvas leaf/petal layer with CSS-composited DOM particles: smooth at display refresh rate with no extra canvas frames or compositing work
- Let leaf-only scenes idle the sky canvas instead of keeping it awake for the particles

### v2.0.5
- Cut the leaf layer's fill cost: CSS-pixel-resolution canvas and per-leaf dirty-rect clearing instead of a full-screen clear every frame

### v2.0.4
- Move autumn leaves and spring petals onto a dedicated 60 fps canvas layer, keeping them smooth while the sky scene stays on its 12-30 fps budget

### v2.0.3
- Cap canvas animation FPS (new `animation_fps` option, default 30) and throttle per scene: rain/snow/lightning 30 fps, aurora/seasonal 24 fps, clouds 20 fps, clear night 12 fps
- Update aircraft marker positions with GPU transforms at 20 fps instead of layout-affecting `left`/`top` writes every frame
- Remove the per-frame aurora shadow blur and halve its path sampling resolution
- Skip aircraft attribute parsing and hashing when the FlightRadar24 entity object is unchanged
- Stop unrelated Home Assistant state updates from forcing extra full canvas frames while the scene is idle

### v2.0.2
- Move the power station device picker and Oukitel integration ID into the Power Station Tile section of the visual editor

### v2.0.1
- Move numeric sliders in the visual editor (appearance, thermostat position, shooting-star frequency, particle density, rain intensity) out of two-column grids so they use clean full-width rows
- Migrate pre-1.43.14 shooting-star frequency values (below 0.1) to the 0-10 editor scale

### v2.0.0
- Render weather effects at the device pixel ratio, so rain, clouds, stars, and glows stay sharp on HiDPI displays
- Make every animation time-based so speed, spawning, fading, and lightning are identical at 60 Hz and 120 Hz
- Pre-render clouds, fog, sun/moon glows, and sun rays as cached sprites instead of creating radial gradients every frame
- Cache wind, cloud coverage, sun elevation, and image-selection inputs; stop recomputing image candidates on every state change
- Report card size and grid options to Home Assistant; expose cloud coverage, wind, sun elevation, and moon sensors in the visual editor
- Add configuration validation with warnings and fall back to defaults for invalid values
- Fall back to the weather entity's cloud_coverage attribute; convert wind speed units to km/h automatically
- Handle hail, dry lightning, windy, and exceptional weather states; keep rain and snow particles in separate pools
- Resolve background-image load races; guard against out-of-order loads
- Render idle scenes at 1 fps and honor prefers-reduced-motion by skipping animated weather effects

### v1.43.19
- Stop cloud drift when the wind speed is zero; other weather effects keep their minimum animation speed

### v1.43.18
- Confine clouds to the top 2-22% of the card height so they stop covering the upper half

### v1.43.17
- Spread the initial cloud fill across the full width and upper sky instead of streaming every cloud from one edge as a single clump
- Give each cloud a randomized drift speed so the formation stretches apart over time

### v1.43.16
- Ease cloud density and fog intensity toward their targets so weather changes fade instead of popping
- Spawn, retire, and fade clouds individually; retire the clouds nearest the edge first and remove them only after they fade
- Tint clouds darker at night and in precipitation or fog states
- Drive fog population and opacity by cloud coverage and move fog with the wind direction

### v1.43.15
- Scale cloud density linearly with cloud coverage (5 clouds at 0%, 10 at 100%) instead of stepped thresholds

### v1.43.14
- Rescale the shooting-star frequency, seasonal particle density, and rain intensity sliders to a 0-10 range with the previous default at 10, enabling much finer low-end control
- Note: existing explicit values for these three options are interpreted on the new 0-10 scale and must be rescaled

### v1.43.13
- Add visual-editor sliders for shooting-star frequency, seasonal particle density, and rain intensity

### v1.43.12
- Remove the non-functional `language` setting from the card config, visual editor, and documentation

### v1.43.11
- Remove the dotted contrail trail drawn behind live aircraft markers

### v1.43.10
- Soften aircraft markers against the background while keeping hover and keyboard-focus states clear

### v1.43.9
- Show airline and aircraft model in the two-column flight stats, with concise origin and destination names

### v1.43.8
- Match the flight dialog's grey popup styling and show full origin and destination airport names with IATA codes

### v1.43.7
- Replace the aircraft hover label with a top-layer click dialog showing the callsign, airport route, altitude, direction, and Flightradar24 link

### v1.43.6
- Use a flame for heat and a power-off icon for off thermostat modes; keep auto labeled

### v1.43.5
- Reduce the thermostat badge width while keeping current and set temperatures clear

### v1.43.4
- Move aircraft paths closer to the top edge while keeping their click targets usable

### v1.43.3
- Keep aircraft paths close to the top edge to avoid overlapping house details

### v1.43.2
- Show plane-only FlightRadar24 markers with callsigns on hover and flight details on click

## License

MIT

---

<p align="center">
  <i>Transform your Home Assistant dashboard into a living visualization of your smart home.</i>
</p>
