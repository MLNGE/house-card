/**
 * House Card (Interactivity)
 * * FEAT: Click badges to open 'More Info' dialog.
 * * FEAT: Full Width Support (Sections View).
 * * FEAT: Global Scale & Y-Offset.
 * * FEAT: Humidity & Custom Units.
 * * FEAT: Moon phases with realistic rendering.
 * * FEAT: Shooting stars at night.
 * * FEAT: Seasonal particles (autumn leaves, spring petals).
 * * FEAT: Sun rendering with realistic atmospheric design.
 * * FEAT: Dynamic sky gradients with smooth sunrise/sunset transitions.
 * * FEAT: Badge icon flip (individual per badge).
 * * FEAT: Long-press window lights for bubble card popup with brightness & timer controls.
 * * FEAT: Quick 15, 30, and 45 minute countdown presets for switches.
 * * FEAT: Aurora borealis animation triggered by NOAA aurora visibility sensor.
 * * FEAT: FlightRadar24 aircraft show flight details and tracking link on click.
 * * FIX: Moon phase now renders actual illumination percentage.
 * * PERF: Throttle badge and window light updates (skip if unchanged).
 * * PERF: Sky gradient caching to prevent recreating on every frame.
 *
 * @version 2.1.16
 */

// ═══════════════════════════════════════════════════════════════════════════════
// CONSTANTS
// ═══════════════════════════════════════════════════════════════════════════════

const DEFAULT_IMAGE_PATH = "/local/house-card-images/";
const LEGACY_IMAGE_PATH = "/local/community/house-card/images/";
const RAIN_STATES = new Set(['rainy', 'pouring', 'hail']);
const SNOW_STATES = new Set(['snowy', 'snowy-rainy']);
const LIGHTNING_STATES = new Set(['lightning', 'lightning-rainy']);
const FOG_STATES = new Set(['fog']);
const CLOUD_STATES = new Set([
    'partlycloudy', 'cloudy', 'rainy', 'pouring', 'hail', 'lightning', 'lightning-rainy',
    'snowy', 'snowy-rainy', 'fog', 'windy', 'windy-variant', 'exceptional'
]);

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
}

// Known new moon: January 29, 2025 12:36 UTC (verified astronomical data)
const KNOWN_NEW_MOON_MS = Date.parse('2025-01-29T12:36:00Z');
const SYNODIC_MONTH_DAYS = 29.530588853;
function migrateEffectScales(config) {
    const migrated = { ...config };
    const frequency = Number(migrated.shooting_star_frequency);
    // Values below 0.1 belong to the pre-1.43.14 0-0.02 scale.
    if (Number.isFinite(frequency) && frequency > 0 && frequency < 0.1) {
        migrated.shooting_star_frequency = Math.min(10, Math.round((frequency / 0.002) * 10) / 10);
    }
    return migrated;
}

const NUMERIC_CONFIG_KEYS = [
    'scale', 'background_zoom', 'badge_opacity', 'image_x_offset', 'image_y_offset',
    'moon_position_x', 'moon_position_y', 'moon_size', 'sun_position_x', 'sun_position_y',
    'sun_size', 'aurora_intensity', 'rain_intensity', 'seasonal_particle_density',
    'shooting_star_frequency', 'thermostat_x', 'thermostat_y', 'animation_fps', 'canvas_resolution', 'seasonal_particle_fps',
    'laundry_tile_x', 'laundry_tile_y', 'laundry_tile_width', 'laundry_tile_height'
];
const POWER_STATION_SUFFIXES = [
    { suffix: "ac_charge_limit", domain: "number", label: "AC Charge Limit", icon: "mdi:current-ac" },
    { suffix: "ac_input_power", domain: "sensor", label: "AC Input", icon: "mdi:power-plug" },
    { suffix: "ac_output_power", domain: "sensor", label: "AC Output", icon: "mdi:power-socket-eu" },
    { suffix: "ac_output", domain: "switch", label: "AC Output", icon: "mdi:power" },
    { suffix: "battery", domain: "sensor", label: "Battery", icon: "mdi:battery" },
    { suffix: "bms_version", domain: "sensor", label: "BMS Version", icon: "mdi:chip" },
    { suffix: "charging_time", domain: "sensor", label: "Charging Time", icon: "mdi:timer-sand" },
    { suffix: "dc_car_output_power", domain: "sensor", label: "DC Car Output", icon: "mdi:car-electric" },
    { suffix: "dc_input_power", domain: "sensor", label: "DC Input", icon: "mdi:current-dc" },
    { suffix: "dc_output", domain: "switch", label: "DC Output", icon: "mdi:power" },
    { suffix: "usb_output", domain: "switch", label: "USB Output", icon: "mdi:usb" },
    { suffix: "inverter_version", domain: "sensor", label: "Inverter Version", icon: "mdi:chip" },
    { suffix: "output_frequency", domain: "select", label: "Output Frequency", icon: "mdi:sine-wave" },
    { suffix: "output_voltage", domain: "select", label: "Output Voltage", icon: "mdi:sine-wave" },
    { suffix: "remaining_time", domain: "sensor", label: "Remaining Time", icon: "mdi:timer-outline" },
    { suffix: "temperature", domain: "sensor", label: "Temperature", icon: "mdi:thermometer" },
    { suffix: "total_input_power", domain: "sensor", label: "Total Input", icon: "mdi:transmission-tower-import" },
    { suffix: "total_output_power", domain: "sensor", label: "Total Output", icon: "mdi:transmission-tower-export" }
];

const LAUNDRY_ENTITY_SUFFIXES = {
    status: 'machine_status',
    remaining: 'remaining_time_of_selected_program',
    total: 'selected_program_total_time',
    start: 'start'
};

const POWER_STATION_SUFFIXES_BY_LENGTH = POWER_STATION_SUFFIXES
    .map((item) => item.suffix)
    .sort((a, b) => b.length - a.length);

// ═══════════════════════════════════════════════════════════════════════════════
// HOUSE CARD CLASS
// ═══════════════════════════════════════════════════════════════════════════════

class HouseCard extends HTMLElement {

    // ───────────────────────────────────────────────────────────────────────────
    // LIFECYCLE & CONFIGURATION
    // ───────────────────────────────────────────────────────────────────────────

    constructor() {
      super();
      this.attachShadow({ mode: 'open' });
      this._hass = null;
      this._config = {};
      this._animationFrame = null;
      this._idleTimer = null;
      this._lastFrameAt = 0;
      this._lastDrawAt = 0;
      this._animationFps = 30;
      this._frameInterval = 1000 / 30;
      this._lastAircraftDomAt = 0;
      this._lastAircraftEntity = undefined;
      this._canvas = null;
      this._ctx = null;
      this._canvasWidth = 0;
      this._canvasHeight = 0;
      this._canvasDpr = 0;
      this._canvasScale = 1;
      this._canvasRenderScale = 0;
      this._resizeObserver = null;
      this._reduceMotion = false;
      this._motionQuery = null;
      this._handleMotionChange = null;
      
      this._rainParticles = []; this._snowParticles = []; this._clouds = []; this._stars = []; this._fogParticles = [];
      this._rainAccumulator = 0; this._snowAccumulator = 0; this._fogAccumulator = 0; this._cloudAccumulator = 0;
      this._cloudDensity = 0; this._fogLevel = 0;
      this._cloudsPrimed = false;
      this._lightningTimer = 0; this._flashOpacity = 0; this._lightningBolt = null;
      
      // Shooting stars
      this._shootingStars = [];
      this._shootingStarCooldown = 0;
      
      // Aurora borealis
      this._auroraWaves = [];
      this._auroraTime = 0;
      this._auroraInitialized = false;
      
      // Seasonal particles (leaves, petals) are DOM/CSS animated
      this._seasonalLayerSignature = '';
      this._seasonalLayerActive = false;
      this._seasonalSvgCache = new Map();
      
      // Moon tracking
      this._moonGlowPhase = 0;
      
      // Sun tracking
      this._sunGlowPhase = 0;
      this._sunRayRotation = 0;
      
      // Sky gradient caching
      this._lastSunElevation = null;
      this._cachedSkyGradient = null;

      // Environment (wind, coverage, sun) caching
      this._env = null;
      this._envAt = 0;

      // Background image selection caching
      this._imageKey = null;
      this._imageCandidates = null;
      this._imageRequestId = 0;

      // Rendering caches
      this._spriteCache = new Map();
      this._warnedEntities = new Set();
      
      // Badge update throttling
      this._lastBadgeData = null;
      
      // Badge long press tracking
      this._longPressTimer = null;
      this._longPressTriggered = false;
      
      // Window lights update throttling
      this._lastWindowLightsData = null;
    this._lastPowerStationData = null;
    this._lastPowerStationPos = null;
    this._lastLaundryConfig = null;
    this._lastLaundryStatuses = { washer: null, dryer: null };
    this._laundryContainer = null;
    this._lastThermostatBadgeData = null;
    this._lastThermostatBadgePos = null;
    this._lastAircraftData = null;
    this._aircraftFlights = [];
    this._aircraftPreviousFlights = [];
    this._aircraftBounds = null;
    this._aircraftUpdatedAt = 0;
    this._aircraftInterpolationDuration = 0;

    this._aircraftLayer = null;
    this._aircraftTargets = new Map();
    this._selectedAircraftId = null;

      // Cross-render state (reset in setConfig before _render)
      this._deviceEntityCache = new Map();
      this._deviceEntityCacheRef = null;
      this._navLinksHash = null;
      this._openMenu = null;
      this._skyGradientLayer = null;
      this._lastBadgeOpacity = null;
      
      // Visibility tracking
      this._isVisible = false;
      this._intersectionObserver = null;
      this._handleVisibilityChange = this._onVisibilityChange.bind(this);
    }
  
    static getConfigElement() {
      return document.createElement("house-card-editor");
    }

    static getStubConfig() {
      return {
        scale: 1.0,
        background_zoom: 1.0,
        image_x_offset: 0,
        image_y_offset: 0,   
        image_path: DEFAULT_IMAGE_PATH,
        weather_entity: "weather.forecast_home",
        season_entity: "sensor.season",
        sun_entity: "sun.sun",
        sun_elevation_entity: null,  // Optional: sensor.sun_solar_elevation
        moon_entity: "sensor.moon_phase",
        moon_position_x: 85,
        moon_position_y: 15,
        moon_size: 1.0,
        moon_glow: true,
        sun_position_x: 15,
        sun_position_y: 20,
        sun_size: 1.0,
        sun_glow: true,
        sun_rays: true,
        sky_gradient: true,
        sky_gradient_intensity: 0.8,
        shooting_stars: true,
        shooting_star_frequency: 1,
        seasonal_particles: true,
        seasonal_particle_density: 10,
        rain_intensity: 10,
        animation_fps: 30,
        canvas_resolution: 1,
        seasonal_particle_fps: 60,
        badge_blur: true,
        aurora_entity: null,  // Optional: binary_sensor for NOAA aurora visibility
        aurora_intensity: 0.75,
        aircraft_entity: "sensor.flightradar24_current_in_area",
        badge_opacity: 0.75,
        cloud_coverage_entity: "sensor.openweathermap_cloud_coverage",
        party_mode_entity: "input_boolean.gaming_mode",
        thermostat_entity: null,
        thermostat_title: "",
        thermostat_x: 50,
        thermostat_y: 50,
        power_station_device_id: null,
        power_station_x: 26,
        power_station_y: 84,
        power_station_width: 34,
        power_station_height: 18,
        washer_device_id: null,
        dryer_device_id: null,
        laundry_tile_x: 72,
        laundry_tile_y: 82,
        laundry_tile_width: 24,
        laundry_tile_height: 16,
        rooms: [
            { name: "Living Room", entity: "sensor.salon_temp", humidity_entity: "sensor.salon_humidity", co2_entity: "sensor.salon_co2", x: 50, y: 50 },
            { name: "Power", entity: "sensor.power", x: 20, y: 80, unit: "W", decimals: 0 }
        ],
        window_glow_intensity: 1.0,
        window_glow_size: 1.0,
        window_glow_color: "#FFA64D",
        window_lights: [
            { entity: "light.living_room", x: 25, y: 60, width: 8, height: 10, color: "#FFA500" }
        ],
        nav_links: [
            { path: "/lovelace/garage", x: 80, y: 70, width: 15, height: 20, icon: "mdi:garage" }
        ],
        decorations: []
      };
    }

    // --- Layout metadata for Sections and Masonry views ---
    getCardSize() {
        return 8;
    }

    getGridOptions() {
        return {
            columns: 12,
            rows: 8,
            min_columns: 6,
            min_rows: 4
        };
    }

    _validateConfig(config) {
        if (config !== undefined && config !== null && (typeof config !== 'object' || Array.isArray(config))) {
            throw new Error('house-card: configuration must be a YAML object.');
        }
        const incomingConfig = config || {};
        ['rooms', 'window_lights', 'nav_links', 'decorations'].forEach((key) => {
            if (incomingConfig[key] !== undefined && !Array.isArray(incomingConfig[key])) {
                console.warn(`house-card: "${key}" must be a list; ignoring the configured value.`);
            }
        });
        NUMERIC_CONFIG_KEYS.forEach((key) => {
            if (incomingConfig[key] !== undefined && !Number.isFinite(Number(incomingConfig[key]))) {
                console.warn(`house-card: "${key}" must be a number.`);
            }
        });
        if (incomingConfig.image_path !== undefined && typeof incomingConfig.image_path !== 'string') {
            console.warn('house-card: "image_path" must be a string.');
        }
    }

        setConfig(config) {
            this._validateConfig(config);
            const incomingConfig = migrateEffectScales(config || {});
            const defaults = this.constructor.getStubConfig();
            const normalizedConfig = { ...defaults, ...incomingConfig };
            normalizedConfig.rooms = Array.isArray(incomingConfig.rooms) ? incomingConfig.rooms : [];
            ['window_lights', 'nav_links', 'decorations'].forEach((key) => {
                if (!Array.isArray(normalizedConfig[key])) {
                    normalizedConfig[key] = Array.isArray(defaults[key]) ? defaults[key] : [];
                }
            });
            NUMERIC_CONFIG_KEYS.forEach((key) => {
                if (incomingConfig[key] !== undefined && !Number.isFinite(Number(incomingConfig[key]))) {
                    normalizedConfig[key] = defaults[key];
                }
            });
            if (incomingConfig.image_path !== undefined && typeof incomingConfig.image_path !== 'string') {
                normalizedConfig.image_path = defaults.image_path;
            }
            ['power_station_device_id', 'washer_device_id', 'dryer_device_id'].forEach((key) => {
                const value = normalizedConfig[key];
                if (value && typeof value === 'object') {
                    normalizedConfig[key] = value.device_id || value.id || null;
                }
                if (typeof normalizedConfig[key] === 'string' && normalizedConfig[key].trim().startsWith('<')) {
                    normalizedConfig[key] = null;
                }
            });
            if (!normalizedConfig.image_path && normalizedConfig.image) {
                normalizedConfig.image_path = normalizedConfig.image;
            }
            this._config = normalizedConfig;
            this._imageKey = null;
            this._imageCandidates = null;
            this._imageRequestId++;
            this._env = null;
            this._envAt = 0;
            this._lastSunElevation = null;
            this._lastAircraftEntity = undefined;
            const configuredFps = Number(normalizedConfig.animation_fps);
            this._animationFps = Number.isFinite(configuredFps)
                ? Math.min(60, Math.max(5, configuredFps))
                : 30;
            this._frameInterval = 1000 / this._animationFps;
            const configuredResolution = Number(normalizedConfig.canvas_resolution);
            this._canvasScale = Number.isFinite(configuredResolution)
                ? Math.min(1, Math.max(0.5, configuredResolution))
                : 1;
            this._canvasDpr = -1;
            this._reduceMotion = this._prefersReducedMotion();
            this._decorationsRendered = false; // Reset so decorations re-render on config change
            this._lastPowerStationData = null;
            this._lastPowerStationPos = null;
            this._lastLaundryConfig = null;
            this._lastThermostatBadgeData = null;
            this._lastThermostatBadgePos = null;
            this._badgesDelegated = false;
            this._windowLightsDelegated = false;
            this._navLinksDelegated = false;
            this._powerStationHandlersAttached = false;
            this._lastBadgeData = null;
            this._lastWindowLightsData = null;
            this._navLinksHash = null;
            this._seasonalLayerSignature = '';
            this._laundryContainer = null;
            this._skyGradientLayer = null;
            this._currentImageUrl = null;
            this._deviceEntityCache.clear();
            this._closeOpenMenu();
            if (this._resizeObserver) {
                this._resizeObserver.disconnect();
                this._resizeObserver = null;
            }
            this._render();
            if (this._hass) this._updateData();
        }
  
    set hass(hass) {
      if (hass === this._hass) return;
      this._hass = hass;
      this._updateData();
    }
  
    connectedCallback() {
      if (this.shadowRoot && !this._resizeObserver) {
          const card = this.shadowRoot.querySelector('.card');
          if (card) {
              this._resizeObserver = new ResizeObserver(() => this._resizeCanvas());
              this._resizeObserver.observe(card);
          }
      }
      // Listen for tab visibility changes
      document.addEventListener('visibilitychange', this._handleVisibilityChange);
      this._reduceMotion = this._prefersReducedMotion();
      if (this._motionQuery?.addEventListener && !this._handleMotionChange) {
        this._handleMotionChange = (event) => {
          this._reduceMotion = event.matches;
          this._ensureAnimation();
        };
        this._motionQuery.addEventListener('change', this._handleMotionChange);
      }
      
      // IntersectionObserver to detect when card is visible in viewport
      // This handles HA view switching better than visibility events
      if (!this._intersectionObserver) {
        this._intersectionObserver = new IntersectionObserver((entries) => {
          entries.forEach(entry => {
            const wasVisible = this._isVisible;
            this._isVisible = entry.isIntersecting;
            this._updateDehumidifierFanVisibility();
            
            if (this._isVisible && !wasVisible) {
              // Card just became visible - restart animation
              this._restartAnimation();
            } else if (!this._isVisible && wasVisible) {
              // Card is now hidden - stop animation
              this._stopAnimation();
            }
          });
        }, { threshold: 0.1 });
        this._intersectionObserver.observe(this);
      }
      this._updateDehumidifierFanVisibility();
    }
  
    disconnectedCallback() {
      if (this._resizeObserver) {
        this._resizeObserver.disconnect();
        this._resizeObserver = null;
      }
      if (this._intersectionObserver) {
        this._intersectionObserver.disconnect();
        this._intersectionObserver = null;
      }
      this._isVisible = false;
      this._updateDehumidifierFanVisibility();
      this._stopAnimation();
      this._closeOpenMenu();
      if (this._longPressTimer) {
        clearTimeout(this._longPressTimer);
        this._longPressTimer = null;
      }
      document.removeEventListener('visibilitychange', this._handleVisibilityChange);
      if (this._motionQuery?.removeEventListener && this._handleMotionChange) {
        this._motionQuery.removeEventListener('change', this._handleMotionChange);
      }
      this._motionQuery = null;
      this._handleMotionChange = null;
    }

    _onVisibilityChange() {
      this._updateDehumidifierFanVisibility();
      if (document.hidden) {
        this._stopAnimation();
      } else if (this._isVisible) {
        // Tab visible again and card is in viewport
        this._restartAnimation();
      }
    }

    _updateDehumidifierFanVisibility() {
      const badgesLayer = this.shadowRoot?.querySelector('.badges-layer');
      if (badgesLayer) {
        badgesLayer.classList.toggle('dehumidifier-fan-visible', this._isVisible && !document.hidden);
      }
      this._updateSeasonalLayerVisibility();
    }

    _stopAnimation() {
      if (this._animationFrame) {
        cancelAnimationFrame(this._animationFrame);
        this._animationFrame = null;
      }
      if (this._idleTimer) {
        clearTimeout(this._idleTimer);
        this._idleTimer = null;
      }
      this._lastFrameAt = 0;
      this._lastDrawAt = 0;
    }

    _restartAnimation() {
      // Don't restart if document is hidden or card is not visible
      if (document.hidden || !this._isVisible) return;
      
      // Cancel any existing frame first
      this._stopAnimation();
      
      // Restart if we have the necessary components
      if (this._canvas && this._ctx && this._hass) {
        this._resizeCanvas();
        if (this._stars.length === 0) this._initStars();
        this._animate();
      }
    }

    // ───────────────────────────────────────────────────────────────────────────
    // BACKGROUND IMAGE CALCULATION
    // ───────────────────────────────────────────────────────────────────────────

    _calculateImage() {
        const configuredPath = (this._config.image_path || "").trim();
        const pathCandidates = configuredPath
            ? [configuredPath]
            : this._currentImageUrl && this._currentImageUrl.startsWith(LEGACY_IMAGE_PATH)
                ? [LEGACY_IMAGE_PATH, DEFAULT_IMAGE_PATH]
                : [DEFAULT_IMAGE_PATH, LEGACY_IMAGE_PATH];
        const sunState = this._hass.states[this._config.sun_entity || 'sun.sun']?.state || 'above_horizon';
        const timeOfDay = this._config.test_time_of_day || (sunState === 'below_horizon' ? 'night' : 'day');

        const now = new Date();
        const month = now.getMonth() + 1;
        const day = now.getDate();
        if ((month === 12 && day >= 14) || (month === 1 && day <= 14)) {
            return pathCandidates.map((path) => `${path}winter_xmas_${timeOfDay}.png`);
        }

        let season = this._config.test_season_state || this._hass.states[this._config.season_entity]?.state || 'summer';
        season = season.toLowerCase();

        const wStateRaw = this._hass.states[this._config.weather_entity]?.state;
        let weatherSuffix = null;

        if (wStateRaw) {
            const s = wStateRaw.toLowerCase();
            if (['lightning', 'lightning-rainy'].includes(s)) weatherSuffix = 'lightning';
            else if (['rainy', 'pouring'].includes(s)) weatherSuffix = 'rainy';
            else if (['snowy', 'snowy-rainy'].includes(s)) weatherSuffix = 'snowy';
            else if (s === 'fog') weatherSuffix = 'fog';
        }

        if (weatherSuffix) {
            const configKey = `img_${season}_${timeOfDay}_${weatherSuffix}`;
            if (this._config[configKey] === true) {
                return pathCandidates.map((path) => `${path}${season}_${weatherSuffix}_${timeOfDay}.png`);
            }
        }
        return pathCandidates.map((path) => `${path}${season}_${timeOfDay}.png`);
    }

    // ───────────────────────────────────────────────────────────────────────────
    // DATA UPDATES & STATE MANAGEMENT
    // ───────────────────────────────────────────────────────────────────────────

    _warnMissingEntities() {
      const candidates = [
        ['weather_entity', this._config.weather_entity],
        ['season_entity', this._config.season_entity],
        ['sun_entity', this._config.sun_entity],
        ['moon_entity', this._config.moon_entity],
        ['cloud_coverage_entity', this._config.cloud_coverage_entity],
        ['wind_speed_entity', this._config.wind_speed_entity],
        ['wind_direction_entity', this._config.wind_direction_entity],
        ['aurora_entity', this._config.aurora_entity],
        ['aircraft_entity', this._config.aircraft_entity]
      ];
      candidates.forEach(([key, entityId]) => {
        if (!entityId || this._hass.states[entityId]) return;
        if (this._warnedEntities.has(entityId)) return;
        this._warnedEntities.add(entityId);
        console.warn(`house-card: ${key} "${entityId}" was not found in Home Assistant.`);
      });

      [['washer_device_id', this._config.washer_device_id], ['dryer_device_id', this._config.dryer_device_id]].forEach(([key, deviceId]) => {
        if (!deviceId || typeof deviceId !== 'string') return;
        const warnKey = `laundry:${key}:${deviceId}`;
        if (this._warnedEntities.has(warnKey)) return;
        if (this._resolveLaundryEntities(deviceId).status) return;
        this._warnedEntities.add(warnKey);
        console.warn(`house-card: ${key} "${deviceId}" has no ConnectLife machine status entity.`);
      });
    }

    _updateData() {
      const card = this.shadowRoot.querySelector('.card');
      if (!this._hass || !card) return;

      card.classList.toggle('no-backdrop-blur', this._config.badge_blur === false);
      this._warnMissingEntities();

      const imageKey = [
        this._config.image_path,
        this._config.test_time_of_day,
        this._config.test_season_state,
        this._config.test_weather_state,
        this._hass.states[this._config.sun_entity || 'sun.sun']?.state,
        this._hass.states[this._config.season_entity]?.state,
        this._hass.states[this._config.weather_entity]?.state,
        new Date().getMonth() + 1,
        new Date().getDate(),
        this._currentImageUrl?.startsWith(LEGACY_IMAGE_PATH) ? 'legacy' : 'default'
      ].join('|');
      if (imageKey !== this._imageKey) {
        this._imageKey = imageKey;
        this._imageCandidates = this._calculateImage();
      }
      const newImageCandidates = this._imageCandidates || this._calculateImage();
      const newImage = newImageCandidates[0];

      const badgeOpacity = Math.max(0.35, Number(this._config.badge_opacity ?? 0.75));
      if (this._currentImageUrl !== newImage || 
          this._lastXOffset !== this._config.image_x_offset ||
          this._lastYOffset !== this._config.image_y_offset ||
          this._lastScale !== this._config.scale ||
          this._lastBackgroundZoom !== this._config.background_zoom ||
          this._lastBadgeOpacity !== badgeOpacity) {

          this._currentImageUrl = newImage;
          this._lastXOffset = this._config.image_x_offset;
          this._lastYOffset = this._config.image_y_offset;
          this._lastScale = this._config.scale;
          this._lastBadgeOpacity = badgeOpacity;

          const bgEl = this.shadowRoot.querySelector('.bg-image');
          if (bgEl) {
              const requestId = ++this._imageRequestId;
              const loadImage = (index) => {
                  const candidate = newImageCandidates[index];
                  if (requestId !== this._imageRequestId) return;
                  const img = new Image();
                  img.onload = () => {
                      if (requestId !== this._imageRequestId) return;
                      this._currentImageUrl = candidate;
                      bgEl.style.backgroundImage = `url('${candidate}')`;
                      const xOffset = this._config.image_x_offset || 0;
                      const yOffset = this._config.image_y_offset || 0;
                      const bgZoom = this._config.background_zoom || 1.0;
                      bgEl.style.setProperty('--image-x-offset', `${xOffset}px`);
                      bgEl.style.setProperty('--image-y-offset', `${yOffset}px`);
                      bgEl.style.setProperty('--background-zoom', bgZoom);
                  };
                  img.onerror = () => {
                      if (requestId !== this._imageRequestId) return;
                      if (index + 1 < newImageCandidates.length) {
                          loadImage(index + 1);
                      }
                  };
                  img.src = candidate;
              };
              loadImage(0);
          }

          const card = this.shadowRoot.querySelector('.card');
          if (card) {
             const scale = this._config.scale || 1.0;
             card.style.setProperty('--badge-scale', scale);
             card.style.setProperty('--badge-opacity', badgeOpacity);
          }
      }

      const roomsData = this._config.rooms.map(r => {
        const s = this._hass.states[r.entity];
        const v = s ? parseFloat(s.state) : null;
        let hum = null;
        if (r.humidity_entity) {
            const hState = this._hass.states[r.humidity_entity];
            if (hState && !isNaN(parseFloat(hState.state))) hum = Math.round(parseFloat(hState.state));
        }
        let co2 = null;
        if (r.co2_entity) {
            const cState = this._hass.states[r.co2_entity];
            if (cState && !isNaN(parseFloat(cState.state))) co2 = Math.round(parseFloat(cState.state));
        }
        const dehumidifierState = r.dehumidifier_entity
            ? this._hass.states[r.dehumidifier_entity]?.state || null
            : null;
        return { ...r, value: v, humidity: hum, co2: co2, dehumidifier_state: dehumidifierState, valid: Number.isFinite(v) };
      });
      
      this._updateBadges(roomsData);
      this._updateWindowLights();
      this._updateThermostatBadge();
    this._updatePowerStationTile();
      this._updateLaundryTile();
      this._updateNavLinks();
      this._updateSeasonalParticles();
      if (!this._decorationsRendered) this._updateDecorations();
      this._handleGamingMode();
      this._handleDayNight();
      this._updateAircraft();

      // Refresh environment snapshots and restart rendering after state changes
      this._envAt = 0;
      this._reduceMotion = this._prefersReducedMotion();
      this._ensureAnimation();
    }

    _parseAircraftBounds(bounds) {
      const values = Array.isArray(bounds)
        ? bounds
        : typeof bounds === 'string'
          ? bounds.split(',')
          : [];
      if (values.length !== 4 || values.some((value) => value === null || value === undefined || String(value).trim() === '')) {
        return null;
      }

      const [north, south, west, east] = values.map(Number);
      if (
        ![north, south, west, east].every(Number.isFinite) ||
        north <= south ||
        east <= west ||
        north > 90 ||
        south < -90 ||
        west < -180 ||
        east > 180
      ) {
        return null;
      }

      return { north, south, west, east };
    }

    _updateAircraft() {
      const entityId = this._config.aircraft_entity;
      const entity = entityId ? this._hass.states[entityId] : null;
      if (entity === this._lastAircraftEntity) return;
      this._lastAircraftEntity = entity;
      const attributes = entity?.attributes;
      const bounds = this._parseAircraftBounds(attributes?.bounds);
      const isAvailable = entity && entity.state !== 'unknown' && entity.state !== 'unavailable';
      const flights = isAvailable && Array.isArray(attributes?.flights)
        ? attributes.flights.map((flight, index) => {
            if (!flight || typeof flight !== 'object') return null;

            const rawLatitude = flight.latitude;
            const rawLongitude = flight.longitude;
            if (
              rawLatitude === null ||
              rawLatitude === undefined ||
              rawLongitude === null ||
              rawLongitude === undefined ||
              String(rawLatitude).trim() === '' ||
              String(rawLongitude).trim() === ''
            ) {
              return null;
            }

            const latitude = Number(rawLatitude);
            const longitude = Number(rawLongitude);
            if (
              !Number.isFinite(latitude) ||
              !Number.isFinite(longitude) ||
              latitude < -90 ||
              latitude > 90 ||
              longitude < -180 ||
              longitude > 180
            ) {
              return null;
            }

            const onGround = flight.on_ground === true ||
              flight.on_ground === 1 ||
              String(flight.on_ground).toLowerCase() === 'true' ||
              String(flight.on_ground) === '1' ||
              flight.has_landed === true;
            if (onGround) return null;

            const heading = Number(flight.heading);
            const altitude = Number(flight.altitude);
            const rawId = flight.id ?? flight.callsign ?? flight.aircraft_registration ?? index;
            const id = String(rawId);
            const callsign = typeof flight.callsign === 'string' ? flight.callsign.trim() : '';
            const flightNumber = typeof flight.flight_number === 'string' ? flight.flight_number.trim() : '';
            const originCode = typeof flight.airport_origin_code_iata === 'string'
              ? flight.airport_origin_code_iata.trim().toUpperCase()
              : '';
            const destinationCode = typeof flight.airport_destination_code_iata === 'string'
              ? flight.airport_destination_code_iata.trim().toUpperCase()
              : '';
            const normalizeAirportName = (name, city) => {
              const value = typeof name === 'string' && name.trim()
                ? name.trim()
                : typeof city === 'string'
                  ? city.trim()
                  : '';
              return value.replace(/\bairport\b/gi, '').replace(/\s+/g, ' ').trim();
            };
            const originName = normalizeAirportName(
              flight.airport_origin_name,
              flight.airport_origin_city
            );
            const destinationName = normalizeAirportName(
              flight.airport_destination_name,
              flight.airport_destination_city
            );
            const pathSeed = Array.from(id).reduce(
              (seed, character) => (seed * 31 + character.charCodeAt(0)) >>> 0,
              0
            );
            const normalizedHeading = Number.isFinite(heading) ? ((heading % 360) + 360) % 360 : null;
            return {
              id,
              latitude,
              longitude,
              direction: normalizedHeading === null ? null : normalizedHeading < 180 ? 'east' : 'west',
              route: {
                startY: 0.035 + (pathSeed & 7) / 7 * 0.02,
                controlY: 0.035 + ((pathSeed >>> 3) & 7) / 7 * 0.025,
                endY: 0.035 + ((pathSeed >>> 6) & 7) / 7 * 0.02
              },
              callsign,
              flightNumber,
              airline: typeof flight.airline === 'string' ? flight.airline.trim() : '',
              aircraftModel: typeof flight.aircraft_model === 'string' ? flight.aircraft_model.trim() : '',
              originName,
              originCode,
              destinationName,
              destinationCode,
              trackingUrl: (callsign || flightNumber)
                ? `https://www.flightradar24.com/${encodeURIComponent(callsign || flightNumber)}${
                    flight.id === null || flight.id === undefined || String(flight.id).trim() === ''
                      ? ''
                      : `/${encodeURIComponent(String(flight.id).trim())}`
                  }`
                : '',
              altitude: flight.altitude !== null && flight.altitude !== undefined && Number.isFinite(altitude) && altitude >= 0
                ? altitude
                : null
            };
          }).filter(Boolean)
        : [];

      const dataHash = JSON.stringify({
        bounds,
        flights: flights.map((flight) => [
          flight.id,
          flight.latitude,
          flight.longitude,
          flight.direction,
          flight.callsign,
          flight.flightNumber,
          flight.airline,
          flight.aircraftModel,
          flight.originName,
          flight.originCode,
          flight.destinationName,
          flight.destinationCode,
          flight.trackingUrl,
          flight.altitude
        ])
      });
      if (dataHash === this._lastAircraftData) return;

      const now = Date.now();
      const elapsed = this._aircraftUpdatedAt ? now - this._aircraftUpdatedAt : 0;
      this._aircraftPreviousFlights = this._aircraftFlights;
      this._aircraftFlights = flights;
      this._aircraftBounds = bounds;
      this._aircraftInterpolationDuration = this._aircraftUpdatedAt
        ? Math.min(30000, Math.max(1000, elapsed || 10000))
        : 0;
      this._aircraftUpdatedAt = now;
      this._lastAircraftData = dataHash;
    }

    _drawAircraft(timestamp) {
      const width = this._canvasWidth;
      const height = this._canvasHeight;
      const bounds = this._aircraftBounds;
      if (!bounds || width <= 0 || height <= 0 || this._aircraftFlights.length === 0) {
        if (this._aircraftTargets.size) this._updateAircraftTargets([], width, height);
        return;
      }
      if (timestamp - this._lastAircraftDomAt < 40) return;
      this._lastAircraftDomAt = timestamp;

      const duration = this._aircraftInterpolationDuration;
      const reduceMotion = this._reduceMotion;
      const snapshotProgress = !reduceMotion && duration > 0
        ? Math.min(1, Math.max(0, (timestamp - this._aircraftUpdatedAt) / duration))
        : 1;
      const previousById = new Map(this._aircraftPreviousFlights.map((flight) => [flight.id, flight]));
      const aircraft = [];

      this._aircraftFlights.forEach((flight) => {
        const previous = previousById.get(flight.id) || flight;
        const latitude = previous.latitude + (flight.latitude - previous.latitude) * snapshotProgress;
        const longitude = previous.longitude + (flight.longitude - previous.longitude) * snapshotProgress;
        if (latitude < bounds.south || latitude > bounds.north || longitude < bounds.west || longitude > bounds.east) return;

        const direction = flight.direction || previous.direction || (longitude >= previous.longitude ? 'east' : 'west');
        const longitudeProgress = (longitude - bounds.west) / (bounds.east - bounds.west);
        const pathProgress = direction === 'east' ? longitudeProgress : 1 - longitudeProgress;
        const point = this._getAircraftPathPoint(flight.route, direction, pathProgress, width, height);
        aircraft.push({
          flight,
          direction,
          pathProgress,
          ...point,
          centerDistance: Math.hypot(point.x - width / 2, point.y - height / 2)
        });
      });

      aircraft.sort((a, b) => a.centerDistance - b.centerDistance);
      this._updateAircraftTargets(aircraft, width, height);
    }

    _getAircraftPathPoint(route, direction, progress, width, height) {
      const t = Math.min(1, Math.max(0, progress));
      const inverse = 1 - t;
      return {
        x: (direction === 'east' ? t : inverse) * width,
        y: (
          inverse * inverse * route.startY +
          2 * inverse * t * route.controlY +
          t * t * route.endY
        ) * height
      };
    }

    _createAircraftTarget() {
      const target = document.createElement('div');
      target.className = 'aircraft-target';
      target.innerHTML = `
        <button type="button" class="aircraft-target__button" aria-expanded="false">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5L21 16z"></path>
          </svg>
        </button>
      `;
      return target;
    }

    _updateAircraftTargets(aircraft, width, height) {
      if (!this._aircraftLayer) return;

      const activeIds = new Set();
      aircraft.forEach((plane) => {
        const { flight } = plane;
        activeIds.add(flight.id);
        let target = this._aircraftTargets.get(flight.id);
        if (!target) {
          target = this._createAircraftTarget();
          this._aircraftTargets.set(flight.id, target);
          this._aircraftLayer.appendChild(target);
        }

        const transform = `translate(-50%, -50%) translate3d(${plane.x}px, ${plane.y}px, 0)`;
        if (target._posKey !== transform) {
          target._posKey = transform;
          target.style.transform = transform;
        }
        const nearLeft = plane.x < 98;
        const nearRight = plane.x > width - 98;
        const alignLeft = nearLeft && (!nearRight || plane.x < width / 2);
        const alignRight = nearRight && (!nearLeft || plane.x >= width / 2);
        target.classList.toggle(
          'aircraft-target--left',
          alignLeft
        );
        target.classList.toggle(
          'aircraft-target--right',
          alignRight
        );
        const button = target._button || (target._button = target.querySelector('.aircraft-target__button'));
        const altitude = flight.altitude === null
          ? 'Not available'
          : `${Math.round(flight.altitude).toLocaleString()} ft`;
        const direction = plane.direction === 'east'
          ? 'Eastbound'
          : plane.direction === 'west'
            ? 'Westbound'
            : 'Not available';
        const callsign = flight.callsign || flight.flightNumber || 'Aircraft';
        const origin = flight.originName || flight.originCode;
        const destination = flight.destinationName || flight.destinationCode;
        const route = origin && destination
          ? `${origin} to ${destination}`
          : 'Route unavailable';
        const infoKey = `${callsign}|${route}|${altitude}|${direction}|${flight.airline}|${flight.aircraftModel}|${flight.trackingUrl}`;
        if (target.dataset.infoKey !== infoKey) {
          target.dataset.infoKey = infoKey;
          button.dataset.aircraftId = flight.id;
          button.setAttribute(
            'aria-label',
            `${callsign}, ${route}, altitude ${altitude}, ${direction}, airline ${flight.airline || 'not available'}, aircraft model ${flight.aircraftModel || 'not available'}. Show flight details.`
          );
        }

        const selected = this._selectedAircraftId === flight.id;
        const expanded = String(selected);
        if (button.getAttribute('aria-expanded') !== expanded) button.setAttribute('aria-expanded', expanded);
        target.classList.toggle('aircraft-target--selected', selected);
        const rotation = plane.direction === 'east' ? '90deg' : '-90deg';
        if (button._rotation !== rotation) {
          button._rotation = rotation;
          button.style.setProperty('--aircraft-rotation', rotation);
        }
        if (selected) this._updateAircraftDialog(flight, plane.direction);
      });

      this._aircraftTargets.forEach((target, id) => {
        if (activeIds.has(id)) return;
        target.remove();
        this._aircraftTargets.delete(id);
        if (this._selectedAircraftId === id) {
          this._selectedAircraftId = null;
          this._aircraftDialogLayer.hidden = true;
        }
      });
    }

    _setSelectedAircraft(id) {
      const previousId = this._selectedAircraftId;
      if (id !== null && this._selectedLaundryRole !== null) this._closeLaundryDialog(false);
      if (id !== null && this._powerDialogOpen) this._closePowerStationDialog(false);
      this._selectedAircraftId = id;
      this._aircraftTargets.forEach((target, targetId) => {
        const selected = targetId === id;
        target.querySelector('.aircraft-target__button').setAttribute('aria-expanded', String(selected));
        target.classList.toggle('aircraft-target--selected', selected);
      });
      this._aircraftDialogLayer.hidden = id === null;
      if (id !== null) {
        const flight = this._aircraftFlights.find((item) => item.id === id);
        if (flight) this._updateAircraftDialog(flight, flight.direction);
        this._aircraftDialogLayer.querySelector('.aircraft-dialog__close').focus();
      } else if (previousId !== null) {
        this._aircraftTargets.get(previousId)?.querySelector('.aircraft-target__button').focus();
      }
    }

    _updateAircraftDialog(flight, direction) {
      const callsign = flight.callsign || flight.flightNumber || 'Aircraft';
      const origin = flight.originName || flight.originCode;
      const destination = flight.destinationName || flight.destinationCode;
      const route = origin && destination
        ? `${origin} → ${destination}`
        : 'Route unavailable';
      const altitude = flight.altitude === null
        ? 'Not available'
        : `${Math.round(flight.altitude).toLocaleString()} ft`;
      const heading = direction === 'east'
        ? 'Eastbound'
        : direction === 'west'
          ? 'Westbound'
          : 'Not available';
      const dialog = this._aircraftDialogLayer.querySelector('.aircraft-dialog');
      const infoKey = `${callsign}|${origin}|${flight.originCode}|${destination}|${flight.destinationCode}|${altitude}|${heading}|${flight.airline}|${flight.aircraftModel}|${flight.trackingUrl}`;
      if (dialog.dataset.infoKey === infoKey) return;

      dialog.dataset.infoKey = infoKey;
      dialog.querySelector('.aircraft-dialog__callsign').textContent = flight.callsign
        ? `Callsign: ${callsign}`
        : `Flight: ${callsign}`;
      dialog.querySelector('.aircraft-dialog__origin').textContent = origin || 'Origin unavailable';
      dialog.querySelector('.aircraft-dialog__origin-code').textContent =
        flight.originCode && flight.originCode !== origin ? flight.originCode : '';
      dialog.querySelector('.aircraft-dialog__destination').textContent = destination || 'Destination unavailable';
      dialog.querySelector('.aircraft-dialog__destination-code').textContent =
        flight.destinationCode && flight.destinationCode !== destination ? flight.destinationCode : '';
      dialog.querySelector('.aircraft-dialog__route-arrow').hidden = !(origin && destination);
      dialog.querySelector('.aircraft-dialog__altitude').textContent = altitude;
      dialog.querySelector('.aircraft-dialog__direction').textContent = heading;
      dialog.querySelector('.aircraft-dialog__airline').textContent = flight.airline || 'Not available';
      dialog.querySelector('.aircraft-dialog__model').textContent = flight.aircraftModel || 'Not available';
      const trackingLink = dialog.querySelector('.aircraft-dialog__link');
      trackingLink.hidden = !flight.trackingUrl;
      if (flight.trackingUrl) trackingLink.href = flight.trackingUrl;
      else trackingLink.removeAttribute('href');
    }

    // ───────────────────────────────────────────────────────────────────────────
    // UI LAYER UPDATES (Badges, Windows, Nav, Decorations)
    // ───────────────────────────────────────────────────────────────────────────
  
    _updateBadges(rooms) {
      const container = this.shadowRoot.querySelector('.badges-layer');
      if (!container) return;

      // Throttle: rebuild only when badge data actually changed
      const badgeDataHash = rooms.map(r => 
        `${r.entity}:${r.value}:${r.humidity}:${r.co2}:${r.x}:${r.y}:${r.dehumidifier_entity}:${r.dehumidifier_state}`
      ).join('|');
      if (this._lastBadgeData === badgeDataHash && this._badgesDelegated) return;
      this._lastBadgeData = badgeDataHash;
      const debugTiles = this._config.debug_show_tiles === true;

      container.innerHTML = rooms.map((room, index) => {
        if (!room.valid && !debugTiles) return '';
        const top = room.y ?? 50; 
        const left = room.x ?? 50;

        const unit = room.unit !== undefined ? room.unit : '°';
        const decimals = room.decimals !== undefined ? room.decimals : 1;
        const displayVal = room.valid ? room.value.toFixed(decimals) : '—';
        
        let finalValueString = room.valid ? `${displayVal}${unit}` : displayVal;
        let labelValue = finalValueString;
        if (room.humidity !== null) {
            finalValueString += ` <span style="opacity:0.7; font-size: 0.9em;">|</span> ${room.humidity}%`;
            labelValue += `, humidity ${room.humidity}%`;
        }
        if (room.co2 !== null) {
            const co2Color = this._getCo2Color(room.co2);
            finalValueString += ` <span style="opacity:0.7; font-size: 0.9em;">|</span> <span style="color: ${co2Color}">${room.co2}<span style="font-size:0.7em">ppm</span></span>`;
            labelValue += `, CO2 ${room.co2} ppm`;
        }

        let visualHtml = '';
        let colorClass = '';

        if (!room.valid) {
            visualHtml = `<div class="badge-dot"></div>`;
        } else if (unit === 'W') {
            colorClass = 'is-power';
            visualHtml = `
                <svg class="spark-icon" viewBox="0 0 24 24" fill="#FFD700" aria-hidden="true">
                    <path d="M11 21l-1-7H4l9-12 1 7h6l-9 12z" />
                </svg>`;
        } else {
            colorClass = this._getTempColorClass(room.value);
            visualHtml = `<div class="badge-dot"></div>`;
        }

        const flipClass = room.flip_icon ? 'flip-icon' : '';
        const dehumidifierStatus = room.dehumidifier_state === 'on'
            ? 'on'
            : room.dehumidifier_state === 'off'
                ? 'off'
                : 'unavailable';
        const dehumidifierIndicator = room.dehumidifier_entity && dehumidifierStatus === 'on'
            ? `<span class="dehumidifier-indicator dehumidifier-indicator--${dehumidifierStatus}" role="img" aria-label="Dehumidifier ${dehumidifierStatus}" title="Dehumidifier ${dehumidifierStatus}"><svg class="dehumidifier-fan" viewBox="0 0 24 24" aria-hidden="true"><g class="dehumidifier-fan__rotor"><ellipse cx="12" cy="6.4" rx="2.4" ry="4.3"/><ellipse cx="12" cy="6.4" rx="2.4" ry="4.3" transform="rotate(120 12 12)"/><ellipse cx="12" cy="6.4" rx="2.4" ry="4.3" transform="rotate(240 12 12)"/><circle cx="12" cy="12" r="2"/></g></svg></span>`
            : '';
        const ariaLabel = `${room.name}, ${labelValue}. Open details.`;
        return `
          <button type="button" class="badge ${colorClass} ${flipClass}" data-index="${index}" data-entity="${escapeHtml(room.entity)}" aria-label="${escapeHtml(ariaLabel)}"${debugTiles && !room.valid ? ' data-preview="true"' : ''} style="top: ${top}%; left: ${left}%;">
            ${visualHtml}
            ${dehumidifierIndicator}
            <span class="badge-content">
              <span class="badge-name">${escapeHtml(room.name)}</span>
              <span class="badge-val">${finalValueString}</span>
            </span>
          </button>`;
      }).join('');

      // Event delegation (once per container; reset in setConfig)
      if (!this._badgesDelegated) {
          let pressedIndex = null;
          let longPressActive = false;
          let longPressEndedAt = 0;
          let startX = 0;
          let startY = 0;
          const MOVE_THRESHOLD = 10; // pixels - allow small movement before canceling
          const liveBadge = (index) => container.querySelector(`.badge[data-index="${index}"]`);

          const handleStart = (e, isTouch) => {
              const touch = isTouch ? e.touches[0] : e;
              const badge = e.target.closest('.badge');
              if (!badge || !touch) return;

              pressedIndex = badge.getAttribute('data-index');
              longPressActive = false;
              startX = touch.clientX;
              startY = touch.clientY;

              clearTimeout(this._longPressTimer);
              this._longPressTimer = setTimeout(() => {
                  this._longPressTimer = null;
                  if (pressedIndex === null) return;
                  // Re-query: a value update may have rebuilt the badge mid-press
                  const live = liveBadge(pressedIndex);
                  const room = this._config.rooms[Number(pressedIndex)];
                  if (!live || !live.isConnected || !room) return;
                  longPressActive = true;
                  this._showEntityMenu(live, room, { clientX: startX, clientY: startY });
              }, 500);
          };

          const handleMove = (e, isTouch) => {
              if (!this._longPressTimer) return;
              const touch = isTouch ? e.touches[0] : e;
              if (!touch) return;
              if (Math.abs(touch.clientX - startX) > MOVE_THRESHOLD || Math.abs(touch.clientY - startY) > MOVE_THRESHOLD) {
                  clearTimeout(this._longPressTimer);
                  this._longPressTimer = null;
              }
          };

          const handleCancel = () => {
              if (this._longPressTimer) {
                  clearTimeout(this._longPressTimer);
                  this._longPressTimer = null;
              }
              pressedIndex = null;
              longPressActive = false;
          };

          const handleEnd = (e) => {
              if (this._longPressTimer) {
                  clearTimeout(this._longPressTimer);
                  this._longPressTimer = null;
              }
              if (longPressActive) {
                  longPressActive = false;
                  longPressEndedAt = Date.now();
                  pressedIndex = null;
                  return;
              }
              const badge = e.target.closest('.badge');
              const index = badge ? badge.getAttribute('data-index') : null;
              if (index === null || index !== pressedIndex) {
                  pressedIndex = null;
                  return;
              }
              pressedIndex = null;
              // Activation happens in the click handler (mouse, touch, and keyboard)
          };

          container.addEventListener('mousedown', (e) => handleStart(e, false));
          container.addEventListener('mousemove', (e) => handleMove(e, false));
          container.addEventListener('mouseup', handleEnd);
          container.addEventListener('touchstart', (e) => handleStart(e, true), { passive: true });
          container.addEventListener('touchmove', (e) => handleMove(e, true), { passive: true });
          container.addEventListener('touchend', handleEnd, { passive: true });
          container.addEventListener('touchcancel', handleCancel, { passive: true });
          container.addEventListener('contextmenu', (e) => {
              if (e.target.closest('.badge')) e.preventDefault();
          });
          container.addEventListener('click', (e) => {
              const badge = e.target.closest('.badge');
              if (!badge) return;
              // Swallow the click that follows a long-press release (time-boxed so
              // a release outside the badge never eats the next real tap)
              if (Date.now() - longPressEndedAt < 350) return;
              const room = this._config.rooms[Number(badge.getAttribute('data-index'))];
              if (!room) return;
              if (room.tap_action) {
                  this._handleTapAction(room.tap_action, room);
              } else {
                  this._fireMoreInfo(room.entity);
              }
          });

          this._badgesDelegated = true;
      }
    }

    _updateThermostatBadge() {
        const container = this.shadowRoot.querySelector('.thermostat-badges-layer');
        if (!container) return;

        const debugTiles = this._config.debug_show_tiles === true;
        const entityId = this._config.thermostat_entity;
        if (!entityId && !debugTiles) {
            if (container.childElementCount) container.replaceChildren();
            this._lastThermostatBadgeData = null;
            this._lastThermostatBadgePos = null;
            return;
        }

        const entity = entityId ? this._hass.states[entityId] : null;
        const attributes = entity?.attributes || (debugTiles ? { current_temperature: 21, temperature: 23, friendly_name: 'Thermostat preview' } : {});
        const isAvailable = entity
            ? typeof entity.state === 'string' && entity.state !== 'unknown' && entity.state !== 'unavailable'
            : debugTiles;
        const temperatureUnit = attributes.temperature_unit || this._hass.config?.unit_system?.temperature || '°';
        const formatTemperature = (value) => {
            if (!isAvailable || value === null || value === undefined || value === '') return '--';
            const temperature = Number(value);
            return Number.isFinite(temperature) ? `${temperature.toFixed(1)} ${temperatureUnit}` : '--';
        };
        const currentTemperature = formatTemperature(attributes.current_temperature);
        const targetTemperature = formatTemperature(attributes.temperature);
        const mode = isAvailable ? (entity?.state || 'heat') : 'unavailable';
        const modeLabel = mode.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
        const configuredTitle = typeof this._config.thermostat_title === 'string'
            ? this._config.thermostat_title.trim()
            : '';
        const friendlyName = typeof attributes.friendly_name === 'string'
            ? attributes.friendly_name.trim()
            : '';
        const title = configuredTitle || friendlyName || 'Thermostat';
        const hash = [
            entityId,
            entity?.state,
            currentTemperature,
            targetTemperature,
            temperatureUnit,
            title
        ].join('|');
        const positionHash = `${this._config.thermostat_x}|${this._config.thermostat_y}`;
        const normalizePosition = (value) => {
            if (value === null || value === undefined || value === '') return 50;
            const position = Number(value);
            return Number.isFinite(position) ? Math.min(100, Math.max(0, position)) : 50;
        };
        const x = normalizePosition(this._config.thermostat_x);
        const y = normalizePosition(this._config.thermostat_y);
        const existingBadge = container.querySelector('.thermostat-badge');

        if (this._lastThermostatBadgeData === hash && existingBadge) {
            if (this._lastThermostatBadgePos !== positionHash) {
                existingBadge.style.left = `${x}%`;
                existingBadge.style.top = `${y}%`;
                this._lastThermostatBadgePos = positionHash;
            }
            return;
        }

        this._lastThermostatBadgeData = hash;
        this._lastThermostatBadgePos = positionHash;

        const badge = document.createElement('button');
        badge.type = 'button';
        badge.className = 'thermostat-badge';
        badge.setAttribute('data-hvac-mode', mode.toLowerCase().replace(/[^a-z0-9_-]/g, '-'));
        if (debugTiles && !entityId) badge.dataset.preview = 'true';
        badge.style.left = `${x}%`;
        badge.style.top = `${y}%`;
        badge.setAttribute('aria-label', `${title}. Now ${currentTemperature}. Set ${targetTemperature}. Mode ${modeLabel}. Open thermostat details.`);

        const icon = document.createElement('ha-icon');
        icon.setAttribute('icon', 'mdi:thermostat');
        icon.setAttribute('aria-hidden', 'true');

        const content = document.createElement('span');
        content.className = 'thermostat-badge__content';

        const name = document.createElement('span');
        name.className = 'thermostat-badge__name';
        name.textContent = title;

        const details = document.createElement('span');
        details.className = 'thermostat-badge__details';

        const current = document.createElement('span');
        current.className = 'thermostat-badge__current';
        current.textContent = currentTemperature;

        const target = document.createElement('span');
        target.className = 'thermostat-badge__target';
        target.textContent = `Set ${targetTemperature}`;

        const modeElement = document.createElement('span');
        modeElement.className = 'thermostat-badge__mode';
        if (mode === 'heat' || mode === 'off') {
            const modeIcon = document.createElement('ha-icon');
            modeIcon.setAttribute('icon', mode === 'heat' ? 'mdi:fire' : 'mdi:power-off');
            modeIcon.setAttribute('aria-hidden', 'true');
            modeElement.append(modeIcon);
        } else {
            modeElement.textContent = modeLabel;
        }

        details.append(current, target, modeElement);
        content.append(name, details);
        badge.append(icon, content);
        badge.addEventListener('click', () => this._fireMoreInfo(entityId));
        container.replaceChildren(badge);
    }

    // ───────────────────────────────────────────────────────────────────────────
    // INTERACTIONS & EVENTS
    // ───────────────────────────────────────────────────────────────────────────
    
    _ensureMenuStyles() {
        if (document.getElementById('house-card-menu-styles')) return;
        const s = document.createElement('style');
        s.id = 'house-card-menu-styles';
        s.textContent = `
            .entity-menu {
                position: fixed; z-index: 99999;
                background: var(--ha-card-background, var(--card-background-color, rgba(30,30,30,0.98)));
                border: 1px solid var(--divider-color, rgba(255,255,255,0.15));
                border-radius: 8px; padding: 4px;
                box-shadow: var(--ha-card-box-shadow, 0 4px 12px rgba(0,0,0,0.5));
                backdrop-filter: blur(10px);
                min-width: 150px;
                max-height: calc(100vh - 16px); overflow-y: auto; box-sizing: border-box;
                animation: hcMenuFadeIn 0.15s ease-out;
                pointer-events: auto;
            }
            .entity-menu--dehumidifier { width: 240px; max-width: calc(100vw - 16px); }
            @keyframes hcMenuFadeIn {
                from { opacity: 0; transform: translateY(-5px); }
                to   { opacity: 1; transform: translateY(0); }
            }
            .entity-menu-item {
                display: flex; align-items: center; gap: 8px;
                width: 100%; box-sizing: border-box;
                padding: 10px 12px; cursor: pointer; border: 0; border-radius: 4px;
                background: transparent; text-align: left; font-family: inherit;
                transition: background 0.2s; color: var(--primary-text-color, #fff); font-size: 0.9rem;
                pointer-events: auto; user-select: none;
                -webkit-user-select: none; -webkit-tap-highlight-color: transparent;
            }
            .entity-menu-item:hover { background: var(--secondary-background-color, rgba(255,255,255,0.1)); }
            .entity-menu-item:focus-visible { outline: 2px solid var(--primary-color, #03a9f4); outline-offset: -2px; }
            .entity-menu-separator { height: 1px; background: var(--divider-color, rgba(255,255,255,0.12)); margin: 4px 8px; }
            .entity-menu-item--reload ha-icon { color: #EF9A9A; }
            .entity-menu-item--switch { justify-content: space-between; }
            .entity-menu-item--switch .switch-left { display: flex; align-items: center; gap: 8px; }
            .entity-menu-item--switch .switch-badge { font-size: 0.75rem; font-weight: 600; padding: 2px 7px; border-radius: 10px; }
            .entity-menu-item--switch .switch-badge--on { background: rgba(76,175,80,0.25); color: #81C784; }
            .entity-menu-item--switch .switch-badge--off { background: rgba(127,127,127,0.15); color: var(--secondary-text-color, #888); }
            .entity-menu-item--switch .switch-badge--unavailable { background: rgba(127,127,127,0.15); color: var(--secondary-text-color, #888); }
            .entity-menu-item--switch[aria-disabled="true"] { cursor: default; opacity: 0.65; }
            .entity-menu-item ha-icon { --mdc-icon-size: 20px; color: #64B5F6; }
            .dehumidifier-stats-card {
                display: block; width: 100%; box-sizing: border-box; margin-top: 4px; padding: 10px 12px;
                border: 1px solid rgba(255,255,255,0.14); border-radius: 6px;
                background: rgba(127,127,127,0.08); color: var(--primary-text-color, #fff); cursor: pointer;
                font: inherit; text-align: left; -webkit-tap-highlight-color: transparent;
            }
            .dehumidifier-stats-card:hover { background: rgba(255,255,255,0.1); }
            .dehumidifier-stats-card:focus-visible { outline: 2px solid #90CAF9; outline-offset: 2px; }
            .dehumidifier-stats-card__header { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-weight: 600; }
            .dehumidifier-stats-card__header ha-icon { --mdc-icon-size: 18px; color: #90CAF9; }
            .dehumidifier-stats-card__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 12px; margin-top: 10px; }
            .dehumidifier-stats-card__stat { display: flex; min-width: 0; flex-direction: column; gap: 2px; }
            .dehumidifier-stats-card__label { color: var(--secondary-text-color, rgba(255,255,255,0.68)); font-size: 0.72rem; }
            .dehumidifier-stats-card__value { font-size: 0.84rem; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
            @media (prefers-reduced-motion: reduce) {
                .entity-menu { animation: none; }
                .entity-menu-item { transition: none; }
            }
        `;
        document.head.appendChild(s);
    }

    _closeOpenMenu() {
        if (this._openMenu) {
            this._openMenu.close();
            this._openMenu = null;
        }
    }

    _registerOpenMenu(menu, cleanup, trigger) {
        this._closeOpenMenu();
        const record = { menu, close: null };
        record.close = (returnFocus = false) => {
            if (this._openMenu !== record) return;
            this._openMenu = null;
            cleanup();
            menu.remove();
            if (returnFocus && trigger && trigger.isConnected) trigger.focus();
        };
        this._openMenu = record;
        return record;
    }

    _showEntityMenu(badge, room, event) {
        this._closeOpenMenu();
        this._ensureMenuStyles();
        
        // Collect available entities with their current values
        const entities = [];
        if (room.entity) {
            const state = this._hass.states[room.entity];
            const value = state ? `${Math.round(parseFloat(state.state))}${state.attributes?.unit_of_measurement || '°C'}` : '—';
            entities.push({ id: room.entity, label: value, icon: 'mdi:thermometer' });
        }
        if (room.humidity_entity) {
            const state = this._hass.states[room.humidity_entity];
            const value = state ? `${Math.round(parseFloat(state.state))}${state.attributes?.unit_of_measurement || '%'}` : '—';
            entities.push({ id: room.humidity_entity, label: value, icon: 'mdi:water-percent' });
        }
        if (room.co2_entity) {
            const state = this._hass.states[room.co2_entity];
            const value = state ? `${Math.round(parseFloat(state.state))} ${state.attributes?.unit_of_measurement || 'ppm'}` : '—';
            entities.push({ id: room.co2_entity, label: value, icon: 'mdi:molecule-co2' });
        }

        const dehumidifierEntity = room.dehumidifier_entity;
        const dehumidifierDomain = typeof dehumidifierEntity === 'string' ? dehumidifierEntity.split('.')[0] : null;
        const isSupportedDehumidifier = dehumidifierDomain === 'switch' || dehumidifierDomain === 'humidifier';
        const dehumidifierState = isSupportedDehumidifier ? this._hass.states[dehumidifierEntity] : null;
        const dehumidifierAvailable = dehumidifierState &&
            dehumidifierState.state !== 'unknown' &&
            dehumidifierState.state !== 'unavailable';
        const dehumidifierStatus = !isSupportedDehumidifier
            ? 'INVALID'
            : !dehumidifierAvailable
                ? 'UNAVAILABLE'
                : dehumidifierState.state.toUpperCase();
        const deviceId = dehumidifierEntity ? this._hass.entities?.[dehumidifierEntity]?.device_id : null;
        const deviceInfo = deviceId ? this._hass.devices?.[deviceId] : null;
        const deviceName = deviceInfo?.name_by_user || deviceInfo?.name || 'Dehumidifier';
        const dehumidifierStats = [];

        if (dehumidifierAvailable && dehumidifierState.state === 'on') {
            const attributes = dehumidifierState.attributes || {};
            const addStat = (label, value, unit = '') => {
                if (value === undefined || value === null || value === '') return;
                dehumidifierStats.push({ label, value: `${value}${unit}` });
            };

            addStat('Current humidity', attributes.current_humidity, '%');
            addStat('Target humidity', attributes.humidity ?? attributes.target_humidity, '%');
            if (attributes.mode) {
                const mode = String(attributes.mode).replace(/_/g, ' ');
                addStat('Mode', mode.charAt(0).toUpperCase() + mode.slice(1));
            }

            const deviceEntityIds = deviceId
                ? Object.keys(this._hass.states).filter((entityId) =>
                    entityId !== dehumidifierEntity &&
                    this._hass.entities?.[entityId]?.device_id === deviceId &&
                    (entityId.startsWith('sensor.') || entityId.startsWith('binary_sensor.')))
                : [];
            deviceEntityIds.sort((a, b) => {
                const nameA = this._hass.states[a]?.attributes?.friendly_name || a;
                const nameB = this._hass.states[b]?.attributes?.friendly_name || b;
                return nameA.localeCompare(nameB);
            });

            deviceEntityIds.forEach((entityId) => {
                const state = this._hass.states[entityId];
                if (!state || state.state === 'unknown' || state.state === 'unavailable') return;

                const isBinarySensor = entityId.startsWith('binary_sensor.');
                const isHumiditySensor = state.attributes?.device_class === 'humidity' || entityId.endsWith('_humidity');
                if (!isBinarySensor && isHumiditySensor && attributes.current_humidity != null) return;

                const rawName = state.attributes?.friendly_name || entityId.split('.')[1].replace(/_/g, ' ');
                const label = rawName.toLowerCase().startsWith(deviceName.toLowerCase())
                    ? rawName.slice(deviceName.length).trim()
                    : rawName;
                const unit = state.attributes?.unit_of_measurement;
                const value = isBinarySensor
                    ? state.state.toUpperCase()
                    : `${state.state}${unit ? ` ${unit}` : ''}`;
                addStat(label || rawName, value);
            });
        }

        if (entities.length === 0 && !dehumidifierEntity) return;
        if (entities.length === 1 && !dehumidifierEntity) {
            this._fireMoreInfo(entities[0].id);
            return;
        }

        // Create menu
        const menu = document.createElement('div');
        menu.className = 'entity-menu';
        menu.setAttribute('role', 'menu');
        menu.setAttribute('aria-label', `${room.name} details`);
        const entityRows = entities.map(ent => `
            <button type="button" class="entity-menu-item" role="menuitem" data-entity="${escapeHtml(ent.id)}">
                <ha-icon icon="${escapeHtml(ent.icon)}" aria-hidden="true"></ha-icon>
                <span>${escapeHtml(ent.label)}</span>
            </button>
        `).join('');
        const dehumidifierRow = dehumidifierEntity
            ? `<button type="button" class="entity-menu-item entity-menu-item--switch" role="menuitem" data-action="toggle-dehumidifier" data-entity="${escapeHtml(dehumidifierEntity)}"${dehumidifierAvailable ? '' : ' aria-disabled="true"'}>
                <span class="switch-left"><ha-icon icon="mdi:air-humidifier" aria-hidden="true"></ha-icon><span>Dehumidifier</span></span>
                <span class="switch-badge switch-badge--${dehumidifierAvailable ? escapeHtml(dehumidifierState.state) : 'unavailable'}">${escapeHtml(dehumidifierStatus)}</span>
               </button>`
            : '';
        menu.innerHTML = entityRows + (entityRows && dehumidifierRow ? '<div class="entity-menu-separator" role="separator"></div>' : '') + dehumidifierRow;

        if (dehumidifierStats.length > 0) {
            menu.classList.add('entity-menu--dehumidifier');
            const separator = document.createElement('div');
            separator.className = 'entity-menu-separator';
            menu.appendChild(separator);

            const statsCard = document.createElement('button');
            statsCard.type = 'button';
            statsCard.className = 'dehumidifier-stats-card';
            statsCard.setAttribute('aria-label', deviceId ? `Open ${deviceName} device page` : `Open ${deviceName} details`);

            const heading = document.createElement('span');
            heading.className = 'dehumidifier-stats-card__header';
            const title = document.createElement('span');
            title.textContent = deviceName;
            const openIcon = document.createElement('ha-icon');
            openIcon.setAttribute('icon', 'mdi:open-in-new');
            heading.append(title, openIcon);
            statsCard.appendChild(heading);

            const statsGrid = document.createElement('span');
            statsGrid.className = 'dehumidifier-stats-card__grid';
            dehumidifierStats.forEach((stat) => {
                const statElement = document.createElement('span');
                statElement.className = 'dehumidifier-stats-card__stat';
                const label = document.createElement('span');
                label.className = 'dehumidifier-stats-card__label';
                label.textContent = stat.label;
                const value = document.createElement('span');
                value.className = 'dehumidifier-stats-card__value';
                value.textContent = stat.value;
                statElement.append(label, value);
                statsGrid.appendChild(statElement);
            });
            statsCard.appendChild(statsGrid);
            statsCard.addEventListener('click', (e) => {
                e.stopPropagation();
                if (deviceId) {
                    history.pushState(null, '', `/config/devices/device/${encodeURIComponent(deviceId)}`);
                    window.dispatchEvent(new Event('location-changed'));
                } else {
                    this._fireMoreInfo(dehumidifierEntity);
                }
                this._openMenu?.close(true);
            });
            menu.appendChild(statsCard);
        }
        
        const rect = badge.getBoundingClientRect();
        document.body.appendChild(menu);
        // Batch dimension reads before style writes (one forced layout, not two)
        const menuH = menu.offsetHeight;
        const menuW = menu.offsetWidth;
        const spaceBelow = window.innerHeight - rect.bottom;
        const top = spaceBelow >= menuH ? rect.bottom : Math.max(8, rect.top - menuH);
        menu.style.top = `${top}px`;
        menu.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - menuW - 8))}px`;

        const selectMenuItem = (item) => {
            const entityId = item.getAttribute('data-entity');
            if (!entityId) return;
            if (item.dataset.action === 'toggle-dehumidifier') {
                const domain = entityId.split('.')[0];
                const state = this._hass.states[entityId];
                if ((domain !== 'switch' && domain !== 'humidifier') || !state || state.state === 'unknown' || state.state === 'unavailable') return;
                this._hass.callService(domain, 'toggle', {}, { entity_id: entityId });
            } else {
                this._fireMoreInfo(entityId);
            }
            this._openMenu?.close(true);
        };

        // Activate on click: mouse, touch, and keyboard without blocking menu scroll
        const handleMenuClick = (e) => {
            const item = e.target.closest('.entity-menu-item');
            if (!item || item.getAttribute('aria-disabled') === 'true') return;
            e.stopPropagation();
            selectMenuItem(item);
        };

        const handleMenuKeydown = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                this._openMenu?.close(true);
                return;
            }
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
            const items = [...menu.querySelectorAll('.entity-menu-item')];
            if (!items.length) return;
            e.preventDefault();
            const current = items.indexOf(document.activeElement);
            let next;
            if (e.key === 'Home') next = 0;
            else if (e.key === 'End') next = items.length - 1;
            else if (e.key === 'ArrowDown') next = current < 0 ? 0 : (current + 1) % items.length;
            else next = current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length;
            items[next].focus();
        };

        const closeMenu = (e) => {
            if (e.target instanceof Element && e.target.closest('.entity-menu')) return;
            this._openMenu?.close(false);
        };

        let outsideTimer = null;
        const cleanup = () => {
            clearTimeout(outsideTimer);
            document.removeEventListener('pointerdown', closeMenu);
            menu.removeEventListener('click', handleMenuClick);
            menu.removeEventListener('keydown', handleMenuKeydown);
        };

        menu.addEventListener('click', handleMenuClick);
        menu.addEventListener('keydown', handleMenuKeydown);
        this._registerOpenMenu(menu, cleanup, badge);
        // Delay outside-close so the opening press doesn't immediately dismiss
        outsideTimer = setTimeout(() => {
            outsideTimer = null;
            document.addEventListener('pointerdown', closeMenu);
        }, 150);
        menu.querySelector('.entity-menu-item')?.focus();
    }
    
    _handleTapAction(action, room) {
        switch (action.action) {
            case 'navigate':
                if (action.navigation_path) {
                    history.pushState(null, '', action.navigation_path);
                    window.dispatchEvent(new Event('location-changed'));
                }
                break;
            case 'more-info':
                // Open specific entity or default to room entity
                this._fireMoreInfo(action.entity || room.entity);
                break;
            case 'more-info-all':
                // Open more-info dialogs for all entities in sequence
                this._openMultipleMoreInfo(room);
                break;
            default:
                this._fireMoreInfo(room.entity);
        }
    }
    
    _fireMoreInfo(entityId) {
        if (!entityId) return;
        const event = new Event('hass-more-info', {
            bubbles: true,
            composed: true,
        });
        event.detail = { entityId };
        this.dispatchEvent(event);
    }
    
    _openMultipleMoreInfo(room) {
        // Collect all entities for this room
        const entities = [room.entity];
        if (room.humidity_entity) entities.push(room.humidity_entity);
        if (room.co2_entity) entities.push(room.co2_entity);
        
        // Open a browser_mod popup if available, otherwise show first entity
        if (this._hass.services.browser_mod?.popup) {
            // Use browser_mod popup with history graph
            const content = {
                type: 'vertical-stack',
                cards: entities.map(entity => ({
                    type: 'history-graph',
                    entities: [{ entity }],
                    hours_to_show: 24
                }))
            };
            this._hass.callService('browser_mod', 'popup', {
                title: room.name,
                content: content,
                size: 'wide'
            });
        } else {
            // Fallback: just open the first entity
            this._fireMoreInfo(room.entity);
        }
    }

    // ───────────────────────────────────────────────────────────────────────────
    // UTILITY METHODS
    // ───────────────────────────────────────────────────────────────────────────

    _getTempColorClass(t) {
      if (t < 19) return 'is-cold'; if (t < 23) return 'is-optimal'; if (t < 25) return 'is-warm'; return 'is-hot';
    }

    _getCo2Color(level) {
        if (level < 1000) return 'var(--color-opt)'; // Good
        if (level < 1600) return 'var(--color-warm)'; // Moderate/Warning
        return 'var(--color-hot)'; // Bad/Danger
    }

    _handleGamingMode() {
        const partyEntity = this._config.party_mode_entity;
        const isGaming = partyEntity && this._hass.states[partyEntity]?.state === 'on';
        const card = this.shadowRoot.querySelector('.card');
        if (card) {
            isGaming ? card.classList.add('gaming-active') : card.classList.remove('gaming-active');
        }
        return isGaming;
    }

    _handleDayNight() {
        const sunEnt = this._config.sun_entity || 'sun.sun';
        const isNight = this._hass.states[sunEnt]?.state === 'below_horizon';
        const dimLayer = this.shadowRoot.querySelector('.dim-layer');
        if (dimLayer) dimLayer.style.opacity = isNight ? '0.1' : '0';
        
        // Apply night mode to decorations
        const decorationsLayer = this.shadowRoot.querySelector('.decorations-layer');
        if (decorationsLayer) {
            decorationsLayer.classList.toggle('night-mode', isNight);
        }
        
        return isNight;
    }

    // ───────────────────────────────────────────────────────────────────────────
    // WINDOW LIGHTS
    // ───────────────────────────────────────────────────────────────────────────

    _updateWindowLights() {
        const container = this.shadowRoot.querySelector('.window-lights-layer');
        if (!container || !this._config.window_lights) return;
        
        const windowLights = this._config.window_lights;
        const debugMode = this._config.window_lights_debug || false;
        const glowIntensity = this._config.window_glow_intensity ?? 1.0;
        const glowSize = this._config.window_glow_size ?? 1.0;
        const defaultGlowColor = this._config.window_glow_color || '#FFA64D';
        
        // Throttle: rebuild only when window states actually changed
        const windowDataHash = windowLights.map(win => {
            const entity = this._hass.states[win.entity];
            return `${win.entity}:${entity?.state}:${entity?.attributes?.brightness}`;
        }).join('|');
        if (this._lastWindowLightsData === windowDataHash && this._windowLightsDelegated) return;
        this._lastWindowLightsData = windowDataHash;
        
        container.innerHTML = windowLights.map((win, index) => {
            const entity = this._hass.states[win.entity];
            const isOn = entity?.state === 'on';
            const x = win.x ?? 50;
            const y = win.y ?? 50;
            const width = win.width ?? 10;
            const height = win.height ?? 12;
            const color = win.color || defaultGlowColor;
            const skewX = win.skew_x ?? 0;  // Skew for isometric perspective (deg)
            const skewY = win.skew_y ?? 0;  // Skew for isometric perspective (deg)
            const brightness = entity?.attributes?.brightness;
            
            // Calculate opacity based on brightness (0-255) if available
            let opacity = isOn ? 1 : 0;
            if (isOn && brightness !== undefined) {
                opacity = Math.max(0.3, brightness / 255);
            }
            
            // Parse color and create variations for gradient
            const colorRGB = this._hexToRgb(color);
            const colorStyle = colorRGB 
                ? `--window-color: rgba(${colorRGB.r}, ${colorRGB.g}, ${colorRGB.b}, ${opacity * 0.9 * glowIntensity}); ` +
                  `--window-color-mid: rgba(${colorRGB.r}, ${colorRGB.g}, ${colorRGB.b}, ${opacity * 0.6 * glowIntensity}); ` +
                  `--window-glow: rgba(${colorRGB.r}, ${colorRGB.g}, ${colorRGB.b}, ${opacity * 0.8 * glowIntensity}); ` +
                  `--window-glow-outer: rgba(${colorRGB.r}, ${colorRGB.g}, ${colorRGB.b}, ${opacity * 0.4 * glowIntensity}); ` +
                  `--window-blur: ${5 * glowSize}px; --window-glow-blur: ${20 * glowSize}px; --window-glow-scale: ${glowSize};`
                : '';
            
            // Debug border to help with positioning - highly visible
            const debugStyle = debugMode ? 'border: 3px solid red !important; background: rgba(255,0,0,0.6) !important; mix-blend-mode: normal !important; filter: none !important; box-shadow: 0 0 10px red, inset 0 0 10px rgba(255,0,0,0.5) !important; z-index: 9999 !important;' : '';
            
            // Apply skew transform for isometric perspective
            const transformStyle = `transform: translate(-50%, -50%) skewX(${skewX}deg) skewY(${skewY}deg);`;
            
            // Apply extra blur for off windows
            const offStyle = !isOn ? 'filter: blur(6px);' : '';
            
            const friendlyName = entity?.attributes?.friendly_name || win.entity;
            const ariaLabel = `${friendlyName}, ${isOn ? 'on' : 'off'}. Toggle.`;
            return `
              <button type="button" class="window-light ${isOn ? 'is-on' : 'is-off'}" 
                   data-entity="${escapeHtml(win.entity)}"
                   data-index="${index}"
                   aria-pressed="${isOn}"
                   aria-label="${escapeHtml(ariaLabel)}"
                   style="top: ${y}%; left: ${x}%; width: ${width}%; height: ${height}%; ${transformStyle} ${colorStyle} ${offStyle} ${debugStyle}">
              </button>`;
        }).join('');
        
        // Event delegation (once per container; reset in setConfig)
        if (!this._windowLightsDelegated) {
            let pressedIndex = null;
            let longPressActive = false;
            let longPressEndedAt = 0;
            let startX = 0;
            let startY = 0;
            const MOVE_THRESHOLD = 10;
            let windowLongPressTimer = null;
            const liveWindow = (index) => container.querySelector(`.window-light[data-index="${index}"]`);
            
            const handleStart = (e, isTouch) => {
                const touch = isTouch ? e.touches[0] : e;
                const windowEl = e.target.closest('.window-light');
                if (!windowEl || !touch) return;
                
                pressedIndex = windowEl.getAttribute('data-index');
                longPressActive = false;
                startX = touch.clientX;
                startY = touch.clientY;
                
                clearTimeout(windowLongPressTimer);
                windowLongPressTimer = setTimeout(() => {
                    windowLongPressTimer = null;
                    if (pressedIndex === null) return;
                    // Re-query: a state update may have rebuilt the window mid-press
                    const live = liveWindow(pressedIndex);
                    if (!live || !live.isConnected) return;
                    const entityId = live.getAttribute('data-entity');
                    if (!entityId) return;
                    longPressActive = true;
                    this._showLightControlPopup(entityId);
                }, 500);
            };
            
            const handleMove = (e, isTouch) => {
                if (!windowLongPressTimer) return;
                const touch = isTouch ? e.touches[0] : e;
                if (!touch) return;
                if (Math.abs(touch.clientX - startX) > MOVE_THRESHOLD || Math.abs(touch.clientY - startY) > MOVE_THRESHOLD) {
                    clearTimeout(windowLongPressTimer);
                    windowLongPressTimer = null;
                }
            };
            
            const handleCancel = () => {
                if (windowLongPressTimer) {
                    clearTimeout(windowLongPressTimer);
                    windowLongPressTimer = null;
                }
                pressedIndex = null;
                longPressActive = false;
            };
            
            const handleEnd = (e) => {
                if (windowLongPressTimer) {
                    clearTimeout(windowLongPressTimer);
                    windowLongPressTimer = null;
                }
                if (longPressActive) {
                    longPressActive = false;
                    longPressEndedAt = Date.now();
                    pressedIndex = null;
                    return;
                }
                const windowEl = e.target.closest('.window-light');
                const index = windowEl ? windowEl.getAttribute('data-index') : null;
                if (index === null || index !== pressedIndex) {
                    pressedIndex = null;
                    return;
                }
                pressedIndex = null;
                // Toggle happens in the click handler (mouse, touch, and keyboard)
            };
            
            container.addEventListener('mousedown', (e) => handleStart(e, false));
            container.addEventListener('mousemove', (e) => handleMove(e, false));
            container.addEventListener('mouseup', handleEnd);
            container.addEventListener('touchstart', (e) => handleStart(e, true), { passive: true });
            container.addEventListener('touchmove', (e) => handleMove(e, true), { passive: true });
            container.addEventListener('touchend', handleEnd, { passive: true });
            container.addEventListener('touchcancel', handleCancel, { passive: true });
            container.addEventListener('contextmenu', (e) => {
                if (e.target.closest('.window-light')) e.preventDefault();
            });
            container.addEventListener('click', (e) => {
                const windowEl = e.target.closest('.window-light');
                if (!windowEl) return;
                // Swallow the click that follows a long-press release (time-boxed so
                // a release outside the window never eats the next real tap)
                if (Date.now() - longPressEndedAt < 350) return;
                const entityId = windowEl.getAttribute('data-entity');
                if (!entityId) return;
                e.stopPropagation();
                const domain = entityId.split('.')[0];
                this._hass.callService(domain, 'toggle', { entity_id: entityId });
            });
            
            this._windowLightsDelegated = true;
        }
    }

    _showLightControlPopup(entityId) {
        // Get entity state
        const entity = this._hass.states[entityId];
        if (!entity) return;
        
        const friendlyName = entity.attributes.friendly_name || entityId;
        const domain = entityId.split('.')[0];
        const entityName = entityId.split('.')[1];
        const isLight = domain === 'light';
        
        // Countdown entity for this device
        const countdownEntity = `number.${entityName}_countdown`;
        
        // Power measurement entity for switches
        const powerEntity = `sensor.${entityName}_power`;
        
        let cards = [];
        
        // Add main control card - use native HA cards
        if (isLight) {
            cards.push({
                type: 'light',
                entity: entityId
            });
        } else {
            cards.push({
                type: 'entities',
                entities: [entityId],
                show_header_toggle: false
            });
            
            // For switches: add power measurement if exists
            const powerState = this._hass.states[powerEntity];
            if (powerState) {
                cards.push({
                    type: 'entities',
                    title: 'Power Measurement',
                    entities: [
                        {
                            entity: powerEntity,
                            icon: 'mdi:lightning-bolt'
                        }
                    ],
                    show_header_toggle: false
                });
            }
        }
        
        // Add countdown timer if exists
        const countdownState = this._hass.states[countdownEntity];
        
        if (countdownState) {
            cards.push({
                type: 'entities',
                title: 'Auto Off Timer',
                entities: [
                    {
                        entity: countdownEntity,
                        icon: 'mdi:timer-outline'
                    }
                ],
                show_header_toggle: false
            });
            cards.push({
                type: 'custom:house-countdown-presets',
                countdown_entity: countdownEntity,
                switch_entity: entityId
            });
        }
        
        // Use fire-dom-event to trigger browser_mod popup on current browser only
        const event = new Event('ll-custom', {
            composed: true,
            bubbles: true,
        });
        event.detail = {
            browser_mod: {
                service: 'popup',
                data: {
                    title: friendlyName,
                    content: {
                        type: 'vertical-stack',
                        cards: cards
                    }
                }
            }
        };
        this.dispatchEvent(event);
    }

    _updateNavLinks() {
        const container = this.shadowRoot.querySelector('.nav-links-layer');
        if (!container || !this._config.nav_links) return;
        
        const navLinks = this._config.nav_links;
        const debugMode = this._config.nav_links_debug || false;
        
        // Nav links are config-only: rebuild on config change, never on state updates
        const navHash = JSON.stringify([navLinks, debugMode]);
        if (this._navLinksHash === navHash && this._navLinksDelegated) return;
        this._navLinksHash = navHash;
        
        container.innerHTML = navLinks.map((link, index) => {
            const x = link.x ?? 50;
            const y = link.y ?? 50;
            const width = link.width ?? 10;
            const height = link.height ?? 10;
            const icon = link.icon || '';
            const label = link.label || '';
            
            // Debug border to help with positioning
            const debugStyle = debugMode ? 'border: 2px dashed lime !important; background: rgba(0,255,0,0.2) !important;' : '';
            
            // Icon HTML (uses HA icon if provided)
            let iconHtml = '';
            if (icon) {
                iconHtml = `<ha-icon icon="${escapeHtml(icon)}" aria-hidden="true" style="--mdc-icon-size: 24px; color: white; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.5));"></ha-icon>`;
            }
            if (label) {
                iconHtml += `<span class="nav-label">${escapeHtml(label)}</span>`;
            }
            
            const ariaLabel = label || link.path || `Navigation link ${index + 1}`;
            return `
              <button type="button" class="nav-link" 
                   data-path="${escapeHtml(link.path)}"
                   data-index="${index}"
                   aria-label="${escapeHtml(ariaLabel)}"
                   style="top: ${y}%; left: ${x}%; width: ${width}%; height: ${height}%; ${debugStyle}">
                   ${iconHtml}
              </button>`;
        }).join('');
        
        // Event delegation (once per container; reset in setConfig)
        if (!this._navLinksDelegated) {
            container.addEventListener('click', (e) => {
                const navEl = e.target.closest('.nav-link');
                if (navEl) {
                    e.stopPropagation();
                    const path = navEl.getAttribute('data-path');
                    if (path) {
                        // Navigate to the specified path
                        history.pushState(null, '', path);
                        window.dispatchEvent(new Event('location-changed'));
                    }
                }
            });
            this._navLinksDelegated = true;
        }
    }

    _getPowerStationSelection() {
        const selectedDeviceId = this._config.power_station_device_id || null;
        const legacyEntityId = this._config.power_station_entity || null;
        const legacyDeviceId = legacyEntityId && this._hass?.entities?.[legacyEntityId]?.device_id
            ? this._hass.entities[legacyEntityId].device_id
            : null;

        return {
            deviceId: selectedDeviceId || legacyDeviceId,
            legacyEntityId,
            legacyPrefix: legacyEntityId ? this._resolvePowerStationPrefix(legacyEntityId) : null
        };
    }

    _getPowerStationEntityId(prefix, suffix, domain) {
        if (!prefix) return null;
        return `${domain || 'sensor'}.${prefix}_${suffix}`;
    }

    _getPowerStationState(entityId) {
        if (!entityId || !this._hass?.states) return null;
        return this._hass.states[entityId] || null;
    }

    _resolvePowerStationPrefix(entityId) {
        if (!entityId) return null;
        const objectId = entityId.includes('.') ? entityId.split('.')[1] : entityId;

        for (const suffix of POWER_STATION_SUFFIXES_BY_LENGTH) {
            const suffixToken = `_${suffix}`;
            if (objectId.endsWith(suffixToken)) {
                return objectId.slice(0, -suffixToken.length);
            }
        }

        return objectId;
    }

    _getPowerStationDeviceName(deviceId) {
        if (!deviceId || !this._hass?.devices) return null;
        const device = this._hass.devices[deviceId];
        return device?.name_by_user || device?.name || device?.model || null;
    }

    _getDeviceEntityIds(deviceId) {
        if (!deviceId || !this._hass?.entities || !this._hass?.states) return [];
        // The registry object identity is stable across state-only hass updates;
        // rebuild the device map only when the registry itself changes.
        const registry = this._hass.entities;
        if (this._deviceEntityCacheRef !== registry) {
            this._deviceEntityCache.clear();
            this._deviceEntityCacheRef = registry;
        }
        let entityIds = this._deviceEntityCache.get(deviceId);
        if (!entityIds) {
            entityIds = Object.keys(this._hass.states).filter((entityId) => registry[entityId]?.device_id === deviceId);
            this._deviceEntityCache.set(deviceId, entityIds);
        }
        return entityIds;
    }

    _getPowerStationDeviceEntityIds(deviceId) {
        return this._getDeviceEntityIds(deviceId);
    }

    _findPowerStationEntityId(entityIds, suffix, domain) {
        const suffixToken = `_${suffix}`;
        return entityIds.find((entityId) => {
            const [entityDomain, objectId] = entityId.split('.');
            return (!domain || entityDomain === domain) && objectId.endsWith(suffixToken);
        }) || null;
    }

    _resolvePowerStationEntityMap() {
        const selection = this._getPowerStationSelection();
        if (selection.deviceId) {
            const entityIds = this._getPowerStationDeviceEntityIds(selection.deviceId);
            const entities = {};
            for (const spec of POWER_STATION_SUFFIXES) {
                entities[spec.suffix] = this._findPowerStationEntityId(entityIds, spec.suffix, spec.domain);
            }
            return {
                mode: 'device',
                deviceId: selection.deviceId,
                title: this._getPowerStationDeviceName(selection.deviceId) || 'Power Station',
                entities
            };
        }

        const legacyPrefix = selection.legacyPrefix;
        const entities = {};
        for (const spec of POWER_STATION_SUFFIXES) {
            entities[spec.suffix] = this._getPowerStationEntityId(legacyPrefix, spec.suffix, spec.domain);
        }

        return {
            mode: 'legacy',
            deviceId: null,
            title: legacyPrefix ? legacyPrefix.replace(/_/g, '-').toUpperCase() : 'Power Station',
            entities
        };
    }

    _formatPowerStationValue(state, fallback = '—') {
        if (!state) return fallback;
        const raw = state.state;
        if (raw === undefined || raw === null || raw === 'unknown' || raw === 'unavailable') return fallback;
        const numeric = Number(raw);
        if (Number.isFinite(numeric)) {
            const unit = state.attributes?.unit_of_measurement || '';
            if (unit === '%') return `${Math.round(numeric)}%`;
            if (unit === 'W' || unit === 'kW' || unit === 'V' || unit === 'A' || unit === 'Hz') {
                return `${numeric.toFixed(numeric % 1 === 0 ? 0 : 1)}${unit}`;
            }
            return `${numeric.toFixed(numeric % 1 === 0 ? 0 : 1)}${unit ? ` ${unit}` : ''}`.trim();
        }
        return `${raw}${state.attributes?.unit_of_measurement ? ` ${state.attributes.unit_of_measurement}` : ''}`.trim();
    }

    _formatPowerStationFlowValue(value) {
        if (!value || value === '—') return '—';
        const text = String(value).trim();
        if (/^[\d.,]+$/.test(text)) return `${text} W`;
        return text.replace(/^([\d.,]+)(?=[a-zA-Z%])/, '$1 ');
    }

    _formatPowerStationRemainingValue(state, fallback = '—') {
        if (!state) return fallback;
        const raw = state.state;
        if (raw === undefined || raw === null || raw === 'unknown' || raw === 'unavailable') return fallback;

        const rawText = String(raw).trim().replace(/,/g, '').toLowerCase();
        const numericMatch = rawText.match(/-?\d*\.?\d+/);
        const numeric = numericMatch ? Number(numericMatch[0]) : Number(raw);
        if (!Number.isFinite(numeric)) return this._formatPowerStationValue(state, fallback);

        const unit = state.attributes?.unit_of_measurement || '';
        const normalizedUnit = String(unit).toLowerCase();
        const rawHasHourUnit = /\b(h|hr|hrs|hour|hours)\b/.test(rawText) || normalizedUnit === 'h' || normalizedUnit === 'hr' || normalizedUnit === 'hrs' || normalizedUnit === 'hour' || normalizedUnit === 'hours';

        if (rawHasHourUnit) {
            return `${numeric.toFixed(numeric % 1 === 0 ? 0 : 1)} hr`;
        }

        if (numeric > 99) {
            const hours = numeric / 60;
            const hourLabel = hours === 1 ? 'hr' : 'hrs';
            return `${hours.toFixed(hours % 1 === 0 ? 0 : 1)} ${hourLabel}`;
        }

        return `${Math.round(numeric)} min`;
    }

    _formatPowerStationSummaryValue(value, fallback = '—') {
        if (!value || value === fallback) return fallback;
        const match = String(value).match(/-?\d*\.?\d+/);
        return match ? match[0] : value;
    }

    _getPowerStationTitle(data, fallback = 'Power Station') {
        const inputState = this._getPowerStationState(data?.entities?.total_input_power)
            || this._getPowerStationState(data?.entities?.ac_input_power)
            || this._getPowerStationState(data?.entities?.dc_input_power);
        const outputState = this._getPowerStationState(data?.entities?.total_output_power)
            || this._getPowerStationState(data?.entities?.ac_output_power)
            || this._getPowerStationState(data?.entities?.dc_car_output_power);

        const readPower = (state) => {
            const raw = String(state?.state ?? '').trim();
            if (!raw || raw === 'unknown' || raw === 'unavailable') return null;
            if (!/\d/.test(raw)) return null;
            const value = Number(raw.replace(/[^\d.-]/g, ''));
            return Number.isFinite(value) ? value : null;
        };
        const inputValue = readPower(inputState);
        const outputValue = readPower(outputState);

        if (inputValue !== null && outputValue !== null) {
            if (inputValue === 0 && outputValue === 0) return 'Idle';
            if (inputValue > outputValue) return 'Charging';
            if (outputValue > inputValue) return 'Discharging';
        }

        const entityIds = new Set(
            [...Object.values(data?.entities || {}).filter(Boolean), ...(data?.deviceId ? this._getPowerStationDeviceEntityIds(data.deviceId) : [])]
        );

        for (const entityId of entityIds) {
            const state = this._getPowerStationState(entityId);
            if (!state) continue;

            const entityName = String(entityId).split('.').slice(1).join('.').toLowerCase();
            const stateValue = String(state.state || '').toLowerCase();

            if (entityName.includes('discharging') || stateValue === 'discharging') return 'Discharging';
            if (entityName.includes('charging') || stateValue === 'charging') return 'Charging';
        }

        return data?.title || fallback;
    }

    _buildPowerStationStats() {
        const resolved = this._resolvePowerStationEntityMap();
        const stats = POWER_STATION_SUFFIXES.map((item) => {
            const entityId = resolved.entities[item.suffix];
            const state = this._getPowerStationState(entityId);
            return {
                ...item,
                entityId,
                state,
                value: this._formatPowerStationValue(state)
            };
        });

        return {
            ...resolved,
            stats,
            summary: {
                battery: this._formatPowerStationValue(this._getPowerStationState(resolved.entities.battery)),
                input: this._formatPowerStationValue(this._getPowerStationState(resolved.entities.total_input_power)),
                output: this._formatPowerStationValue(this._getPowerStationState(resolved.entities.total_output_power)),
                remaining: this._formatPowerStationRemainingValue(this._getPowerStationState(resolved.entities.remaining_time)),
                temperature: this._formatPowerStationValue(this._getPowerStationState(resolved.entities.temperature))
            },
            hasData: stats.some((item) => item.state && item.state.state !== 'unknown' && item.state.state !== 'unavailable' && item.state.state !== 'offline')
        };
    }

    _updatePowerStationTile() {
        const container = this.shadowRoot.querySelector('.power-stations-layer');
        if (!container) return;

        const debugTiles = this._config.debug_show_tiles === true;
        const selection = this._getPowerStationSelection();
        const entityId = selection.deviceId || selection.legacyEntityId;
        if (!entityId && !debugTiles) {
            if (container.childElementCount) container.innerHTML = '';
            return;
        }

        const data = entityId ? this._buildPowerStationStats() : {
            mode: 'preview',
            deviceId: '',
            title: 'Power Station preview',
            entities: {},
            stats: [],
            summary: { battery: '60%', input: '0', output: '0', remaining: '—', temperature: '—' },
            hasData: true
        };
        const batteryState = this._getPowerStationState(data.entities.battery);
        const inputState = this._getPowerStationState(data.entities.total_input_power);
        const outputState = this._getPowerStationState(data.entities.total_output_power);
        const remainingState = this._getPowerStationState(data.entities.remaining_time);
        const temperatureState = this._getPowerStationState(data.entities.temperature);
        const acOutputState = this._getPowerStationState(data.entities.ac_output);
        const usbOutputState = this._getPowerStationState(data.entities.usb_output);
        const dcOutputState = this._getPowerStationState(data.entities.dc_output);
        const chargingTimeState = this._getPowerStationState(data.entities.charging_time);
        const hash = [
            entityId,
            data.mode,
            batteryState?.state,
            inputState?.state,
            outputState?.state,
            remainingState?.state,
            temperatureState?.state,
            chargingTimeState?.state,
            acOutputState?.state,
            usbOutputState?.state,
            dcOutputState?.state
        ].join('|');

        const posHash = [
            this._config.power_station_x,
            this._config.power_station_y,
            this._config.power_station_width,
            this._config.power_station_height
        ].join('|');

        const x = this._config.power_station_x ?? 26;
        const y = this._config.power_station_y ?? 84;
        const width = this._config.power_station_width ?? 34;
        const height = this._config.power_station_height ?? 18;

        // Position-only change: update styles in-place without re-rendering
        if (this._lastPowerStationData === hash && container.querySelector('.power-station-tile')) {
            if (this._lastPowerStationPos !== posHash) {
                this._lastPowerStationPos = posHash;
                const existingTile = container.querySelector('.power-station-tile');
                if (existingTile) {
                    existingTile.style.top = `${y}%`;
                    existingTile.style.left = `${x}%`;
                    existingTile.style.width = `${width}%`;
                    existingTile.style.height = `${height}%`;
                }
            }
            if (this._powerDialogOpen) this._updatePowerStationDialog(data);
            return;
        }
        this._lastPowerStationData = hash;
        this._lastPowerStationPos = posHash;

                if (!data.hasData && !debugTiles) {
                        if (container.childElementCount) container.innerHTML = '';
                        if (this._powerDialogOpen) this._closePowerStationDialog(false);
                        return;
                }

        const inputSummary = this._formatPowerStationSummaryValue(data.summary.input);
        const outputSummary = this._formatPowerStationSummaryValue(data.summary.output);
        const batteryMatch = String(data.summary.battery).match(/-?\d*\.?\d+/);
        const batteryPercent = batteryMatch ? Math.max(0, Math.min(100, Number(batteryMatch[0]))) : 0;
        const powerTitle = this._getPowerStationTitle(data, data.title || 'Power Station');

        container.innerHTML = `
          <div class="power-station-tile" role="button" tabindex="0" aria-haspopup="dialog" aria-expanded="${this._powerDialogOpen ? 'true' : 'false'}" data-entity="${escapeHtml(entityId)}" data-device-id="${escapeHtml(data.deviceId || '')}"${debugTiles && !entityId ? ' data-preview="true"' : ''} style="top: ${y}%; left: ${x}%; width: ${width}%; height: ${height}%">
            <div class="power-station-tile__body">
              <ha-icon class="power-station-tile__icon" icon="mdi:home-battery"></ha-icon>
              <div class="power-station-tile__content">
                <div class="power-station-tile__title">${escapeHtml(powerTitle)}</div>
                <div class="power-station-tile__summary">
                  <span class="power-station-tile__io" title="Input power">
                    <span class="power-station-tile__io-label">I</span>
                    <span class="power-station-tile__value power-station-tile__value--input">${escapeHtml(inputSummary)}</span>
                    <span class="power-station-tile__unit">W</span>
                  </span>
                  <span class="power-station-tile__io" title="Output power">
                    <span class="power-station-tile__io-label">O</span>
                    <span class="power-station-tile__value power-station-tile__value--output">${escapeHtml(outputSummary)}</span>
                    <span class="power-station-tile__unit">W</span>
                  </span>
                </div>
                <div class="power-station-tile__meta">
                  <span class="power-station-tile__meta-item power-station-tile__meta-remain">
                    <span class="power-station-tile__meta-label">Remain</span>
                    <span class="power-station-tile__meta-value">${escapeHtml(data.summary.remaining)}</span>
                  </span>
                  <span class="power-station-tile__meta-divider">/</span>
                  <span class="power-station-tile__meta-item power-station-tile__meta-temp">
                    <span class="power-station-tile__meta-label">Temp</span>
                    <span class="power-station-tile__meta-value">${escapeHtml(data.summary.temperature)}</span>
                  </span>
                </div>
              </div>
            </div>
            <div class="power-station-tile__battery">
              <span class="power-station-tile__battery-bar">
                <span class="power-station-tile__battery-fill" style="width: ${batteryPercent}%"></span>
              </span>
              <span class="power-station-tile__battery-value">${escapeHtml(data.summary.battery)}</span>
            </div>
          </div>`;

        this._attachPowerStationHandlers(container);
        this._setPowerTileExpanded(this._powerDialogOpen);
        if (this._powerDialogOpen) this._updatePowerStationDialog(data);
    }

    _getLaundryState(entityId) {
        return entityId && this._hass?.states ? this._hass.states[entityId] || null : null;
    }

    _normalizeLaundryStatus(rawState) {
        const raw = rawState === undefined || rawState === null ? '' : String(rawState).trim();
        const value = raw.toLowerCase().replace(/[_-]+/g, ' ');
        if (!value || value === 'unknown' || value === 'unavailable') {
            return { state: 'unavailable', label: 'Unavailable' };
        }
        if (/\b(error|fault|failure)\b/.test(value)) return { state: 'error', label: 'Error' };
        if (/\b(paused|pause|suspended|suspend)\b/.test(value)) return { state: 'paused', label: 'Paused' };
        if (/\b(done|finished|complete|completed|end)\b/.test(value)) return { state: 'complete', label: 'Complete' };
        if (/\b(on|idle|off|standby|ready|stopped)\b/.test(value)) return { state: 'idle', label: 'Idle' };
        if (/\b(run|running|wash|washing|rinse|rinsing|spin|spinning|dry|drying|working|process|cycle)\b/.test(value)) {
            return { state: 'running', label: 'Running' };
        }
        return {
            state: 'unknown',
            label: value.charAt(0).toUpperCase() + value.slice(1)
        };
    }

    _getLaundryDeviceEntityIds(deviceId) {
        return this._getDeviceEntityIds(deviceId);
    }

    _findLaundryEntityId(entityIds, suffix, domains, excludeSuffixes = []) {
        const suffixToken = `_${suffix}`;
        const allowed = Array.isArray(domains) ? domains : [domains];
        return entityIds.find((entityId) => {
            const [entityDomain, objectId] = entityId.split('.');
            return allowed.includes(entityDomain)
                && objectId.endsWith(suffixToken)
                && !excludeSuffixes.some((excluded) => objectId.endsWith(excluded));
        }) || null;
    }

    _getLaundryDeviceName(deviceId) {
        const device = deviceId ? this._hass?.devices?.[deviceId] : null;
        return device?.name_by_user || device?.name || null;
    }

    _resolveLaundryEntities(deviceId) {
        const entityIds = this._getLaundryDeviceEntityIds(deviceId);
        return {
            status: this._findLaundryEntityId(entityIds, LAUNDRY_ENTITY_SUFFIXES.status, 'sensor'),
            remaining: this._findLaundryEntityId(entityIds, LAUNDRY_ENTITY_SUFFIXES.remaining, 'sensor'),
            total: this._findLaundryEntityId(entityIds, LAUNDRY_ENTITY_SUFFIXES.total, 'sensor'),
            start: this._findLaundryEntityId(entityIds, LAUNDRY_ENTITY_SUFFIXES.start, 'button'),
            program: this._findLaundryEntityId(entityIds, 'selected_program', ['sensor', 'select'], ['_of_selected_program']),
            phase: this._findLaundryEntityId(entityIds, 'current_program_phase', 'sensor'),
            temperature: this._findLaundryEntityId(entityIds, 'temperature', ['sensor', 'select']),
            door: this._findLaundryEntityId(entityIds, 'door_status', ['sensor', 'binary_sensor'])
                || this._findLaundryEntityId(entityIds, 'door', ['binary_sensor', 'sensor']),
            energy: this._findLaundryEntityId(entityIds, 'electricity_consumption', 'sensor'),
            water: this._findLaundryEntityId(entityIds, 'water_consumption', 'sensor'),
            spin: this._findLaundryEntityId(entityIds, 'default_spin_speed', ['sensor', 'select'])
                || this._findLaundryEntityId(entityIds, 'spin_speed', ['select', 'sensor']),
            name: this._getLaundryDeviceName(deviceId)
        };
    }

    _getLaundryNumericState(entityId) {
        const state = this._getLaundryState(entityId);
        if (!state || state.state === 'unknown' || state.state === 'unavailable') return null;
        const value = Number(state.state);
        return Number.isFinite(value) ? value : null;
    }

    _getLaundryProgress(remainingEntityId, totalEntityId) {
        const remaining = this._getLaundryNumericState(remainingEntityId);
        const total = this._getLaundryNumericState(totalEntityId);
        if (remaining === null || total === null || total <= 0) return null;
        return Math.min(100, Math.max(0, (1 - remaining / total) * 100));
    }

    _getLaundryRemaining(entityId) {
        const state = this._getLaundryState(entityId);
        if (!state || state.state === 'unknown' || state.state === 'unavailable') return '';
        const value = String(state.state).trim();
        if (!value) return '';
        const unit = String(state.attributes?.unit_of_measurement || '').trim();
        if (unit) return `${value} ${unit}`;
        return Number.isFinite(Number(value)) ? `${value} min` : value;
    }

    _createLaundryAppliance(role) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `laundry-appliance laundry-appliance--${role}`;
        button.dataset.role = role;
        button.setAttribute('aria-haspopup', 'dialog');
        button.setAttribute('aria-expanded', 'false');
        const isDryer = role === 'dryer';
        const drum = isDryer
            ? `<g class="laundry-appliance__drum">
                        <circle cx="34" cy="41.5" r="16.4" fill="none"></circle>
                        <path d="M34 30.4 a 11.2 11.2 0 0 1 9.6 5.6" fill="none" stroke="#ffc272" stroke-width="1.7" stroke-linecap="round" opacity=".9"></path>
                        <path d="M44.2 39.8 a 11.2 11.2 0 0 1 -3.6 12.6" fill="none" stroke="#ffc272" stroke-width="1.7" stroke-linecap="round" opacity=".7"></path>
                        <path d="M26.4 50.4 a 11.2 11.2 0 0 1 -3.1 -6.6" fill="none" stroke="#ffc272" stroke-width="1.7" stroke-linecap="round" opacity=".5"></path>
                    </g>`
            : `<path d="M15 48.5 c3.2,-2.5 6.4,-2.5 9.6,0 s6.4,2.5 9.6,0 s6.4,-2.5 9.6,0 s6.4,2.5 9.6,0 V60 H15 Z" fill="#4aa8bf" opacity=".55"></path>
                    <path d="M15 48.5 c3.2,-2.5 6.4,-2.5 9.6,0 s6.4,2.5 9.6,0 s6.4,-2.5 9.6,0 s6.4,2.5 9.6,0" fill="none" stroke="#d6f6fa" stroke-width=".9" opacity=".7"></path>
                    <g class="laundry-appliance__drum">
                        <circle cx="34" cy="41.5" r="16.4" fill="none"></circle>
                        <path d="M34 36.6 a 6.5 6.5 0 0 1 6.4 5.6" fill="none" stroke="#cfeff5" stroke-width="1.1" stroke-linecap="round" opacity=".5"></path>
                        <path d="M27.4 45.6 a 6.5 6.5 0 0 1 -1.2 -4.4" fill="none" stroke="#cfeff5" stroke-width="1.1" stroke-linecap="round" opacity=".4"></path>
                        <circle cx="24.5" cy="52.4" r="1.15" fill="#e9fdff" opacity=".6"></circle>
                        <circle cx="40.5" cy="54.2" r=".9" fill="#e9fdff" opacity=".5"></circle>
                    </g>`;
        button.innerHTML = `
            <span class="laundry-appliance__machine" aria-hidden="true">
                <svg class="laundry-appliance__icon" viewBox="0 0 68 72" focusable="false">
                    <defs>
                        <linearGradient id="hcLaundryBody-${role}" x1="0" y1="0" x2=".42" y2="1">
                            <stop offset="0" stop-color="#fdfeff"></stop>
                            <stop offset=".5" stop-color="#e9f0f4"></stop>
                            <stop offset="1" stop-color="#c2d1d9"></stop>
                        </linearGradient>
                        <linearGradient id="hcLaundryPanel-${role}" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0" stop-color="#e2ebef"></stop>
                            <stop offset="1" stop-color="#bacad3"></stop>
                        </linearGradient>
                        <linearGradient id="hcLaundryRim-${role}" x1=".15" y1="0" x2=".85" y2="1">
                            <stop offset="0" stop-color="#fdfefe"></stop>
                            <stop offset=".45" stop-color="#dde7ec"></stop>
                            <stop offset="1" stop-color="#a4b7c1"></stop>
                        </linearGradient>
                        <radialGradient id="hcLaundryGlass-${role}" cx=".34" cy=".26" r=".92">
                            <stop offset="0" stop-color="${isDryer ? '#aebac0' : '#b3d4e0'}"></stop>
                            <stop offset=".42" stop-color="${isDryer ? '#4e4c48' : '#527785'}"></stop>
                            <stop offset="1" stop-color="${isDryer ? '#16171a' : '#12222b'}"></stop>
                        </radialGradient>
                        <clipPath id="hcLaundryGlassClip-${role}"><circle cx="34" cy="41.5" r="16.4"></circle></clipPath>
                    </defs>
                    <rect x="12" y="64" width="11" height="4.6" rx="1.8" fill="#8496a0"></rect>
                    <rect x="45" y="64" width="11" height="4.6" rx="1.8" fill="#8496a0"></rect>
                    <rect x="2" y="1.5" width="64" height="64" rx="8.5" fill="url(#hcLaundryBody-${role})" stroke="rgba(14,28,36,.45)" stroke-width=".9"></rect>
                    <rect x="6.5" y="5" width="55" height="10.5" rx="4.2" fill="url(#hcLaundryPanel-${role})" stroke="rgba(30,50,60,.24)" stroke-width=".8"></rect>
                    <rect x="10.5" y="7.2" width="23" height="6.1" rx="1.8" fill="#203845"></rect>
                    <rect x="12.6" y="9.1" width="7" height="1.3" rx=".65" fill="${isDryer ? '#f3c96b' : '#8ee3ea'}"></rect>
                    <rect x="12.6" y="11" width="4.4" height="1" rx=".5" fill="rgba(255,255,255,.45)"></rect>
                    <circle cx="51.5" cy="10.25" r="4.7" fill="#a6b7c0" stroke="#6f828c" stroke-width=".9"></circle>
                    <circle cx="51.5" cy="10.25" r="2.9" fill="#eaf1f4"></circle>
                    <path d="M51.5 10.25 L49.6 8" stroke="#5a6e78" stroke-width="1.2" stroke-linecap="round"></path>
                    <path d="M5 16.4 H63" stroke="rgba(28,48,58,.14)" stroke-width=".8"></path>
                    <circle cx="34" cy="41.5" r="19.6" fill="url(#hcLaundryRim-${role})" stroke="rgba(16,30,38,.5)" stroke-width=".9"></circle>
                    <circle cx="34" cy="41.5" r="16.4" fill="url(#hcLaundryGlass-${role})"></circle>
                    <g clip-path="url(#hcLaundryGlassClip-${role})">
                        ${drum}
                        <path d="M21.5 36.4 a 12.4 12.4 0 0 1 10.6 -6.4" fill="none" stroke="#eefbfe" stroke-width="2.2" stroke-linecap="round" opacity=".3"></path>
                    </g>
                    <circle cx="34" cy="41.5" r="16.4" fill="none" stroke="rgba(4,13,18,.55)" stroke-width="1.3"></circle>
                    <rect x="12.6" y="37.4" width="3.2" height="8.2" rx="1.6" fill="#93a6b0" stroke="rgba(10,22,28,.35)" stroke-width=".6"></rect>
                </svg>
            </span>
            <span class="laundry-appliance__text">
                <span class="laundry-appliance__name"></span>
                <span class="laundry-appliance__state"></span>
                <span class="laundry-appliance__bar" role="progressbar" aria-valuemin="0" aria-valuemax="100">
                    <span class="laundry-appliance__bar-fill"></span>
                </span>
            </span>`;
        button.addEventListener('animationend', (event) => {
            if (event.animationName === 'hcLaundryComplete') button.classList.remove('is-completing');
        });
        return button;
    }

    _attachLaundryHandlers(container) {
        if (this._laundryContainer === container) return;
        this._laundryContainer = container;
        container.addEventListener('click', (event) => {
            const appliance = event.target.closest('.laundry-appliance');
            if (!appliance || !container.contains(appliance)) return;
            event.preventDefault();
            event.stopPropagation();
            this._openLaundryDialog(appliance.dataset.role);
        });
    }

    _formatLaundryEntityValue(entityId) {
        const state = this._getLaundryState(entityId);
        if (!state) return '';
        const raw = String(state.state).trim();
        if (!raw || raw === 'unknown' || raw === 'unavailable') return '';
        const text = raw.replace(/[_-]+/g, ' ');
        const label = text.charAt(0).toUpperCase() + text.slice(1);
        const unit = String(state.attributes?.unit_of_measurement || '').trim();
        return unit ? `${label} ${unit}` : label;
    }

    _formatLaundryHumanValue(entityId) {
        const state = this._getLaundryState(entityId);
        if (!state) return '';
        const raw = String(state.state).trim();
        if (!raw || raw === 'unknown' || raw === 'unavailable') return '';
        const attributeLabel = state.attributes?.program_name || state.attributes?.phase_name || state.attributes?.label;
        if (typeof attributeLabel === 'string' && attributeLabel.trim()) return attributeLabel.trim();
        // ConnectLife exposes program and phase as numeric IDs on models whose mapping has no
        // enum labels. Those IDs are model-specific, so a bare code would mislead instead of inform.
        if (/^\d+(?:\.\d+)?$/.test(raw)) return '';
        const text = raw.replace(/[_-]+/g, ' ');
        return text.charAt(0).toUpperCase() + text.slice(1);
    }

    _formatLaundryTemperature(entityId) {
        const formatted = this._formatLaundryEntityValue(entityId);
        if (!formatted) return '';
        const state = this._getLaundryState(entityId);
        if (state?.attributes?.unit_of_measurement) return formatted;
        if (/^\d+(?:\.\d+)?$/.test(formatted)) {
            return Number(formatted) === 0 ? 'Cold' : `${formatted} °C`;
        }
        return formatted;
    }

    _formatLaundrySpin(entityId) {
        const formatted = this._formatLaundryEntityValue(entityId);
        if (!formatted) return '';
        const state = this._getLaundryState(entityId);
        if (state?.attributes?.unit_of_measurement) return formatted;
        if (!/^\d+(?:\.\d+)?$/.test(formatted)) return formatted;
        const value = Number(formatted);
        if (!Number.isFinite(value)) return formatted;
        // ConnectLife reports spin settings as option values (6, 8, … 14) rather than 600–1400 rpm.
        const rpm = value > 0 && value < 100 ? value * 100 : value;
        return rpm === 0 ? 'None' : `${rpm} rpm`;
    }

    _formatLaundryDoor(entityId) {
        const state = this._getLaundryState(entityId);
        const raw = String(state?.state ?? '').trim().toLowerCase();
        if (raw === 'on') return 'Open';
        if (raw === 'off') return 'Closed';
        return this._formatLaundryEntityValue(entityId);
    }

    _openLaundryDialog(role) {
        const layer = this._laundryDialogLayer;
        if (!layer) return;
        if (!(this._lastLaundryAppliances || []).some((item) => item.role === role)) return;
        if (this._selectedAircraftId !== null) this._setSelectedAircraft(null);
        if (this._powerDialogOpen) this._closePowerStationDialog(false);
        this._selectedLaundryRole = role;
        layer.hidden = false;
        this._updateLaundryTile();
        layer.querySelector('.aircraft-dialog__close').focus();
    }

    _closeLaundryDialog(returnFocus = true) {
        const role = this._selectedLaundryRole;
        this._selectedLaundryRole = null;
        if (this._laundryDialogLayer) this._laundryDialogLayer.hidden = true;
        this.shadowRoot.querySelectorAll('.laundry-appliance').forEach((button) => {
            button.setAttribute('aria-expanded', 'false');
        });
        if (returnFocus && role) {
            this.shadowRoot.querySelector(`.laundry-appliance[data-role="${role}"]`)?.focus();
        }
    }

    _updateLaundryDialog(item, status, progress, remaining) {
        const layer = this._laundryDialogLayer;
        if (!layer) return;
        const dialog = layer.querySelector('.aircraft-dialog');
        const statusEntity = this._getLaundryState(item.status);
        const name = item.name || statusEntity?.attributes?.friendly_name || item.fallbackName;
        const program = this._formatLaundryHumanValue(item.program);
        const phase = this._formatLaundryHumanValue(item.phase);
        const total = this._formatLaundryEntityValue(item.total);
        const rows = [
            ['Program', program],
            ['Phase', phase],
            ['Door', this._formatLaundryDoor(item.door)],
            ['Temperature', this._formatLaundryTemperature(item.temperature)],
            ['Energy', this._formatLaundryEntityValue(item.energy)],
            ['Water', this._formatLaundryEntityValue(item.water)],
            ['Spin speed', this._formatLaundrySpin(item.spin)],
            ['Total time', total]
        ];
        const visibleRows = rows.filter(([, value]) => value);

        const infoKey = [name, status.state, status.label, remaining, progress, ...visibleRows.flat(), item.deviceId].join('|');
        if (dialog.dataset.infoKey === infoKey) return;
        dialog.dataset.infoKey = infoKey;

        dialog.setAttribute('aria-label', `${name} details`);
        dialog.querySelector('.laundry-dialog__title').textContent = name;

        const statusElement = dialog.querySelector('.dialog-status');
        statusElement.textContent = status.label;
        statusElement.dataset.state = status.state;

        const remainingElement = dialog.querySelector('.laundry-dialog__remaining');
        remainingElement.textContent = remaining;
        dialog.querySelector('.laundry-dialog__remaining-group').hidden = !remaining;

        const progressBlock = dialog.querySelector('.laundry-dialog__progress-block');
        const progressBar = dialog.querySelector('.laundry-dialog__progress');
        const progressFill = dialog.querySelector('.laundry-dialog__progress-fill');
        const progressCaption = dialog.querySelector('.laundry-dialog__progress-caption');
        const progressValue = typeof progress === 'number' && Number.isFinite(progress) ? Math.round(progress) : null;
        progressBlock.hidden = progressValue === null;
        progressBlock.dataset.state = status.state;
        if (progressValue === null) {
            progressFill.style.width = '0%';
            progressBar.removeAttribute('aria-valuenow');
            progressBar.removeAttribute('aria-valuetext');
            progressCaption.textContent = '';
        } else {
            progressFill.style.width = `${progressValue}%`;
            progressBar.setAttribute('aria-valuenow', String(progressValue));
            progressBar.setAttribute('aria-valuetext', `${progressValue}% complete`);
            progressCaption.textContent = status.state === 'complete'
                ? 'Done'
                : `${progressValue}% complete`;
        }

        const metrics = dialog.querySelector('.laundry-dialog__metrics');
        metrics.replaceChildren(...visibleRows.map(([label, value]) => {
            const row = document.createElement('div');
            row.className = 'aircraft-dialog__row';
            const labelElement = document.createElement('span');
            labelElement.textContent = label;
            const valueElement = document.createElement('b');
            valueElement.textContent = value;
            row.append(labelElement, valueElement);
            return row;
        }));

        const deviceId = item.deviceId || '';
        const link = dialog.querySelector('.laundry-dialog__open');
        link.hidden = !deviceId;
        if (deviceId) link.setAttribute('href', `/config/devices/device/${encodeURIComponent(deviceId)}`);
        else link.removeAttribute('href');
    }

    _updateLaundryTile() {
        const container = this.shadowRoot.querySelector('.laundry-layer');
        if (!container) return;

        const appliances = [
            { role: 'washer', deviceId: this._config.washer_device_id, fallbackName: 'Washing machine' },
            { role: 'dryer', deviceId: this._config.dryer_device_id, fallbackName: 'Dryer' }
        ].map((item) => {
            const deviceId = typeof item.deviceId === 'string' ? item.deviceId.trim() : '';
            return { ...item, deviceId, ...this._resolveLaundryEntities(deviceId) };
        }).filter((item) => item.deviceId);

        const visible = appliances.filter((item) =>
            this._normalizeLaundryStatus(this._getLaundryState(item.status)?.state).state !== 'unavailable'
        );

        const debugTiles = this._config.debug_show_tiles === true;
        let previewOnly = false;
        if (visible.length === 0 && debugTiles) {
            // Debug preview: configured appliances stay visible while offline;
            // with nothing configured, place placeholder machines for positioning.
            previewOnly = true;
            if (appliances.length) {
                appliances.forEach((item) => visible.push(item));
            } else {
                ['washer', 'dryer'].forEach((role) => visible.push({
                    role,
                    deviceId: '',
                    debug: true,
                    status: null, remaining: null, total: null, start: null, program: null,
                    phase: null, temperature: null, door: null, energy: null, water: null, spin: null,
                    name: role === 'dryer' ? 'Dryer preview' : 'Washer preview',
                    fallbackName: role === 'dryer' ? 'Dryer' : 'Washing machine'
                }));
            }
        }

        if (visible.length === 0) {
            if (container.childElementCount) container.replaceChildren();
            this._lastLaundryConfig = null;
            this._lastLaundryStatuses = { washer: null, dryer: null };
            this._lastLaundryAppliances = [];
            if (this._selectedLaundryRole !== null) this._closeLaundryDialog(false);
            return;
        }
        for (const role of ['washer', 'dryer']) {
            if (!visible.some((item) => item.role === role)) this._lastLaundryStatuses[role] = null;
        }
        this._lastLaundryAppliances = visible;

        const configHash = JSON.stringify(visible.map(({ role, deviceId, status, remaining, total, start, program, phase, temperature, door, energy, water, spin, name }) =>
            [role, deviceId, status, remaining, total, start, program, phase, temperature, door, energy, water, spin, name]
        ));
        let tile = container.querySelector('.laundry-appliances-tile');
        if (this._lastLaundryConfig !== configHash || !tile) {
            tile = document.createElement('div');
            tile.className = 'laundry-appliances-tile';
            tile.setAttribute('role', 'group');
            tile.setAttribute('aria-label', visible.length === 1 ? 'Laundry appliance' : 'Laundry appliances');
            const grid = document.createElement('div');
            grid.className = 'laundry-appliances-grid';
            grid.dataset.count = String(visible.length);
            visible.forEach((item) => grid.appendChild(this._createLaundryAppliance(item.role)));
            tile.appendChild(grid);
            container.replaceChildren(tile);
            this._lastLaundryConfig = configHash;
        }

        const positionValue = (key, fallback, min, max) => {
            const rawValue = this._config[key];
            const value = Number(rawValue);
            return Math.min(max, Math.max(min, rawValue !== null && rawValue !== '' && Number.isFinite(value) ? value : fallback));
        };
        const position = {
            x: positionValue('laundry_tile_x', 72, 0, 100),
            y: positionValue('laundry_tile_y', 82, 0, 100),
            width: positionValue('laundry_tile_width', 24, 16, 100),
            height: positionValue('laundry_tile_height', 16, 10, 50)
        };
        tile.style.top = `${position.y}%`;
        tile.style.left = `${position.x}%`;
        tile.style.width = `${position.width}%`;
        tile.style.height = `${position.height}%`;
        if (previewOnly) tile.dataset.preview = 'true';
        else delete tile.dataset.preview;
        this._attachLaundryHandlers(container);

        visible.forEach((item) => {
            const button = tile.querySelector(`.laundry-appliance[data-role="${item.role}"]`);
            if (!button) return;
            button.dataset.statusEntity = item.status || '';
            button.dataset.controlEntity = item.start || '';
            button.setAttribute('aria-expanded', String(this._selectedLaundryRole === item.role));

            const statusEntity = this._getLaundryState(item.status);
            const status = item.debug
                ? { state: 'idle', label: 'Preview' }
                : this._normalizeLaundryStatus(statusEntity?.state);
            const previousStatus = this._lastLaundryStatuses[item.role];
            button.classList.remove(
                'is-running', 'is-paused', 'is-complete', 'is-idle', 'is-unavailable', 'is-error', 'is-unknown'
            );
            button.classList.add(`is-${status.state}`);
            if (status.state === 'complete' && previousStatus !== 'complete' && !this._reduceMotion) {
                button.classList.add('is-completing');
            } else {
                button.classList.remove('is-completing');
            }
            this._lastLaundryStatuses[item.role] = status.state;

            const name = item.name || statusEntity?.attributes?.friendly_name || item.fallbackName;
            const activeCycle = status.state === 'running' || status.state === 'paused';
            const progress = activeCycle ? this._getLaundryProgress(item.remaining, item.total) : null;
            const determinateProgress = status.state === 'complete' ? 100 : progress;
            const remaining = activeCycle ? this._getLaundryRemaining(item.remaining) : '';
            const indeterminate = determinateProgress === null && status.state === 'running';
            const bar = button.querySelector('.laundry-appliance__bar');
            const barFill = button.querySelector('.laundry-appliance__bar-fill');
            barFill.style.width = determinateProgress === null ? '' : `${determinateProgress}%`;
            button.classList.toggle('is-indeterminate', indeterminate);

            const progressLabel = determinateProgress === null
                ? (activeCycle ? 'Progress unavailable' : 'No active cycle')
                : `${Math.round(determinateProgress)}% complete`;
            const remainingLabel = remaining ? `, ${remaining} remaining` : '';
            const stateText = activeCycle && remaining
                ? remaining
                : status.state === 'complete'
                    ? 'Done'
                    : status.state === 'unavailable'
                        ? 'Offline'
                        : status.label;
            button.setAttribute('aria-label', `${name}, ${status.label}${remainingLabel}, ${progressLabel}`);
            button.setAttribute('title', `${name} — ${status.label}${remainingLabel}`);
            bar.setAttribute('aria-label', `${name} cycle progress`);
            bar.setAttribute('aria-valuetext', progressLabel);
            if (determinateProgress === null) {
                bar.removeAttribute('aria-valuenow');
            } else {
                bar.setAttribute('aria-valuenow', String(Math.round(determinateProgress)));
            }

            button.querySelector('.laundry-appliance__name').textContent = name;
            button.querySelector('.laundry-appliance__state').textContent = stateText;

            if (this._selectedLaundryRole === item.role) {
                this._updateLaundryDialog(item, status, determinateProgress, remaining);
            }
        });

        if (this._selectedLaundryRole !== null && !visible.some((item) => item.role === this._selectedLaundryRole)) {
            this._closeLaundryDialog(false);
        }
    }

    _attachPowerStationHandlers(container) {
        if (this._powerStationHandlersAttached) return;
        this._powerStationHandlersAttached = true;

        let pressedTile = null;
        let activePointerId = null;
        let startX = 0, startY = 0;
        let pressMoved = false;
        let longPressActive = false;
        let longPressTimer = null;
        const MOVE_THRESHOLD = 10;

        const clearPress = () => {
            if (longPressTimer) clearTimeout(longPressTimer);
            longPressTimer = null;
            pressedTile = null;
            activePointerId = null;
            pressMoved = false;
            longPressActive = false;
        };

        const handleStart = (e) => {
            if (!e.isPrimary || e.button !== 0) return;
            const tile = e.target.closest('.power-station-tile');
            if (!tile) return;
            clearPress();
            pressedTile = tile;
            activePointerId = e.pointerId;
            startX = e.clientX;
            startY = e.clientY;
            tile.setPointerCapture(e.pointerId);
            longPressTimer = setTimeout(() => {
                longPressTimer = null;
                if (pressedTile !== tile || activePointerId !== e.pointerId || pressMoved) return;
                if (!tile.isConnected) {
                    clearPress();
                    return;
                }
                longPressActive = true;
                const deviceId = tile.getAttribute('data-device-id') || null;
                const entityId = tile.getAttribute('data-entity') || null;
                this._showPowerStationMenu(tile, deviceId, entityId);
            }, 500);
        };

        const handleMove = (e) => {
            if (e.pointerId !== activePointerId) return;
            if (Math.abs(e.clientX - startX) > MOVE_THRESHOLD || Math.abs(e.clientY - startY) > MOVE_THRESHOLD) {
                pressMoved = true;
                if (longPressTimer) {
                    clearTimeout(longPressTimer);
                    longPressTimer = null;
                }
            }
        };

        const handleEnd = (e) => {
            if (e.pointerId !== activePointerId || !pressedTile) return;
            const tile = pressedTile;
            const rect = tile.getBoundingClientRect();
            const releasedOnTile = e.clientX >= rect.left && e.clientX <= rect.right &&
                e.clientY >= rect.top && e.clientY <= rect.bottom;
            const shouldOpenDetails = !longPressActive && !pressMoved && releasedOnTile;
            clearPress();
            if (!shouldOpenDetails) return;

            e.stopPropagation();
            const deviceId = tile.getAttribute('data-device-id') || null;
            const entityId = tile.getAttribute('data-entity') || null;
            const key = deviceId || entityId || '';
            if (this._powerDialogOpen && this._powerDialogKey === key) {
                this._closePowerStationDialog();
            } else {
                this._openPowerStationDialog(deviceId, entityId);
            }
        };

        const handleCancel = (e) => {
            if (e.pointerId === activePointerId) clearPress();
        };

        container.addEventListener('pointerdown', handleStart);
        container.addEventListener('pointermove', handleMove);
        container.addEventListener('pointerup', handleEnd);
        container.addEventListener('pointercancel', handleCancel);
        container.addEventListener('lostpointercapture', handleCancel);
        container.addEventListener('click', (event) => {
            if (event.target.closest('.power-station-tile')) event.stopPropagation();
        });
        container.addEventListener('keydown', (event) => {
            const tile = event.target.closest('.power-station-tile');
            if (!tile) return;
            if (event.key === 'Escape' && this._powerDialogOpen) {
                event.preventDefault();
                this._closePowerStationDialog();
                return;
            }
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            const deviceId = tile.getAttribute('data-device-id') || null;
            const entityId = tile.getAttribute('data-entity') || null;
            const key = deviceId || entityId || '';
            if (this._powerDialogOpen && this._powerDialogKey === key) {
                this._closePowerStationDialog();
            } else {
                this._openPowerStationDialog(deviceId, entityId);
            }
        });
    }

    _showPowerStationMenu(tile, deviceId, legacyEntityId) {
        this._closeOpenMenu();
        this._ensureMenuStyles();

        const data = this._buildPowerStationStats();

        const TILE_SUFFIXES = ['battery', 'total_input_power', 'total_output_power', 'remaining_time', 'temperature'];
        const SWITCH_SUFFIXES = ['ac_output', 'usb_output'];

        const ICONS = {
            battery: 'mdi:battery',
            total_input_power: 'mdi:transmission-tower-import',
            total_output_power: 'mdi:transmission-tower-export',
            remaining_time: 'mdi:timer-outline',
            temperature: 'mdi:thermometer',
        };

        const availableStats = data.stats.filter(item =>
            TILE_SUFFIXES.includes(item.suffix) && item.entityId && this._getPowerStationState(item.entityId));
        const items = availableStats.map(item => {
                const state = this._getPowerStationState(item.entityId);
                const val = this._formatPowerStationValue(state);
                return { id: item.entityId, label: `${item.label}: ${val}`, icon: ICONS[item.suffix] || 'mdi:flash', action: 'more-info' };
            });

        const switchStats = data.stats.filter(item =>
            SWITCH_SUFFIXES.includes(item.suffix) && item.entityId);

        // Prefer explicitly configured Oukitel entry ID, fall back to auto-resolved one
        const anyEntityId = availableStats[0]?.entityId;
        const autoEntryId = anyEntityId ? this._hass?.entities?.[anyEntityId]?.config_entry_id : null;
        const configEntryId = this._config.oukitel_integration_id || autoEntryId;

        if (items.length === 0 && switchStats.length === 0 && !configEntryId) return;

        const switchRows = switchStats.map(item => {
            const isOn = this._getPowerStationState(item.entityId)?.state === 'on';
            return `<button type="button" class="entity-menu-item entity-menu-item--switch" role="menuitem" data-action="toggle" data-entity="${escapeHtml(item.entityId)}">
                <span class="switch-left"><ha-icon icon="${escapeHtml(item.icon)}" aria-hidden="true"></ha-icon><span>${escapeHtml(item.label)}</span></span>
                <span class="switch-badge switch-badge--${isOn ? 'on' : 'off'}">${isOn ? 'ON' : 'OFF'}</span>
               </button>`;
        }).join('');

        const reloadRow = configEntryId
            ? `<button type="button" class="entity-menu-item entity-menu-item--reload" role="menuitem" data-action="reload">
                <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
                <span>Reload device</span>
               </button>`
            : '';

        const menu = document.createElement('div');
        menu.className = 'entity-menu';
        menu.setAttribute('role', 'menu');
        menu.setAttribute('aria-label', 'Power station actions');
        menu.innerHTML = items.map(ent => `
            <button type="button" class="entity-menu-item" role="menuitem" data-entity="${escapeHtml(ent.id)}">
                <ha-icon icon="${escapeHtml(ent.icon)}" aria-hidden="true"></ha-icon>
                <span>${escapeHtml(ent.label)}</span>
            </button>`).join('')
            + (switchRows ? `<div class="entity-menu-separator" role="separator"></div>${switchRows}` : '')
            + (reloadRow ? `<div class="entity-menu-separator" role="separator"></div>${reloadRow}` : '');

        const rect = tile.getBoundingClientRect();
        document.body.appendChild(menu);
        // Batch dimension reads before style writes (one forced layout, not two)
        const menuH = menu.offsetHeight;
        const menuW = menu.offsetWidth;
        const spaceBelow = window.innerHeight - rect.bottom;
        const top = spaceBelow >= menuH ? rect.bottom : Math.max(8, rect.top - menuH);
        menu.style.top = `${top}px`;
        menu.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - menuW - 8))}px`;

        // Activate on click: mouse, touch, and keyboard without blocking menu scroll
        const handleMenuClick = (e) => {
            const item = e.target.closest('.entity-menu-item');
            if (!item) return;
            e.stopPropagation();
            if (item.dataset.action === 'reload' && configEntryId) {
                this._hass.callService('homeassistant', 'reload_config_entry', { entry_id: configEntryId });
            } else if (item.dataset.action === 'toggle' && item.dataset.entity) {
                this._hass.callService('switch', 'toggle', {}, { entity_id: item.dataset.entity });
            } else if (item.dataset.entity) {
                this._fireMoreInfo(item.dataset.entity);
            } else {
                return;
            }
            this._openMenu?.close(true);
        };
        const handleMenuKeydown = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                this._openMenu?.close(true);
                return;
            }
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
            const items = [...menu.querySelectorAll('.entity-menu-item')];
            if (!items.length) return;
            e.preventDefault();
            const current = items.indexOf(document.activeElement);
            let next;
            if (e.key === 'Home') next = 0;
            else if (e.key === 'End') next = items.length - 1;
            else if (e.key === 'ArrowDown') next = current < 0 ? 0 : (current + 1) % items.length;
            else next = current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length;
            items[next].focus();
        };
        const closeMenu = (e) => {
            if (e.target instanceof Element && e.target.closest('.entity-menu')) return;
            this._openMenu?.close(false);
        };
        let outsideTimer = null;
        const cleanup = () => {
            clearTimeout(outsideTimer);
            document.removeEventListener('pointerdown', closeMenu);
            menu.removeEventListener('click', handleMenuClick);
            menu.removeEventListener('keydown', handleMenuKeydown);
        };
        menu.addEventListener('click', handleMenuClick);
        menu.addEventListener('keydown', handleMenuKeydown);
        this._registerOpenMenu(menu, cleanup, tile);
        // Delay outside-close so the opening press doesn't immediately dismiss
        outsideTimer = setTimeout(() => {
            outsideTimer = null;
            document.addEventListener('pointerdown', closeMenu);
        }, 150);
        menu.querySelector('.entity-menu-item')?.focus();
    }

    _openPowerStationDialog(deviceId, legacyEntityId = null) {
        const layer = this._powerDialogLayer;
        if (!layer) return;
        const data = this._buildPowerStationStats();
        if (!data.hasData && !data.deviceId && !legacyEntityId) return;
        if (this._selectedAircraftId !== null) this._setSelectedAircraft(null);
        if (this._selectedLaundryRole !== null) this._closeLaundryDialog(false);
        this._powerDialogOpen = true;
        this._powerDialogDeviceId = deviceId || data.deviceId || null;
        const dialogKey = deviceId || legacyEntityId || data.deviceId || '';
        this._powerDialogKey = dialogKey;
        this._setPowerTileExpanded(true);
        layer.hidden = false;
        this._updatePowerStationDialog(data);
        layer.querySelector('.aircraft-dialog__close').focus();
    }

    _setPowerTileExpanded(expanded) {
        this.shadowRoot.querySelectorAll('.power-station-tile').forEach((tile) => {
            tile.setAttribute('aria-expanded', String(expanded));
        });
    }

    _closePowerStationDialog(returnFocus = true) {
        const key = this._powerDialogKey;
        this._powerDialogOpen = false;
        this._powerDialogKey = null;
        if (this._powerDialogLayer) this._powerDialogLayer.hidden = true;
        this._setPowerTileExpanded(false);
        if (returnFocus && key) {
            const tile = [...this.shadowRoot.querySelectorAll('.power-station-tile')].find((entry) =>
                (entry.getAttribute('data-device-id') || entry.getAttribute('data-entity') || '') === key
            );
            tile?.focus();
        }
    }

    _updatePowerStationDialog(data = this._buildPowerStationStats()) {
        const layer = this._powerDialogLayer;
        if (!layer || !this._powerDialogOpen) return;
        const dialog = layer.querySelector('.aircraft-dialog');
        const deviceId = this._powerDialogDeviceId || data.deviceId || '';
        const title = this._getPowerStationDeviceName(deviceId) || data.title || 'Power Station';
        const status = this._getPowerStationTitle(data, data.title || 'Power Station');
        const statusLabel = status && status !== title ? status : '';
        const battery = data.summary?.battery || '';
        const batteryMatch = String(battery).match(/-?\d*\.?\d+/);
        const batteryPercent = batteryMatch ? Math.max(0, Math.min(100, Number(batteryMatch[0]))) : null;
        const input = this._formatPowerStationFlowValue(data.summary?.input);
        const output = this._formatPowerStationFlowValue(data.summary?.output);
        const timeValue = statusLabel === 'Charging'
            ? this._formatPowerStationRemainingValue(this._getPowerStationState(data.entities?.charging_time))
            : data.summary?.remaining;
        const timeText = timeValue && timeValue !== '—'
            ? (statusLabel === 'Charging' ? `${timeValue} to full` : `${timeValue} remaining`)
            : '';
        const temperature = data.summary?.temperature && data.summary.temperature !== '—' ? data.summary.temperature : '';
        const caption = [timeText, temperature].filter(Boolean).join(' · ');
        const outputKeys = ['ac_output', 'usb_output', 'dc_output'];
        const outputStates = {};
        for (const key of outputKeys) outputStates[key] = this._getPowerStationState(data.entities?.[key])?.state || '';

        const infoKey = [title, statusLabel, battery, batteryPercent, input, output, caption, ...Object.values(outputStates), deviceId].join('|');
        if (dialog.dataset.infoKey === infoKey) return;
        dialog.dataset.infoKey = infoKey;

        dialog.setAttribute('aria-label', `${title} details`);
        dialog.querySelector('.power-dialog__title').textContent = title;

        const statusElement = dialog.querySelector('.power-dialog__status');
        statusElement.textContent = statusLabel;
        statusElement.hidden = !statusLabel;
        statusElement.dataset.state = statusLabel.toLowerCase();

        dialog.querySelector('.power-dialog__battery').textContent = battery && battery !== '—' ? battery : '—';
        dialog.querySelector('.power-dialog__caption').textContent = caption;
        const meter = dialog.querySelector('.power-dialog__battery-meter');
        const fill = dialog.querySelector('.power-dialog__battery-fill');
        meter.hidden = batteryPercent === null;
        if (batteryPercent === null) {
            fill.style.width = '0%';
            meter.removeAttribute('aria-valuenow');
            meter.removeAttribute('aria-valuetext');
        } else {
            const percent = Math.round(batteryPercent);
            fill.style.width = `${percent}%`;
            meter.setAttribute('aria-valuenow', String(percent));
            meter.setAttribute('aria-valuetext', `${percent}%`);
        }

        dialog.querySelector('.power-dialog__input').textContent = input;
        dialog.querySelector('.power-dialog__output').textContent = output;

        const outputs = dialog.querySelector('.power-dialog__outputs');
        let hasOutput = false;
        for (const key of outputKeys) {
            const item = dialog.querySelector(`.power-dialog__output-item[data-key="${key}"]`);
            const button = item.querySelector('.power-dialog__switch');
            const entityId = data.entities?.[key] || '';
            item.hidden = !entityId;
            if (!entityId) continue;
            hasOutput = true;
            const state = outputStates[key];
            button.dataset.entity = entityId;
            button.disabled = state !== 'on' && state !== 'off';
            button.setAttribute('aria-checked', state === 'on' ? 'true' : 'false');
        }
        outputs.hidden = !hasOutput;

        const link = dialog.querySelector('.power-dialog__open');
        link.hidden = !deviceId;
        if (deviceId) link.setAttribute('href', `/config/devices/device/${encodeURIComponent(deviceId)}`);
        else link.removeAttribute('href');
    }

    _attachPowerOutputHandlers(layer) {
        layer?.querySelector('.power-dialog__outputs')?.addEventListener('click', (event) => {
            const button = event.target.closest('.power-dialog__switch');
            if (!button || button.disabled) return;
            const entityId = button.dataset.entity;
            if (!entityId) return;
            const state = this._getPowerStationState(entityId)?.state;
            if (state !== 'on' && state !== 'off') return;
            this._hass.callService('switch', state === 'on' ? 'turn_off' : 'turn_on', { entity_id: entityId });
        });
    }

    // ───────────────────────────────────────────────────────────────────────────
    // DECORATIONS
    // ───────────────────────────────────────────────────────────────────────────

    _updateDecorations() {
        const container = this.shadowRoot.querySelector('.decorations-layer');
        if (!container || !this._config.decorations) return;
        
        const decorations = this._config.decorations;
        const debugMode = this._config.decorations_debug || false;
        
        // Only render if not already done (decorations are static)
        if (this._decorationsRendered && container.children.length > 0) return;
        
        container.innerHTML = decorations.map((dec, index) => {
            const x = dec.x ?? 50;
            const y = dec.y ?? 50;
            const width = dec.width ?? 10;
            const height = dec.height ?? 'auto';
            const image = dec.image || '';
            const animate = dec.animate || false;
            const flipX = dec.flip_x || false;
            const opacity = dec.opacity ?? 1.0;
            
            // Animation class
            let animClass = '';
            if (animate === true || animate === 'bounce') animClass = 'animate-bounce';
            else if (animate === 'sway') animClass = 'animate-sway';
            else if (animate === 'wag') animClass = 'animate-wag';
            
            // Debug border to help with positioning
            const debugStyle = debugMode ? 'border: 2px dashed magenta !important; background: rgba(255,0,255,0.2) !important;' : '';
            
            // Size styling
            const heightStyle = height === 'auto' ? 'height: auto;' : `height: ${height}%;`;
            const flipStyle = flipX ? 'transform: translate(-50%, -50%) scaleX(-1);' : '';
            
            return `
              <div class="decoration ${animClass}" 
                   data-index="${index}"
                   style="top: ${y}%; left: ${x}%; width: ${width}%; ${heightStyle} opacity: ${opacity}; ${flipStyle} ${debugStyle}">
                   <img src="${escapeHtml(image)}" alt="" loading="lazy">
              </div>`;
        }).join('');
        
        this._decorationsRendered = true;
    }
    
    _hexToRgb(hex) {
        // Handle both #RGB and #RRGGBB formats
        const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        if (result) {
            return {
                r: parseInt(result[1], 16),
                g: parseInt(result[2], 16),
                b: parseInt(result[3], 16)
            };
        }
        // Try short format #RGB
        const shortResult = /^#?([a-f\d])([a-f\d])([a-f\d])$/i.exec(hex);
        if (shortResult) {
            return {
                r: parseInt(shortResult[1] + shortResult[1], 16),
                g: parseInt(shortResult[2] + shortResult[2], 16),
                b: parseInt(shortResult[3] + shortResult[3], 16)
            };
        }
        return null;
    }

    _clampCoverage(value) {
        const numeric = Number(value);
        return Number.isFinite(numeric) ? Math.min(100, Math.max(0, numeric)) : 0;
    }

    _normalizeWindSpeed(value, unit) {
        const speed = parseFloat(value);
        if (!Number.isFinite(speed)) return null;
        const normalizedUnit = String(unit || '').trim().toLowerCase();
        if (normalizedUnit === 'm/s' || normalizedUnit === 'mps') return speed * 3.6;
        if (normalizedUnit === 'mph') return speed * 1.609344;
        if (normalizedUnit === 'kn' || normalizedUnit === 'knots' || normalizedUnit === 'kt') return speed * 1.852;
        if (normalizedUnit === 'ft/s' || normalizedUnit === 'fps') return speed * 1.09728;
        return speed;
    }

    _getWindData() {
        let speed = 10, bearing = 270;
        const weatherAttrs = this._hass.states[this._config.weather_entity]?.attributes;
        const speedEntity = this._config.wind_speed_entity
            ? this._hass.states[this._config.wind_speed_entity]
            : null;
        if (speedEntity) {
            const normalized = this._normalizeWindSpeed(speedEntity.state, speedEntity.attributes?.unit_of_measurement);
            if (normalized !== null) speed = normalized;
        } else if (weatherAttrs?.wind_speed !== undefined) {
            // Home Assistant weather entities report wind speed in km/h.
            const normalized = this._normalizeWindSpeed(weatherAttrs.wind_speed, 'km/h');
            if (normalized !== null) speed = normalized;
        }

        const bearingEntity = this._config.wind_direction_entity
            ? this._hass.states[this._config.wind_direction_entity]
            : null;
        const bearingSource = bearingEntity ? parseFloat(bearingEntity.state) : NaN;
        if (Number.isFinite(bearingSource)) bearing = bearingSource;
        else if (weatherAttrs?.wind_bearing !== undefined) {
            const attributeBearing = parseFloat(weatherAttrs.wind_bearing);
            if (Number.isFinite(attributeBearing)) bearing = attributeBearing;
        }

        return { speed: Number.isFinite(speed) ? speed : 5, bearing: Number.isFinite(bearing) ? bearing : 270 };
    }

    _getCloudCoverage() {
        const cloudEnt = this._config.cloud_coverage_entity;
        if (cloudEnt && this._hass.states[cloudEnt]) {
            const val = parseFloat(this._hass.states[cloudEnt].state);
            return Number.isFinite(val) ? this._clampCoverage(val) : 0;
        }
        const attributeCoverage = this._hass.states[this._config.weather_entity]?.attributes?.cloud_coverage;
        const value = parseFloat(attributeCoverage);
        return Number.isFinite(value) ? this._clampCoverage(value) : 0;
    }

    _getSunElevation() {
        // Check for test override first
        if (this._config.test_elevation !== undefined) {
            return this._config.test_elevation;
        }
        
        // Option 1: Dedicated elevation sensor (e.g., sensor.sun_solar_elevation)
        if (this._config.sun_elevation_entity) {
            const elevState = this._hass.states[this._config.sun_elevation_entity];
            if (elevState && elevState.state !== 'unknown' && elevState.state !== 'unavailable') {
                const elevation = parseFloat(elevState.state);
                if (!isNaN(elevation)) {
                    return elevation;
                }
            }
        }
        
        // Option 2: Standard sun.sun entity with elevation attribute
        const sunEnt = this._config.sun_entity || 'sun.sun';
        const sunState = this._hass.states[sunEnt];
        
        if (sunState && sunState.attributes && sunState.attributes.elevation !== undefined) {
            const elevation = parseFloat(sunState.attributes.elevation);
            if (!isNaN(elevation)) {
                return elevation;
            }
        }
        
        return null;
    }

    _lerpColor(color1, color2, factor) {
        // Linear interpolation between two colors
        const c1 = this._hexToRgb(color1);
        const c2 = this._hexToRgb(color2);
        if (!c1 || !c2) return color1;
        
        const r = Math.round(c1.r + (c2.r - c1.r) * factor);
        const g = Math.round(c1.g + (c2.g - c1.g) * factor);
        const b = Math.round(c1.b + (c2.b - c1.b) * factor);
        
        return `rgb(${r}, ${g}, ${b})`;
    }

    _getSkyGradient(elevation) {
        // Define color schemes for different sun elevations
        // Based on atmospheric Rayleigh scattering
        
        let topColor, horizonColor, bottomColor;
        
        if (elevation === null || elevation === undefined) {
            // Fallback to simple day/night
            const sunEnt = this._config.sun_entity || 'sun.sun';
            const isNight = this._hass.states[sunEnt]?.state === 'below_horizon';
            topColor = isNight ? '#0a1628' : '#87CEEB';
            horizonColor = isNight ? '#1a1f38' : '#B0E0E6';
            bottomColor = isNight ? '#0f1a2e' : '#E0F6FF';
        } else if (elevation < -18) {
            // Night - Astronomical twilight
            topColor = '#000814';
            horizonColor = '#0a1628';
            bottomColor = '#0f1a2e';
        } else if (elevation < -12) {
            // Late night - Nautical twilight
            topColor = '#0a1628';
            horizonColor = '#1a2645';
            bottomColor = '#1f2d4a';
        } else if (elevation < -6) {
            // Deep twilight - Civil twilight begins
            topColor = '#1a2645';
            horizonColor = '#2d3e66';
            bottomColor = '#3a4a73';
        } else if (elevation < -4) {
            // Civil twilight - deep blue with purple hints
            topColor = '#1e3a5f';
            horizonColor = '#3d5a80';
            bottomColor = '#4a6380';
        } else if (elevation < -2) {
            // Early dawn/late dusk - blue to purple
            topColor = '#2e4a6b';
            horizonColor = '#5d6d8e';
            bottomColor = '#7689a8';
        } else if (elevation < 0) {
            // Sunrise/sunset approaching - purple and orange begin
            const factor = (elevation + 2) / 2; // 0 to 1
            topColor = this._lerpColor('#3d5a80', '#4a5f8a', factor);
            horizonColor = this._lerpColor('#7689a8', '#cc8866', factor);
            bottomColor = this._lerpColor('#8fa3c0', '#dd9955', factor);
        } else if (elevation < 2) {
            // Sunrise/sunset - golden hour begins
            const factor = elevation / 2; // 0 to 1
            topColor = this._lerpColor('#4a5f8a', '#d47c5a', factor);
            horizonColor = this._lerpColor('#cc8866', '#ee9944', factor);
            bottomColor = this._lerpColor('#dd9955', '#ffaa66', factor);
        } else if (elevation < 4) {
            // Golden hour - intense oranges and pinks
            const factor = (elevation - 2) / 2;
            topColor = this._lerpColor('#d4685a', '#ee8855', factor);
            horizonColor = this._lerpColor('#ee9944', '#ffaa55', factor);
            bottomColor = this._lerpColor('#ffaa66', '#ffcc88', factor);
        } else if (elevation < 8) {
            // Late golden hour - transitioning to day
            const factor = (elevation - 4) / 4;
            topColor = this._lerpColor('#ee8855', '#87CEEB', factor);
            horizonColor = this._lerpColor('#ffaa55', '#B0E0E6', factor);
            bottomColor = this._lerpColor('#ffcc88', '#E0F6FF', factor);
        } else if (elevation < 15) {
            // Early day - light blue
            const factor = (elevation - 8) / 7;
            topColor = this._lerpColor('#87CEEB', '#5BA3D0', factor);
            horizonColor = this._lerpColor('#B0E0E6', '#a8d8ea', factor);
            bottomColor = this._lerpColor('#E0F6FF', '#d4ebf2', factor);
        } else {
            // Full daylight - clear blue sky
            topColor = '#4A90D9';
            horizonColor = '#87CEEB';
            bottomColor = '#C8E6F5';
        }
        
        return { topColor, horizonColor, bottomColor };
    }

    _updateSkyGradient(sunElevation) {
        const skyLayer = this._skyGradientLayer || (this._skyGradientLayer = this.shadowRoot.querySelector('.sky-gradient-layer'));
        if (!skyLayer) return;
        
        // Skip if disabled
        if (this._config.sky_gradient === false) {
            skyLayer.style.background = '';
            this._lastSunElevation = null;
            return;
        }
        
        const elevation = sunElevation !== undefined ? sunElevation : this._getSunElevation();
        
        // Cache gradient if elevation hasn't changed significantly (throttle updates)
        if (this._lastSunElevation !== null && 
            elevation !== null &&
            Math.abs(elevation - this._lastSunElevation) < 0.5 &&
            skyLayer.style.background !== '') {
            return; // Use existing CSS gradient
        }
        
        // Update cache
        this._lastSunElevation = elevation;
        
        const { topColor, horizonColor, bottomColor } = this._getSkyGradient(elevation);
        const intensity = this._config.sky_gradient_intensity ?? 0.8;
        
        // Convert hex to rgba with intensity
        const topRgba = this._hexToRgba(topColor, intensity);
        const bottomRgba = this._hexToRgba(bottomColor, intensity * 0.7);
        
        // Create edge glow effect - top and bottom with transparent center
        // Top glow fades from color to transparent
        // Bottom glow fades from transparent to color
        skyLayer.style.background = `linear-gradient(to bottom, ${topRgba} 0%, transparent 25%, transparent 75%, ${bottomRgba} 100%)`;
    }

    _hexToRgba(hex, alpha) {
        const rgb = this._hexToRgb(hex);
        if (!rgb) return `rgba(0, 0, 0, ${alpha})`;
        return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
    }

    // Legacy method kept for compatibility - now calls _updateSkyGradient
    _drawSkyGradient() {
        this._updateSkyGradient();
    }

    // ───────────────────────────────────────────────────────────────────────────
    // CELESTIAL BODIES (Moon & Sun)
    // ───────────────────────────────────────────────────────────────────────────

    _getMoonPhase() {
        // Always calculate the astronomical phase for accurate illumination
        const calculated = this._calculateMoonPhase();
        
        // Try to get phase name from Home Assistant entity (more reliable for name)
        const moonEnt = this._config.moon_entity || 'sensor.moon_phase';
        if (this._hass.states[moonEnt]) {
            return {
                name: this._hass.states[moonEnt].state,
                illumination: calculated.illumination,
                phaseValue: calculated.phaseValue
            };
        }
        return calculated;
    }

    _calculateMoonPhase() {
        // Astronomical calculation based on synodic month
        // Use a recent known new moon for better accuracy (reduces cumulative drift)
        // Epoch and synodic month are module constants (parsed once, not per frame)
        const knownNewMoon = KNOWN_NEW_MOON_MS;
        const synodicMonth = SYNODIC_MONTH_DAYS;
        const now = Date.now();
        const daysSinceNew = (now - knownNewMoon) / (1000 * 60 * 60 * 24);
        const moonAge = ((daysSinceNew % synodicMonth) + synodicMonth) % synodicMonth; // Handle negative values
        const phaseValue = moonAge / synodicMonth; // 0 to 1
        
        // Calculate illumination: 0 at new moon, 1 at full moon, 0 at next new moon
        // Use cosine function for smooth transition
        const illumination = (1 - Math.cos(phaseValue * 2 * Math.PI)) / 2;
        
        // Map to phase names
        let name;
        if (phaseValue < 0.0625) name = 'new_moon';
        else if (phaseValue < 0.1875) name = 'waxing_crescent';
        else if (phaseValue < 0.3125) name = 'first_quarter';
        else if (phaseValue < 0.4375) name = 'waxing_gibbous';
        else if (phaseValue < 0.5625) name = 'full_moon';
        else if (phaseValue < 0.6875) name = 'waning_gibbous';
        else if (phaseValue < 0.8125) name = 'last_quarter';
        else if (phaseValue < 0.9375) name = 'waning_crescent';
        else name = 'new_moon';
        
        return { name, illumination, phaseValue };
    }

    _drawMoon(cloudCoverage, dt = 1, isNight) {
        if (isNight === undefined) {
            const sunEnt = this._config.sun_entity || 'sun.sun';
            isNight = this._hass.states[sunEnt]?.state === 'below_horizon';
        }
        if (!isNight) return; // Only draw moon at night

        const phaseData = this._getMoonPhase();
        const phaseName = phaseData.name || phaseData;
        const illumination = phaseData.illumination ?? 0.5;

        if (phaseName === 'new_moon') return; // New moon is not visible

        const posX = (this._config.moon_position_x ?? 85) / 100 * this._canvasWidth;
        const posY = (this._config.moon_position_y ?? 15) / 100 * this._canvasHeight;
        const baseSize = 18 * (this._config.moon_size ?? 1.0);

        // Cloud occlusion - reduce visibility when cloudy
        const cloudOcclusion = Math.max(0, 1 - (this._clampCoverage(cloudCoverage) / 100) * 0.8);
        if (cloudOcclusion <= 0.1) return;

        this._ctx.save();
        this._ctx.globalAlpha = cloudOcclusion;

        // Draw glow first (behind the moon)
        if (this._config.moon_glow !== false) {
            this._drawMoonGlow(posX, posY, baseSize, phaseName, illumination, dt);
            this._ctx.globalAlpha = cloudOcclusion;
        }

        // Moon surface
        const surfaceSprite = this._getSprite('moon-surface', 256, (ctx, s) => {
            const center = s / 2;
            const gradient = ctx.createRadialGradient(
                center - center * 0.3, center - center * 0.3, 0,
                center, center, center
            );
            gradient.addColorStop(0, '#FFFEF0');
            gradient.addColorStop(0.5, '#F5F5DC');
            gradient.addColorStop(1, '#E8E4D4');
            ctx.fillStyle = gradient;
            ctx.beginPath();
            ctx.arc(center, center, center, 0, Math.PI * 2);
            ctx.fill();
        });
        this._ctx.drawImage(surfaceSprite, posX - baseSize, posY - baseSize, baseSize * 2, baseSize * 2);

        // Draw subtle crater texture
        this._drawMoonCraters(posX, posY, baseSize);

        // Draw phase shadow using actual illumination
        this._drawPhaseShadow(posX, posY, baseSize, phaseName, illumination);

        this._ctx.restore();
    }

    _drawMoonGlow(x, y, size, phase, illumination = 0.5, dt = 1) {
        // Animate glow intensity
        if (!this._reduceMotion) this._moonGlowPhase += 0.02 * dt;
        const glowPulse = 1 + Math.sin(this._moonGlowPhase) * 0.1;

        // Glow intensity based on actual illumination (0.2 to 0.6 range)
        const glowIntensity = 0.2 + illumination * 0.4;

        const outerGlow = this._getRadialSprite('moon-outer', [
            [0, 'rgba(255, 255, 240, 1)'],
            [0.4, 'rgba(230, 230, 200, 0.4)'],
            [1, 'rgba(200, 200, 180, 0)']
        ], 0.125);
        this._drawSprite(outerGlow, x, y, size * 4 * glowPulse, glowIntensity * 0.5);

        const innerGlow = this._getRadialSprite('moon-inner', [
            [0, 'rgba(255, 255, 245, 1)'],
            [1, 'rgba(255, 255, 240, 0)']
        ], 0.5556);
        this._drawSprite(innerGlow, x, y, size * 1.8, glowIntensity);
    }

    _drawSun(cloudCoverage, dt = 1, isDay) {
        if (isDay === undefined) {
            const sunEnt = this._config.sun_entity || 'sun.sun';
            isDay = this._hass.states[sunEnt]?.state === 'above_horizon';
        }
        if (!isDay) return; // Only draw sun during daytime

        const posX = (this._config.sun_position_x ?? 15) / 100 * this._canvasWidth;
        const posY = (this._config.sun_position_y ?? 20) / 100 * this._canvasHeight;
        const baseSize = 22 * (this._config.sun_size ?? 1.0);

        // Cloud occlusion - reduce visibility when cloudy
        const cloudOcclusion = Math.max(0.15, 1 - (this._clampCoverage(cloudCoverage) / 100) * 0.85);
        if (cloudOcclusion <= 0.1) return;

        this._ctx.save();
        this._ctx.globalAlpha = cloudOcclusion;

        // Draw atmospheric light rays first (behind everything)
        if (this._config.sun_rays !== false) {
            this._drawSunRays(posX, posY, baseSize, dt);
            this._ctx.globalAlpha = cloudOcclusion;
        }

        // Draw glow and atmospheric haze
        if (this._config.sun_glow !== false) {
            this._drawSunGlow(posX, posY, baseSize, dt);
            this._ctx.globalAlpha = cloudOcclusion;
        }

        // Outer corona - subtle atmospheric scattering
        const corona = this._getRadialSprite('sun-corona', [
            [0, 'rgba(255, 242, 230, 0)'],
            [0.5, 'rgba(255, 225, 180, 0.4)'],
            [1, 'rgba(255, 200, 120, 0.2)']
        ], 0.8261);
        this._drawSprite(corona, posX, posY, baseSize * 1.15, 1);
        this._ctx.globalAlpha = cloudOcclusion;

        // Main sun body - realistic solar disk
        const sunBody = this._getSprite('sun-body', 256, (ctx, s) => {
            const center = s / 2;
            const gradient = ctx.createRadialGradient(
                center - center * 0.15, center - center * 0.15, 0,
                center, center, center
            );
            gradient.addColorStop(0, '#FFFEF8');
            gradient.addColorStop(0.4, '#FFFAED');
            gradient.addColorStop(0.7, '#FFEDBB');
            gradient.addColorStop(0.9, '#FFE082');
            gradient.addColorStop(1, 'rgba(255, 210, 100, 0.95)');
            ctx.fillStyle = gradient;
            ctx.beginPath();
            ctx.arc(center, center, center, 0, Math.PI * 2);
            ctx.fill();
        });
        this._ctx.drawImage(sunBody, posX - baseSize, posY - baseSize, baseSize * 2, baseSize * 2);

        // Soft edge blur for atmospheric blending
        const edgeBlur = this._getRadialSprite('sun-edge', [
            [0, 'rgba(255, 250, 235, 0)'],
            [0.6, 'rgba(255, 240, 210, 0.15)'],
            [1, 'rgba(255, 230, 180, 0)']
        ], 0.8627);
        this._drawSprite(edgeBlur, posX, posY, baseSize * 1.02, 1);

        this._ctx.restore();
    }

    _drawSunGlow(x, y, size, dt = 1) {
        // Subtle breathing animation for atmospheric effect
        if (!this._reduceMotion) this._sunGlowPhase += 0.008 * dt;
        const atmospherePulse = 1 + Math.sin(this._sunGlowPhase) * 0.03;

        const farGlow = this._getRadialSprite('sun-far', [
            [0, 'rgba(255, 248, 225, 0.12)'],
            [0.2, 'rgba(255, 242, 200, 0.08)'],
            [0.4, 'rgba(255, 235, 180, 0.05)'],
            [0.7, 'rgba(255, 220, 150, 0.02)'],
            [1, 'rgba(255, 210, 130, 0)']
        ], 0.25);
        this._drawSprite(farGlow, x, y, size * 6 * atmospherePulse, 1);

        const midGlow = this._getRadialSprite('sun-mid', [
            [0, 'rgba(255, 250, 235, 0.18)'],
            [0.3, 'rgba(255, 245, 215, 0.12)'],
            [0.6, 'rgba(255, 238, 190, 0.06)'],
            [1, 'rgba(255, 225, 165, 0)']
        ], 0.3429);
        this._drawSprite(midGlow, x, y, size * 3.5, 1);

        const nearGlow = this._getRadialSprite('sun-near', [
            [0, 'rgba(255, 252, 245, 0.25)'],
            [0.5, 'rgba(255, 248, 225, 0.15)'],
            [1, 'rgba(255, 240, 200, 0)']
        ], 0.55);
        this._drawSprite(nearGlow, x, y, size * 2, 1);
    }

    _getSunRaysSprite() {
        const referenceSize = 40;
        return this._getSprite('sun-rays', 512, (ctx, s) => {
            const center = s / 2;
            ctx.translate(center, center);

            // Outer haze layers - very subtle and diffuse
            for (let layer = 0; layer < 3; layer++) {
                const layerSize = referenceSize * (2 + layer * 1.5);
                const layerOpacity = 0.015 - layer * 0.003;
                const hazeGrad = ctx.createRadialGradient(0, 0, referenceSize * 1.2, 0, 0, layerSize);
                hazeGrad.addColorStop(0, `rgba(255, 250, 235, ${layerOpacity * 1.5})`);
                hazeGrad.addColorStop(0.3, `rgba(255, 245, 220, ${layerOpacity * 1.0})`);
                hazeGrad.addColorStop(0.6, `rgba(255, 240, 205, ${layerOpacity * 0.6})`);
                hazeGrad.addColorStop(1, 'rgba(255, 235, 190, 0)');
                ctx.fillStyle = hazeGrad;
                ctx.beginPath();
                ctx.arc(0, 0, layerSize, 0, Math.PI * 2);
                ctx.fill();
            }

            // Very subtle directional haze (not distinct rays)
            const numDirections = 12;
            for (let i = 0; i < numDirections; i++) {
                const angle = (i / numDirections) * Math.PI * 2;
                const hazeLength = referenceSize * 3.5;
                ctx.save();
                ctx.rotate(angle);
                const dirGrad = ctx.createLinearGradient(referenceSize * 1.1, 0, referenceSize * 1.1 + hazeLength, 0);
                dirGrad.addColorStop(0, 'rgba(255, 248, 230, 0.012)');
                dirGrad.addColorStop(0.5, 'rgba(255, 243, 215, 0.006)');
                dirGrad.addColorStop(1, 'rgba(255, 238, 200, 0)');
                const hazeSpread = referenceSize * 2;
                ctx.beginPath();
                ctx.moveTo(referenceSize * 1.1, -hazeSpread * 0.5);
                ctx.lineTo(referenceSize * 1.1 + hazeLength, -hazeSpread);
                ctx.lineTo(referenceSize * 1.1 + hazeLength, hazeSpread);
                ctx.lineTo(referenceSize * 1.1, hazeSpread * 0.5);
                ctx.closePath();
                ctx.fillStyle = dirGrad;
                ctx.fill();
                ctx.restore();
            }
        });
    }

    _drawSunRays(x, y, size, dt = 1) {
        // Very slow rotation for subtle movement
        if (!this._reduceMotion) this._sunRayRotation += 0.0005 * dt;

        const sprite = this._getSunRaysSprite();
        const scale = size / 40;
        this._ctx.save();
        this._ctx.translate(x, y);
        this._ctx.rotate(this._sunRayRotation);
        this._ctx.drawImage(sprite, -256 * scale, -256 * scale, 512 * scale, 512 * scale);
        this._ctx.restore();
    }

    _drawMoonCraters(x, y, size) {
        // Subtle crater marks
        const craters = [
            { dx: -0.3, dy: -0.2, r: 0.15, a: 0.08 },
            { dx: 0.2, dy: 0.3, r: 0.12, a: 0.06 },
            { dx: -0.1, dy: 0.4, r: 0.1, a: 0.05 },
            { dx: 0.35, dy: -0.1, r: 0.08, a: 0.04 },
            { dx: 0.1, dy: -0.35, r: 0.1, a: 0.05 },
        ];
        
        craters.forEach(c => {
            this._ctx.beginPath();
            this._ctx.arc(x + c.dx * size, y + c.dy * size, c.r * size, 0, Math.PI * 2);
            this._ctx.fillStyle = `rgba(180, 175, 160, ${c.a})`;
            this._ctx.fill();
        });
    }

    _drawPhaseShadow(x, y, size, phase, illumination) {
        // Determine shadow side based on phase name (waxing = shadow on left, waning = shadow on right)
        let shadowSide = 'left';
        
        if (phase === 'new_moon') {
            illumination = 0;
        } else if (phase === 'full_moon' || illumination >= 0.99) {
            return; // No shadow needed for full moon
        } else if (phase.includes('waning') || phase === 'last_quarter') {
            shadowSide = 'right';
        }
        // waxing phases and first_quarter keep shadowSide = 'left'
        
        // Create clipping region for the moon circle
        this._ctx.save();
        this._ctx.beginPath();
        this._ctx.arc(x, y, size, 0, Math.PI * 2);
        this._ctx.clip();
        
        // The terminator (shadow edge) is drawn as an ellipse
        // At 50% illumination, terminator is a vertical line through center (ellipse width = 0)
        // At 0% or 100%, terminator ellipse width = full moon width
        // The key insight: the terminator position stays at center, but its "bulge" changes
        
        // Calculate how much the terminator bulges: 0 at quarter, ±size at new/full
        const terminatorBulge = size * Math.cos(illumination * Math.PI);
        
        this._ctx.beginPath();
        
        if (illumination < 0.5) {
            // Less than half lit - draw dark background, then carve out lit crescent
            this._ctx.fillStyle = 'rgba(15, 20, 30, 0.95)';
            this._ctx.fillRect(x - size - 1, y - size - 1, size * 2 + 2, size * 2 + 2);
            
            // The lit crescent: draw arc on lit side + terminator ellipse
            this._ctx.globalCompositeOperation = 'destination-out';
            this._ctx.beginPath();
            
            // Start from top, draw the lit edge (right side for waxing, left for waning)
            if (shadowSide === 'left') {
                // Waxing: lit part is on the right
                this._ctx.arc(x, y, size, -Math.PI/2, Math.PI/2, false); // right semicircle
                this._ctx.ellipse(x, y, Math.abs(terminatorBulge), size, 0, Math.PI/2, -Math.PI/2, terminatorBulge > 0);
            } else {
                // Waning: lit part is on the left
                this._ctx.arc(x, y, size, Math.PI/2, -Math.PI/2, false); // left semicircle
                this._ctx.ellipse(x, y, Math.abs(terminatorBulge), size, 0, -Math.PI/2, Math.PI/2, terminatorBulge > 0);
            }
            this._ctx.closePath();
            this._ctx.fill();
            this._ctx.globalCompositeOperation = 'source-over';
        } else {
            // More than half lit - just draw the shadow crescent
            this._ctx.beginPath();
            
            if (shadowSide === 'left') {
                // Waxing gibbous: shadow on left
                this._ctx.arc(x, y, size, Math.PI/2, -Math.PI/2, false); // left semicircle  
                this._ctx.ellipse(x, y, Math.abs(terminatorBulge), size, 0, -Math.PI/2, Math.PI/2, terminatorBulge < 0);
            } else {
                // Waning gibbous: shadow on right
                this._ctx.arc(x, y, size, -Math.PI/2, Math.PI/2, false); // right semicircle
                this._ctx.ellipse(x, y, Math.abs(terminatorBulge), size, 0, Math.PI/2, -Math.PI/2, terminatorBulge < 0);
            }
            this._ctx.closePath();
            this._ctx.fillStyle = 'rgba(15, 20, 30, 0.95)';
            this._ctx.fill();
        }
        
        this._ctx.restore();
    }

    // ───────────────────────────────────────────────────────────────────────────
    // RENDER
    // ───────────────────────────────────────────────────────────────────────────

    _render() {
      this.shadowRoot.innerHTML = `
                <style>
                    :host { display: block; position: relative; z-index: 0; --fork-u-bg: #1e2024; --color-cold: #60A5FA; --color-opt: #34D399; --color-warm: #FBBF24; --color-hot: #F87171; }
          .card {
              position: relative; display: flex; flex-direction: column; width: 100%; height: 350px;
              overflow: hidden;
              text-shadow: rgba(0,0,0,0.4) 0 1px 0px;
              box-shadow: 0 4px 2px rgba(0,0,0,0.3);
              background: var(--card-background-color,var(--fork-u-bg));
              border-radius: var(--ha-card-border-radius,var(--ha-border-radius-lg,20px));
          }
          .sky-gradient-layer {
              position: absolute; top: 0; left: 0; width: 100%; height: 100%;
              z-index: 1; pointer-events: none; transition: background 2s ease;
          }
          .gradient-layer {
              background: linear-gradient(to bottom, rgba(0,0,0,0.2) 0%, transparent 40px);
              position: absolute; top: 0; left: 0; width: 100%; height: 100%;
              z-index: 2; transition: all 0.5s ease;
          }
          .bg-image {
              position: absolute; top: 0; left: 0; width: 100%; height: 100%;
              background-size: cover; 
              background-position: calc(50% + var(--image-x-offset, 0px)) calc(50% + var(--image-y-offset, 0px));
              transform: scale(var(--background-zoom, 1));
              z-index: 0; transition: all 0.5s ease;
          }
          .dim-layer {
              position: absolute; top: 0; left: 0; width: 100%; height: 100%;
              background: #000; opacity: 0; z-index: 3; pointer-events: none; transition: opacity 2s ease;
          }
          /* Debug: tiles shown without their device/entity */
          .card [data-preview="true"] {
              outline: 1px dashed rgba(255, 255, 255, 0.6);
              outline-offset: 2px;
          }
          
          /* WINDOW LIGHTS */
          .window-lights-layer {
              position: absolute; top: 0; left: 0; width: 100%; height: 100%;
              z-index: 4; pointer-events: none;
          }
          .window-light {
              position: absolute;
              border-radius: 2px;
              transition: all 0.8s ease;
              pointer-events: auto;
              cursor: pointer;
              padding: 0; border: 0; font: inherit; color: inherit;
              -webkit-appearance: none; appearance: none;
              user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
          }
          .window-light.is-on {
              background: radial-gradient(ellipse at center, 
                  var(--window-color, rgba(255, 220, 150, 1.0)) 0%, 
                  var(--window-color, rgba(255, 200, 120, 0.7)) 30%,
                  var(--window-color-mid, rgba(255, 180, 100, 0.4)) 60%,
                  transparent 100%);
              mix-blend-mode: screen;
              filter: blur(var(--window-blur, 5px));
          }
          .window-light.is-on::after {
              content: '';
              position: absolute;
              top: 50%; left: 50%;
              transform: translate(-50%, -50%) scale(var(--window-glow-scale, 1));
              width: 300%; height: 300%;
              background: radial-gradient(ellipse at center,
                  var(--window-glow-outer, rgba(255, 180, 100, 0.5)) 0%,
                  var(--window-glow-outer, rgba(255, 180, 100, 0.3)) 40%,
                  transparent 80%);
              mix-blend-mode: screen;
              filter: blur(var(--window-glow-blur, 20px));
              pointer-events: none;
          }
          .window-light.is-off {
              background: radial-gradient(ellipse at center,
                  rgba(0, 5, 10, 0.85) 0%,
                  rgba(0, 5, 10, 0.5) 50%,
                  transparent 90%);
              filter: blur(2px);
              mix-blend-mode: multiply;
          }
          
          /* NAV LINKS */
          .nav-links-layer {
              position: absolute; top: 0; left: 0; width: 100%; height: 100%;
              z-index: 5; pointer-events: none;
          }
          .nav-link {
              position: absolute;
              transform: translate(-50%, -50%);
              display: flex;
              flex-direction: column;
              align-items: center;
              justify-content: center;
              gap: 4px;
              pointer-events: auto;
              cursor: pointer;
              padding: 0; border: 0; background: transparent; font: inherit; color: inherit;
              -webkit-appearance: none; appearance: none;
              user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
              border-radius: 8px;
              transition: all 0.2s ease;
          }
          .nav-link:hover {
              background: rgba(255, 255, 255, 0.1);
          }
          .nav-link:active {
              transform: translate(-50%, -50%) scale(0.95);
          }
          .nav-link:focus-visible {
              outline: 2px solid var(--primary-color, #03a9f4);
              outline-offset: 2px;
          }
          .nav-link .nav-label {
              padding: 2px 6px;
              border-radius: 6px;
              background: rgba(0, 0, 0, 0.45);
              font-size: 0.65rem;
              color: white;
              text-shadow: 0 1px 3px rgba(0,0,0,0.8);
              text-transform: uppercase;
              letter-spacing: 0.5px;
          }
          
          /* DECORATIONS */
          .decorations-layer {
              position: absolute; top: 0; left: 0; width: 100%; height: 100%;
              z-index: 2; pointer-events: none;
          }
          .decoration {
              position: absolute;
              transform: translate(-50%, -50%);
              pointer-events: none;
              image-rendering: auto;
          }
          .decoration img {
              width: 100%;
              height: 100%;
              object-fit: contain;
              transition: filter 1s ease;
          }
          .decorations-layer.night-mode .decoration img {
              filter: brightness(0.7) saturate(0.85);
          }
          .decoration.animate-bounce {
              animation: decorationBounce 2s ease-in-out infinite;
          }
          .decoration.animate-sway {
              animation: decorationSway 3s ease-in-out infinite;
          }
          .decoration.animate-wag {
              animation: decorationWag 0.5s ease-in-out infinite;
          }
          @keyframes decorationBounce {
              0%, 100% { transform: translate(-50%, -50%) translateY(0); }
              50% { transform: translate(-50%, -50%) translateY(-3px); }
          }
          @keyframes decorationSway {
              0%, 100% { transform: translate(-50%, -50%) rotate(-2deg); }
              50% { transform: translate(-50%, -50%) rotate(2deg); }
          }
          @keyframes decorationWag {
              0%, 100% { transform: translate(-50%, -50%) rotate(-5deg); }
              50% { transform: translate(-50%, -50%) rotate(5deg); }
          }
          @media (prefers-reduced-motion: reduce) {
              .decoration.animate-bounce,
              .decoration.animate-sway,
              .decoration.animate-wag { animation: none; }
          }
          
          /* GAMING AMBIENT */
          .ambient-layer {
              position: absolute; top: 0; left: 0; width: 100%; height: 100%;
              z-index: 2; pointer-events: none; opacity: 0; transition: opacity 1.5s ease;
          }
          .card.gaming-active .ambient-layer { opacity: 1; }
          .ambient-light {
             position: absolute; border-radius: 50%; filter: blur(70px);
             mix-blend-mode: color-dodge; animation-iteration-count: infinite; animation-timing-function: ease-in-out;
          }
          .blob-1 { top: 20%; left: 10%; width: 300px; height: 300px; background: radial-gradient(circle, rgba(120,50,255,0.8) 0%, rgba(0,0,0,0) 70%); animation: float-1 6s infinite alternate; }
          .blob-2 { bottom: 10%; right: 10%; width: 350px; height: 350px; background: radial-gradient(circle, rgba(255,0,150,0.7) 0%, rgba(0,0,0,0) 70%); animation: float-2 7s infinite alternate; }
          .blob-3 { top: 40%; left: 40%; width: 250px; height: 250px; background: radial-gradient(circle, rgba(0,255,255,0.5) 0%, rgba(0,0,0,0) 70%); animation: pulse-3 5s infinite; mix-blend-mode: overlay; }
          @keyframes float-1 { 0% { transform: translate(0,0) scale(1); opacity: 0.7; } 100% { transform: translate(20px, 30px) scale(1.1); opacity: 0.9; } }
          @keyframes float-2 { 0% { transform: translate(0,0) scale(1); opacity: 0.6; } 100% { transform: translate(-30px, -20px) scale(1.15); opacity: 0.8; } }
          @keyframes pulse-3 { 0% { transform: scale(0.9); opacity: 0.4; } 50% { transform: scale(1.2); opacity: 0.7; } 100% { transform: scale(0.9); opacity: 0.4; } }
          @media (prefers-reduced-motion: reduce) {
              .ambient-light { animation: none; }
              .ambient-layer { transition: none; }
          }

          canvas { position: absolute; top: 0; left: 0; width: 100%; height: 100%; pointer-events: none; z-index: 3; }
          .card.no-backdrop-blur .badge,
          .card.no-backdrop-blur .thermostat-badge,
          .card.no-backdrop-blur .power-station-tile,
          .card.no-backdrop-blur .laundry-appliances-tile,
          .card.no-backdrop-blur .aircraft-dialog {
              backdrop-filter: none;
              -webkit-backdrop-filter: none;
          }

          .seasonal-particles-layer {
              position: absolute;
              inset: 0;
              z-index: 3;
              overflow: hidden;
              pointer-events: none;
              contain: layout style paint;
          }
          .seasonal-particles-layer[hidden] { display: none; }
          .seasonal-particle {
              position: absolute;
              top: -40px;
              display: block;
              width: var(--particle-size, 9px);
              height: var(--particle-size, 9px);
              animation: seasonal-fall var(--fall-duration, 12s) var(--fall-ease, linear) var(--fall-delay, 0s) infinite;
          }
          .seasonal-particle__sway {
              display: block;
              width: 100%;
              height: 100%;
              animation: seasonal-sway var(--sway-duration, 4s) var(--sway-ease, ease-in-out) infinite alternate;
          }
          .seasonal-particle img {
              display: block;
              width: 100%;
              height: 100%;
              animation: seasonal-spin var(--spin-duration, 9s) var(--spin-ease, linear) infinite;
              animation-direction: var(--spin-direction, normal);
          }
          @keyframes seasonal-fall {
              from { transform: translate3d(0, 0, 0); }
              to { transform: translate3d(var(--drift, 0px), var(--fall-distance, 1000px), 0); }
          }
          @keyframes seasonal-sway {
              from { transform: translate3d(calc(var(--sway, 12px) * -1), 0, 0); }
              to { transform: translate3d(var(--sway, 12px), 0, 0); }
          }
          @keyframes seasonal-spin {
              to { transform: rotate(360deg); }
          }

          .aircraft-interaction-layer {
              position: absolute;
              inset: 0;
              z-index: 4;
              pointer-events: none;
          }
          .aircraft-target {
              position: absolute;
              top: 0;
              left: 0;
              width: 44px;
              height: 44px;
              transform: translate(-50%, -50%);
              pointer-events: none;
          }
          .aircraft-target__button {
              position: absolute;
              top: 8px;
              right: 0;
              left: 0;
              display: grid;
              place-items: center;
              width: 44px;
              height: 44px;
              padding: 0;
              border: 0;
              border-radius: 0;
              background: transparent;
              box-shadow: none;
              color: #bac5d2;
              opacity: 0.55;
              cursor: pointer;
              pointer-events: auto;
              transition: color 160ms ease-out, opacity 160ms ease-out, transform 160ms ease-out;
          }
          .aircraft-target__button:hover {
              color: #91a9bf;
              opacity: 0.9;
              transform: scale(1.12);
          }
          .aircraft-target__button:focus-visible {
              color: #fbbf24;
              opacity: 1;
              outline: none;
              transform: scale(1.12);
          }
          .aircraft-target__button svg {
              position: relative;
              top: -8px;
              width: 22px;
              height: 22px;
              fill: currentColor;
              filter: drop-shadow(0 1px 3px rgba(0, 0, 0, 0.3));
              transform: rotate(var(--aircraft-rotation, 90deg));
              transition: transform 180ms ease-out;
          }
          .aircraft-dialog-layer {
              position: absolute;
              inset: 0;
              z-index: 20;
              display: grid;
              place-items: center;
              box-sizing: border-box;
              padding: 12px;
              pointer-events: none;
          }
          .aircraft-dialog-layer[hidden] {
              display: none;
          }
          .aircraft-dialog {
              display: grid;
              gap: 12px;
              box-sizing: border-box;
              width: min(340px, 100%);
              max-height: 100%;
              overflow: auto;
              padding: 14px;
              border: 1px solid var(--divider-color, rgba(255, 255, 255, 0.15));
              border-radius: 8px;
              background: var(--ha-card-background, var(--card-background-color, rgba(30, 30, 30, 0.98)));
              box-shadow: var(--ha-card-box-shadow, 0 4px 12px rgba(0, 0, 0, 0.5));
              backdrop-filter: blur(10px);
              color: var(--primary-text-color, #f0f9ff);
              font: 500 0.78rem/1.4 var(--primary-font-family, sans-serif);
              pointer-events: auto;
          }
          .aircraft-dialog__header {
              display: flex;
              align-items: center;
              justify-content: space-between;
              gap: 12px;
          }
          .aircraft-dialog__callsign {
              min-width: 0;
              overflow-wrap: anywhere;
              color: #bae6fd;
              font-size: 0.95rem;
              font-weight: 700;
          }
          .aircraft-dialog__close {
              display: grid;
              flex: 0 0 36px;
              place-items: center;
              width: 36px;
              height: 36px;
              padding: 0;
              border: 1px solid rgba(224, 242, 254, 0.28);
              border-radius: 8px;
              background: rgba(224, 242, 254, 0.08);
              color: #e0f2fe;
              cursor: pointer;
          }
          .aircraft-dialog__close:hover {
              background: rgba(224, 242, 254, 0.16);
          }
          .aircraft-dialog__close:focus-visible,
          .aircraft-dialog__link:focus-visible {
              outline: 2px solid #7dd3fc;
              outline-offset: 3px;
          }
          .aircraft-dialog__close svg {
              width: 16px;
              height: 16px;
              fill: currentColor;
          }
          .aircraft-dialog__route-line {
              display: grid;
              grid-template-columns: minmax(0, 1fr) 18px minmax(0, 1fr);
              align-items: center;
              gap: 8px;
              min-width: 0;
              color: #ffffff;
          }
          .aircraft-dialog__route-line svg {
              grid-column: 2;
              width: 18px;
              height: 18px;
              fill: #7dd3fc;
          }
          .aircraft-dialog__route-arrow[hidden] {
              display: none;
          }
          .aircraft-dialog__endpoint {
              display: grid;
              gap: 3px;
              min-width: 0;
          }
          .aircraft-dialog__origin,
          .aircraft-dialog__destination {
              font-size: 0.82rem;
              font-weight: 650;
              overflow-wrap: anywhere;
          }
          .aircraft-dialog__airport-code {
              color: rgba(224, 242, 254, 0.72);
              font-size: 0.66rem;
              font-weight: 600;
          }
          .aircraft-dialog__metrics {
              display: grid;
              grid-template-columns: repeat(2, minmax(0, 1fr));
              gap: 12px;
          }
          .aircraft-dialog__row {
              display: grid;
              align-content: start;
              gap: 4px;
              min-width: 0;
          }
          .aircraft-dialog__row span {
              color: rgba(224, 242, 254, 0.78);
          }
          .aircraft-dialog__row b {
              color: #ffffff;
              font-variant-numeric: tabular-nums;
              font-weight: 650;
              overflow-wrap: anywhere;
          }
          .aircraft-dialog__link {
              display: inline-flex;
              align-items: center;
              gap: 6px;
              width: fit-content;
              color: #bae6fd;
              font-weight: 650;
              text-decoration: underline;
              text-underline-offset: 3px;
          }
          .power-dialog {
              gap: 10px;
          }
          .power-dialog__hero {
              display: grid;
              gap: 6px;
          }
          .power-dialog__summary {
              display: flex;
              align-items: baseline;
              justify-content: space-between;
              gap: 12px;
          }
          .power-dialog__battery {
              margin-left: auto;
              color: #ffffff;
              font-size: 1.55rem;
              font-weight: 700;
              font-variant-numeric: tabular-nums;
              line-height: 1.1;
          }
          .power-dialog__battery-meter {
              height: 5px;
              border-radius: 999px;
              background: rgba(255, 255, 255, 0.14);
              overflow: hidden;
          }
          .power-dialog__battery-meter[hidden] {
              display: none;
          }
          .power-dialog__battery-fill {
              display: block;
              width: 0;
              height: 100%;
              border-radius: inherit;
              background: linear-gradient(90deg, #22c55e 0%, #4ade80 100%);
              transition: width 240ms ease-out;
          }
          .power-dialog__caption {
              margin: 0;
              color: rgba(224, 242, 254, 0.78);
              font-size: 0.72rem;
              font-variant-numeric: tabular-nums;
          }
          .power-dialog__flow {
              display: grid;
              grid-template-columns: repeat(2, minmax(0, 1fr));
              gap: 10px;
          }
          .power-dialog__flow-item {
              display: grid;
              gap: 4px;
              min-width: 0;
          }
          .power-dialog__flow-item span {
              color: rgba(224, 242, 254, 0.78);
              font-size: 0.72rem;
          }
          .power-dialog__flow-item strong {
              font-size: 1.05rem;
              font-weight: 700;
              font-variant-numeric: tabular-nums;
              line-height: 1.2;
              overflow-wrap: anywhere;
          }
          .power-dialog__input {
              color: #4ade80;
          }
          .power-dialog__output {
              color: #f87171;
          }
          .power-dialog__outputs {
              display: grid;
              grid-template-columns: repeat(3, minmax(0, 1fr));
              gap: 10px;
          }
          .power-dialog__outputs[hidden] {
              display: none;
          }
          .power-dialog__output-item {
              display: grid;
              gap: 4px;
              min-width: 0;
          }
          .power-dialog__output-item[hidden] {
              display: none;
          }
          .power-dialog__output-item > span {
              color: rgba(224, 242, 254, 0.78);
              font-size: 0.72rem;
              overflow-wrap: anywhere;
          }
          .power-dialog__switch {
              position: relative;
              width: 38px;
              height: 24px;
              padding: 0;
              border: 1px solid rgba(224, 242, 254, 0.24);
              border-radius: 999px;
              background: rgba(224, 242, 254, 0.12);
              cursor: pointer;
              transition: background 160ms ease, border-color 160ms ease;
          }
          .power-dialog__switch::after {
              content: "";
              position: absolute;
              top: 3px;
              left: 3px;
              width: 16px;
              height: 16px;
              border-radius: 50%;
              background: rgba(224, 242, 254, 0.85);
              transition: transform 160ms ease, background 160ms ease;
          }
          .power-dialog__switch[aria-checked="true"] {
              border-color: rgba(74, 222, 128, 0.5);
              background: rgba(74, 222, 128, 0.25);
          }
          .power-dialog__switch[aria-checked="true"]::after {
              transform: translateX(14px);
              background: #4ade80;
          }
          .power-dialog__switch:disabled {
              opacity: 0.45;
              cursor: default;
          }
          .power-dialog__switch:focus-visible {
              outline: 2px solid #7dd3fc;
              outline-offset: 2px;
          }
          .power-dialog__open {
              box-sizing: border-box;
              min-height: 36px;
              padding: 6px 0;
          }
          .laundry-dialog__hero {
              display: grid;
              gap: 6px;
          }
          .laundry-dialog__summary {
              display: flex;
              align-items: baseline;
              justify-content: space-between;
              gap: 12px;
          }
          .dialog-status {
              display: inline-flex;
              align-items: center;
              gap: 6px;
              flex: 0 0 auto;
              padding: 3px 9px;
              border-radius: 999px;
              background: rgba(224, 242, 254, 0.1);
              color: rgba(224, 242, 254, 0.85);
              font-size: 0.7rem;
              font-weight: 650;
          }
          .dialog-status[hidden] {
              display: none;
          }
          .dialog-status::before {
              content: "";
              width: 6px;
              height: 6px;
              border-radius: 50%;
              background: currentColor;
          }
          .dialog-status[data-state="running"] {
              background: rgba(125, 211, 252, 0.14);
              color: #7dd3fc;
          }
          .dialog-status[data-state="charging"] {
              background: rgba(74, 222, 128, 0.14);
              color: #4ade80;
          }
          .dialog-status[data-state="discharging"] {
              background: rgba(251, 191, 36, 0.14);
              color: #fbbf24;
          }
          .dialog-status[data-state="paused"] {
              background: rgba(251, 191, 36, 0.14);
              color: #fbbf24;
          }
          .dialog-status[data-state="complete"] {
              background: rgba(74, 222, 128, 0.14);
              color: #4ade80;
          }
          .dialog-status[data-state="error"] {
              background: rgba(248, 113, 113, 0.14);
              color: #f87171;
          }
          .laundry-dialog__remaining {
              color: #ffffff;
              font-size: 1.55rem;
              font-weight: 700;
              font-variant-numeric: tabular-nums;
              line-height: 1.1;
          }
          .laundry-dialog__remaining-group {
              display: inline-flex;
              align-items: baseline;
              gap: 4px;
          }
          .laundry-dialog__remaining-group[hidden],
          .laundry-dialog__progress-block[hidden] {
              display: none;
          }
          .laundry-dialog__remaining-left {
              color: rgba(224, 242, 254, 0.78);
              font-size: 0.72rem;
              font-weight: 600;
          }
          .laundry-dialog__progress-block {
              display: grid;
              gap: 4px;
          }
          .laundry-dialog__progress {
              height: 4px;
              border-radius: 999px;
              background: rgba(224, 242, 254, 0.14);
              overflow: hidden;
          }
          .laundry-dialog__progress-fill {
              display: block;
              width: 0;
              height: 100%;
              border-radius: inherit;
              background: #7dd3fc;
              transition: width 240ms ease-out;
          }
          .laundry-dialog__progress-block[data-state="paused"] .laundry-dialog__progress-fill {
              background: #fbbf24;
          }
          .laundry-dialog__progress-block[data-state="complete"] .laundry-dialog__progress-fill {
              background: #4ade80;
          }
          .laundry-dialog__progress-caption {
              margin: 0;
              color: rgba(224, 242, 254, 0.78);
              font-size: 0.72rem;
              font-variant-numeric: tabular-nums;
          }
          .laundry-dialog {
              gap: 10px;
          }
          .laundry-dialog__metrics {
              grid-template-columns: repeat(auto-fit, minmax(90px, 1fr));
              gap: 10px;
              margin-top: 0;
          }
          .laundry-dialog__metrics .aircraft-dialog__row span {
              font-size: 0.72rem;
              overflow-wrap: anywhere;
          }
          .laundry-dialog__metrics .aircraft-dialog__row b {
              font-size: 0.82rem;
          }
          .laundry-dialog__open {
              box-sizing: border-box;
              min-height: 36px;
              padding: 6px 0;
              margin-top: 0;
          }
          .aircraft-dialog__link[hidden] {
              display: none;
          }
          .aircraft-dialog__link svg {
              width: 14px;
              height: 14px;
              fill: currentColor;
          }
          @media (prefers-reduced-motion: reduce) {
              .aircraft-target__button,
              .aircraft-target__button svg,
              .laundry-dialog__progress-fill,
              .power-dialog__battery-fill,
              .power-dialog__switch,
              .power-dialog__switch::after {
                  transition: none;
              }
          }
          
          .badges-layer { position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: 5; pointer-events: none; }
          .power-stations-layer { position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: 6; pointer-events: none; }
          .thermostat-badges-layer { position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: 7; pointer-events: none; }

          .thermostat-badge {
              --thermostat-mode-color: #bae6fd;
              --thermostat-mode-background: rgba(125, 211, 252, 0.12);
              position: absolute;
              transform: translate(-50%, -50%);
              display: flex;
              align-items: center;
              gap: 6px;
              box-sizing: border-box;
              max-width: min(200px, calc(100% - 12px));
              padding: 6px 8px;
              border: 1px solid rgba(255,255,255, calc(var(--badge-opacity, 0.75) * 0.2));
              border-radius: 12px;
              background: rgba(20, 20, 25, var(--badge-opacity, 0.75));
              box-shadow: 0 4px 8px rgba(0,0,0, calc(var(--badge-opacity, 0.75) * 0.53));
              backdrop-filter: blur(8px);
              color: #fff;
              font: inherit;
              text-align: left;
              cursor: pointer;
              pointer-events: auto;
              transition: transform 0.2s ease, box-shadow 0.2s ease;
          }
          .thermostat-badge:hover {
              transform: translate(-50%, -50%) scale(1.03);
              box-shadow: 0 6px 12px rgba(0,0,0, calc(var(--badge-opacity, 0.75) * 0.6));
          }
          .thermostat-badge:focus-visible {
              outline: 2px solid var(--primary-color, #03a9f4);
              outline-offset: 3px;
          }
          .thermostat-badge ha-icon {
              --mdc-icon-size: 18px;
              flex: 0 0 auto;
              color: var(--thermostat-mode-color);
          }
          .thermostat-badge[data-hvac-mode="heat"] {
              --thermostat-mode-color: #fdba74;
              --thermostat-mode-background: rgba(249, 115, 22, 0.18);
          }
          .thermostat-badge[data-hvac-mode="cool"] {
              --thermostat-mode-color: #93c5fd;
              --thermostat-mode-background: rgba(59, 130, 246, 0.18);
          }
          .thermostat-badge[data-hvac-mode="heat_cool"] {
              --thermostat-mode-color: #d8b4fe;
              --thermostat-mode-background: rgba(168, 85, 247, 0.18);
          }
          .thermostat-badge[data-hvac-mode="auto"] {
              --thermostat-mode-color: #5eead4;
              --thermostat-mode-background: rgba(20, 184, 166, 0.16);
          }
          .thermostat-badge[data-hvac-mode="off"] {
              --thermostat-mode-color: #cbd5e1;
              --thermostat-mode-background: rgba(148, 163, 184, 0.14);
          }
          .thermostat-badge[data-hvac-mode="dry"] {
              --thermostat-mode-color: #fde047;
              --thermostat-mode-background: rgba(234, 179, 8, 0.16);
          }
          .thermostat-badge[data-hvac-mode="fan_only"] {
              --thermostat-mode-color: #86efac;
              --thermostat-mode-background: rgba(34, 197, 94, 0.15);
          }
          .thermostat-badge[data-hvac-mode="emergency_heat"] {
              --thermostat-mode-color: #fca5a5;
              --thermostat-mode-background: rgba(239, 68, 68, 0.17);
          }
          .thermostat-badge[data-hvac-mode="unavailable"] {
              --thermostat-mode-color: #fcd34d;
              --thermostat-mode-background: rgba(245, 158, 11, 0.15);
          }
          .thermostat-badge__content {
              display: flex;
              flex-direction: column;
              gap: 3px;
              min-width: 0;
          }
          .thermostat-badge__name {
              overflow: hidden;
              color: rgba(255, 255, 255, 0.72);
              font-size: 0.55rem;
              font-weight: 600;
              line-height: 1.1;
              text-overflow: ellipsis;
              text-transform: uppercase;
              white-space: nowrap;
          }
          .thermostat-badge__details {
              display: flex;
              align-items: baseline;
              flex-wrap: wrap;
              gap: 2px 5px;
              font-size: 0.64rem;
              line-height: 1.1;
          }
          .thermostat-badge__current {
              font-weight: 700;
              font-variant-numeric: tabular-nums;
          }
          .thermostat-badge__target {
              color: rgba(255, 255, 255, 0.78);
              font-variant-numeric: tabular-nums;
          }
          .thermostat-badge__mode {
              padding: 2px 5px;
              border-radius: 999px;
              background: var(--thermostat-mode-background);
              color: var(--thermostat-mode-color);
              font-size: 0.52rem;
              font-weight: 700;
              text-transform: uppercase;
          }
          .thermostat-badge__mode ha-icon {
              --mdc-icon-size: 13px;
              display: block;
          }
          @media (prefers-reduced-motion: reduce) {
              .thermostat-badge { transition: none; }
          }
          
          /* BADGE STYLES */
          .badge {
              position: absolute; 
              transform: translate(-50%, -50%) scale(var(--badge-scale, 1));
              padding: 6px 12px;
              border-radius: 16px;
              background: rgba(20, 20, 25, var(--badge-opacity, 0.75)); 
              backdrop-filter: blur(8px);
              border: 1px solid rgba(255,255,255, calc(var(--badge-opacity, 0.75) * 0.2));
              box-shadow: 0 4px 8px rgba(0,0,0, calc(var(--badge-opacity, 0.75) * 0.53));
              display: flex; align-items: center; gap: 8px; pointer-events: auto;
              transition: transform 0.3s ease; 
              cursor: pointer;
              font: inherit; color: inherit; text-align: left;
              -webkit-appearance: none; appearance: none;
              user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
          }
          .badge:focus-visible {
              outline: 2px solid var(--primary-color, #03a9f4);
              outline-offset: 3px;
          }
          .badge.flip-icon { flex-direction: row-reverse; } /* Flip icon to right side */
          .badge:active { transform: translate(-50%, -50%) scale(var(--badge-scale, 1)) scale(0.95); } /* Press effect */
          
          .badge-dot { width: 8px; height: 8px; border-radius: 50%; }
          .is-cold .badge-dot { background: var(--color-cold); box-shadow: 0 0 5px var(--color-cold); }
          .is-optimal .badge-dot { background: var(--color-opt); box-shadow: 0 0 5px var(--color-opt); }
          .is-warm .badge-dot { background: var(--color-warm); box-shadow: 0 0 5px var(--color-warm); }
          .is-hot .badge-dot { background: var(--color-hot); box-shadow: 0 0 5px var(--color-hot); }
          .dehumidifier-indicator {
              position: absolute; top: 50%; left: 10px; z-index: 1;
              display: grid; width: 12px; height: 12px; place-items: center;
              transform: translateY(-50%); pointer-events: none;
          }
          .flip-icon .dehumidifier-indicator { left: auto; right: 10px; }
          .dehumidifier-fan { display: block; width: 11px; height: 11px; overflow: visible; }
          .dehumidifier-indicator--on { color: #81C784; }
          .dehumidifier-indicator--off { color: #9E9E9E; }
          .dehumidifier-indicator--unavailable { color: #FFB74D; }
          .dehumidifier-indicator--on .dehumidifier-fan__rotor {
              transform-box: view-box; transform-origin: 50% 50%;
              animation: hcDehumidifierFanSpin 1s linear infinite paused;
          }
          .badges-layer.dehumidifier-fan-visible .dehumidifier-indicator--on .dehumidifier-fan__rotor { animation-play-state: running; }
          @keyframes hcDehumidifierFanSpin { to { transform: rotate(360deg); } }
          @media (prefers-reduced-motion: reduce) {
              .dehumidifier-indicator--on .dehumidifier-fan__rotor { animation: none; }
          }
          
          /* SPARK ICON STYLE */
          .spark-icon {
            width: 12px; height: 12px; margin-right: 4px; 
            filter: drop-shadow(0 0 3px rgba(255, 215, 0, 0.6));
            animation: pulse-spark 2s infinite ease-in-out;
          }
          .flip-icon .spark-icon { margin-right: 0; margin-left: 4px; } /* Flip margin when badge is flipped */
          @keyframes pulse-spark {
            0% { opacity: 0.8; transform: scale(1); }
            50% { opacity: 1; transform: scale(1.1); }
            100% { opacity: 0.8; transform: scale(1); }
          }
          @media (prefers-reduced-motion: reduce) {
              .spark-icon { animation: none; }
          }
          
          .badge-content { display: flex; flex-direction: column; line-height: 1; }
          .flip-icon .badge-content { align-items: flex-end; } /* Align text to right when flipped */
          .badge-name { font-size: 0.55rem; color: #d6d6d6; text-transform: uppercase; margin-bottom: 2px; }
          .badge-val { font-size: 0.80rem; font-weight: 700; color: #fff; white-space: nowrap; }

          /* POWER STATION TILE */
          .power-station-tile {
              position: absolute;
              transform: translate(-50%, -50%);
              pointer-events: auto;
              cursor: pointer;
              padding: 5px 8px;
              border-radius: 12px;
              background: rgba(20, 20, 25, var(--badge-opacity, 0.82));
              border: 1px solid rgba(255,255,255, calc(var(--badge-opacity, 0.82) * 0.2));
              box-shadow: 0 4px 8px rgba(0,0,0, calc(var(--badge-opacity, 0.82) * 0.53));
              backdrop-filter: blur(8px);
              color: #fff;
              display: flex;
              flex-direction: column;
              gap: 2px;
              overflow: hidden;
              container-type: size;
              transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;
          }
          .power-station-tile:hover {
              transform: translate(-50%, -50%) scale(1.02);
              border-color: rgba(255,255,255, calc(var(--badge-opacity, 0.82) * 0.35));
              box-shadow: 0 6px 12px rgba(0,0,0, calc(var(--badge-opacity, 0.82) * 0.6));
          }
          .power-station-tile:focus-visible {
              outline: 2px solid #ffffff;
              outline-offset: 2px;
          }
          .power-station-tile__body {
              display: flex;
              flex: 1 1 auto;
              align-items: center;
              gap: 4px;
              min-width: 0;
          }
          .power-station-tile__icon {
              --mdc-icon-size: 18px;
              flex: 0 0 auto;
              color: #4ade80;
              filter: drop-shadow(0 0 3px rgba(74, 222, 128, 0.45));
          }
          .power-station-tile__content {
              display: flex;
              flex: 1 1 auto;
              min-width: 0;
              flex-direction: column;
              gap: 1px;
          }
          .power-station-tile__title {
              overflow: hidden;
              font-size: 0.64rem;
              font-weight: 800;
              letter-spacing: 0;
              line-height: 1.1;
              text-overflow: ellipsis;
              text-transform: uppercase;
              white-space: nowrap;
          }
          .power-station-tile__battery {
              display: flex;
              align-items: center;
              gap: 6px;
              width: 100%;
          }
          .power-station-tile__battery-bar {
              position: relative;
              flex: 1 1 auto;
              min-width: 0;
              height: 5px;
              border-radius: 999px;
              background: rgba(255, 255, 255, 0.14);
              overflow: hidden;
          }
          .power-station-tile__battery-fill {
              position: absolute;
              inset: 0 auto 0 0;
              border-radius: inherit;
              background: linear-gradient(90deg, #22c55e 0%, #4ade80 100%);
              box-shadow: 0 0 6px rgba(74, 222, 128, 0.6);
          }
          .power-station-tile__battery-value {
              flex: 0 0 auto;
              font-size: 10px;
              font-weight: 800;
              font-variant-numeric: tabular-nums;
              line-height: 1;
              color: rgba(255, 255, 255, 0.92);
              white-space: nowrap;
          }
          .power-station-tile__summary {
              display: flex;
              align-items: baseline;
              gap: 5px;
              min-width: 0;
              font-size: 0.64rem;
              font-weight: 700;
              line-height: 1.15;
              white-space: nowrap;
              color: #ffffff;
          }
          .power-station-tile__io {
              display: inline-flex;
              align-items: baseline;
              gap: 1px;
              min-width: 0;
          }
          .power-station-tile__io-label {
              font-size: 9px;
              font-weight: 700;
              letter-spacing: 0.04em;
              color: rgba(255, 255, 255, 0.52);
          }
          .power-station-tile__value {
              min-width: 0;
              font-variant-numeric: tabular-nums;
              font-weight: 700;
          }
          .power-station-tile__value--input {
              color: #4ade80;
          }
          .power-station-tile__value--output {
              color: #f87171;
          }
          .power-station-tile__unit {
              margin-left: -1px;
              color: rgba(255, 255, 255, 0.82);
              font-size: 9px;
              font-weight: 600;
          }
          .power-station-tile__meta {
              display: flex;
              align-items: baseline;
              gap: 5px;
              min-width: 0;
              overflow: hidden;
              font-size: 9.5px;
              line-height: 1.15;
              white-space: nowrap;
              color: rgba(255, 255, 255, 0.78);
          }
          .power-station-tile__meta-item {
              display: inline-flex;
              align-items: baseline;
              gap: 3px;
              min-width: 0;
          }
          .power-station-tile__meta-label {
              color: rgba(255, 255, 255, 0.58);
          }
          .power-station-tile__meta-value {
              overflow: hidden;
              font-weight: 800;
              color: #ffffff;
              text-overflow: ellipsis;
          }
          .power-station-tile__meta-divider {
              color: rgba(255, 255, 255, 0.4);
          }
          @container (max-width: 120px) {
              .power-station-tile__icon {
                  --mdc-icon-size: 15px;
              }
              .power-station-tile__meta-temp,
              .power-station-tile__meta-divider {
                  display: none;
              }
          }

          .laundry-layer {
              position: absolute;
              inset: 0;
              z-index: 8;
              pointer-events: none;
          }
          .laundry-appliances-tile {
              position: absolute;
              transform: translate(-50%, -50%);
              display: block;
              min-width: 0;
              padding: 4px;
              overflow: hidden;
              container-type: size;
              border: 1px solid rgba(255, 255, 255, 0.22);
              border-radius: 12px;
              background: rgba(16, 22, 28, var(--badge-opacity, 0.82));
              box-shadow: 0 4px 10px rgba(0, 0, 0, 0.42);
              backdrop-filter: blur(8px);
              color: #fff;
              pointer-events: auto;
          }
          .laundry-appliances-grid {
              display: grid;
              width: 100%;
              height: 100%;
              grid-auto-flow: column;
              grid-auto-columns: minmax(0, 1fr);
              align-items: stretch;
              gap: 0;
          }
          .laundry-appliance {
              position: relative;
              display: flex;
              min-width: 0;
              min-height: 0;
              flex-direction: column;
              align-items: center;
              justify-content: center;
              gap: 1px;
              padding: 0 2px;
              border: 0;
              border-radius: 8px;
              background: transparent;
              color: inherit;
              font: inherit;
              text-align: center;
              cursor: pointer;
              touch-action: manipulation;
              transition: background-color 160ms ease;
          }
          .laundry-appliance + .laundry-appliance {
              border-left: 1px solid rgba(255, 255, 255, 0.18);
              border-radius: 0;
          }
          .laundry-appliance:hover {
              background: rgba(255, 255, 255, 0.08);
          }
          .laundry-appliance:focus-visible {
              z-index: 1;
              outline: 2px solid #fff;
              outline-offset: -2px;
              background: rgba(255, 255, 255, 0.1);
          }
          .laundry-appliance__machine {
              display: block;
              flex: 0 1 auto;
              width: auto;
              height: 44cqh;
              max-width: 74%;
              aspect-ratio: 68 / 72;
          }
          .laundry-appliance__icon {
              display: block;
              width: 100%;
              height: 100%;
              filter: drop-shadow(0 1.5px 2.5px rgba(0, 0, 0, 0.4));
          }
          .laundry-appliance__drum {
              transform-box: view-box;
              transform-origin: 34px 41.5px;
          }
          .laundry-appliance__text {
              display: flex;
              flex-direction: column;
              align-items: center;
              width: 100%;
              min-width: 0;
              gap: 1px;
          }
          .laundry-appliance__name,
          .laundry-appliance__state {
              display: block;
              max-width: 100%;
              overflow: hidden;
              text-overflow: ellipsis;
              white-space: nowrap;
          }
          .laundry-appliance__name {
              font-size: clamp(9px, 13cqh, 11px);
              font-weight: 700;
              letter-spacing: -0.015em;
              line-height: 1.1;
          }
          .laundry-appliance__state {
              color: rgba(255, 255, 255, 0.86);
              font-size: clamp(9px, 11cqh, 10px);
              font-variant-numeric: tabular-nums;
              font-weight: 600;
              line-height: 1.1;
          }
          .laundry-appliance__bar {
              position: relative;
              display: block;
              width: 86%;
              max-width: 120px;
              height: 4px;
              margin-top: 1px;
              overflow: hidden;
              border-radius: 999px;
              background: rgba(255, 255, 255, 0.2);
          }
          .laundry-appliance__bar-fill {
              display: block;
              width: 0;
              height: 100%;
              border-radius: inherit;
              background: #8edbe0;
              transition: width 400ms ease, background-color 180ms ease;
          }
          .laundry-appliance.is-indeterminate .laundry-appliance__bar-fill {
              width: 36%;
              animation: hcLaundryBarSweep 1.6s ease-in-out infinite;
          }
          .laundry-appliance.is-running .laundry-appliance__drum {
              animation: hcLaundryWashSpin 4.8s linear infinite;
          }
          .laundry-appliance--dryer.is-running .laundry-appliance__drum {
              animation-duration: 2.8s;
          }
          .laundry-appliance.is-paused .laundry-appliance__bar-fill {
              background: #f3c96b;
          }
          .laundry-appliance.is-complete .laundry-appliance__bar-fill {
              background: #8bd6a2;
          }
          .laundry-appliance.is-error .laundry-appliance__bar-fill {
              background: #f28a82;
          }
          .laundry-appliance.is-unavailable .laundry-appliance__bar,
          .laundry-appliance.is-unknown .laundry-appliance__bar {
              background: rgba(255, 255, 255, 0.12);
          }
          .laundry-appliance.is-completing .laundry-appliance__machine {
              animation: hcLaundryComplete 1.25s ease-out both;
          }
          @keyframes hcLaundryWashSpin {
              to { transform: rotate(360deg); }
          }
          @keyframes hcLaundryBarSweep {
              from { transform: translateX(-110%); }
              to { transform: translateX(310%); }
          }
          @keyframes hcLaundryComplete {
              35% { transform: translateY(-3px) scale(1.05); filter: brightness(1.22); }
              100% { transform: translateY(0) scale(1); filter: brightness(1); }
          }
          @media (max-width: 420px) {
              .laundry-appliances-tile { padding: 3px; }
              .laundry-appliance { padding-right: 1px; padding-left: 1px; }
          }
          @container (max-width: 120px) {
              .laundry-appliances-grid {
                  grid-auto-flow: row;
                  grid-auto-rows: minmax(0, 1fr);
                  grid-auto-columns: auto;
              }
              .laundry-appliance {
                  flex-direction: row;
                  justify-content: flex-start;
                  gap: 4px;
                  padding: 0 3px;
                  text-align: left;
              }
              .laundry-appliance + .laundry-appliance {
                  border-left: 0;
                  border-top: 1px solid rgba(255, 255, 255, 0.18);
              }
              .laundry-appliance__machine {
                  flex: 0 0 auto;
                  height: 76%;
                  max-width: 34%;
              }
              .laundry-appliance__text {
                  align-items: flex-start;
                  gap: 0;
              }
              .laundry-appliance__name,
              .laundry-appliance__state {
                  line-height: 1;
              }
              .laundry-appliance__bar {
                  width: 100%;
                  max-width: none;
                  height: 2px;
                  margin-top: 0;
              }
              .laundry-appliances-grid[data-count="1"] .laundry-appliance__machine {
                  height: min(76%, 34px);
              }
              .laundry-appliance.is-unavailable .laundry-appliance__bar,
              .laundry-appliance.is-unknown .laundry-appliance__bar {
                  display: none;
              }
          }
          @container (max-width: 78px) {
              .laundry-appliance {
                  justify-content: center;
              }
              .laundry-appliance__machine {
                  display: none;
              }
          }
          @media (prefers-reduced-motion: reduce) {
              .laundry-appliance,
              .laundry-appliance__bar-fill,
              .laundry-appliance.is-running .laundry-appliance__drum,
              .laundry-appliance.is-completing .laundry-appliance__machine {
                  animation: none !important;
                  transition: none;
              }
              .laundry-appliance.is-indeterminate .laundry-appliance__bar-fill {
                  transform: none;
                  opacity: 0;
              }
          }
        </style>
        
        <div class="card">
          <div class="sky-gradient-layer"></div>
          <div class="bg-image"></div>
          <div class="gradient-layer"></div>
          <div class="dim-layer"></div>
          <div class="window-lights-layer"></div>
          <div id="aircraftInteractionLayer" class="aircraft-interaction-layer"></div>
          <div id="aircraftDialogLayer" class="aircraft-dialog-layer" hidden>
            <section class="aircraft-dialog" role="dialog" aria-modal="false" aria-label="Flight details" tabindex="-1">
              <div class="aircraft-dialog__header">
                <strong class="aircraft-dialog__callsign"></strong>
                <button type="button" class="aircraft-dialog__close" aria-label="Close flight details">
                  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    <path d="M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4l5.6 5.6L5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6z"></path>
                  </svg>
                </button>
              </div>
              <div class="aircraft-dialog__route-line" role="group" aria-label="Flight route">
                <div class="aircraft-dialog__endpoint">
                  <span class="aircraft-dialog__origin"></span>
                  <small class="aircraft-dialog__airport-code aircraft-dialog__origin-code"></small>
                </div>
                <svg class="aircraft-dialog__route-arrow" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <path d="M4 11h12.17l-5.59-5.59L12 4l8 8-8 8-1.41-1.41L16.17 13H4z"></path>
                </svg>
                <div class="aircraft-dialog__endpoint">
                  <span class="aircraft-dialog__destination"></span>
                  <small class="aircraft-dialog__airport-code aircraft-dialog__destination-code"></small>
                </div>
              </div>
              <div class="aircraft-dialog__metrics">
                <div class="aircraft-dialog__row">
                  <span>Altitude</span>
                  <b class="aircraft-dialog__altitude"></b>
                </div>
                <div class="aircraft-dialog__row">
                  <span>Direction</span>
                  <b class="aircraft-dialog__direction"></b>
                </div>
                <div class="aircraft-dialog__row">
                  <span>Airline</span>
                  <b class="aircraft-dialog__airline"></b>
                </div>
                <div class="aircraft-dialog__row">
                  <span>Aircraft model</span>
                  <b class="aircraft-dialog__model"></b>
                </div>
              </div>
              <a class="aircraft-dialog__link" target="_blank" rel="noopener noreferrer" hidden>
                Check flight on Flightradar24
                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <path d="M14 3h7v7h-2V6.41l-9.29 9.3-1.42-1.42 9.3-9.29H14zm5 16V12h2v9H3V3h9v2H5v14z"></path>
                </svg>
              </a>
            </section>
          </div>
          <div id="laundryDialogLayer" class="aircraft-dialog-layer" hidden>
            <section class="aircraft-dialog laundry-dialog" role="dialog" aria-modal="false" aria-label="Appliance details" tabindex="-1">
              <div class="aircraft-dialog__header">
                <strong class="aircraft-dialog__callsign laundry-dialog__title"></strong>
                <button type="button" class="aircraft-dialog__close" aria-label="Close appliance details">
                  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    <path d="M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4l5.6 5.6L5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6z"></path>
                  </svg>
                </button>
              </div>
              <div class="laundry-dialog__hero" aria-live="polite">
                <div class="laundry-dialog__summary">
                  <span class="dialog-status"></span>
                  <span class="laundry-dialog__remaining-group" hidden>
                    <strong class="laundry-dialog__remaining"></strong>
                    <small class="laundry-dialog__remaining-left">left</small>
                  </span>
                </div>
                <div class="laundry-dialog__progress-block" hidden>
                  <div class="laundry-dialog__progress" role="progressbar" aria-label="Cycle progress" aria-valuemin="0" aria-valuemax="100">
                    <span class="laundry-dialog__progress-fill"></span>
                  </div>
                  <p class="laundry-dialog__progress-caption"></p>
                </div>
              </div>
              <div class="aircraft-dialog__metrics laundry-dialog__metrics"></div>
              <a class="aircraft-dialog__link laundry-dialog__open" hidden>Open device page</a>
            </section>
          </div>
          <div id="powerDialogLayer" class="aircraft-dialog-layer" hidden>
            <section class="aircraft-dialog power-dialog" role="dialog" aria-modal="false" aria-label="Power station details" tabindex="-1">
              <div class="aircraft-dialog__header">
                <strong class="aircraft-dialog__callsign power-dialog__title"></strong>
                <button type="button" class="aircraft-dialog__close" aria-label="Close power station details">
                  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    <path d="M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4l5.6 5.6L5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6z"></path>
                  </svg>
                </button>
              </div>
              <div class="power-dialog__hero" aria-live="polite">
                <div class="power-dialog__summary">
                  <span class="dialog-status power-dialog__status" hidden></span>
                  <strong class="power-dialog__battery"></strong>
                </div>
                <div class="power-dialog__battery-meter" role="progressbar" aria-label="Battery level" aria-valuemin="0" aria-valuemax="100">
                  <span class="power-dialog__battery-fill"></span>
                </div>
                <p class="power-dialog__caption"></p>
              </div>
              <div class="power-dialog__flow">
                <div class="power-dialog__flow-item">
                  <span>Input</span>
                  <strong class="power-dialog__input"></strong>
                </div>
                <div class="power-dialog__flow-item">
                  <span>Output</span>
                  <strong class="power-dialog__output"></strong>
                </div>
              </div>
              <div class="power-dialog__outputs">
                <div class="power-dialog__output-item" data-key="ac_output">
                  <span>AC output</span>
                  <button type="button" class="power-dialog__switch" role="switch" aria-checked="false" aria-label="AC output"></button>
                </div>
                <div class="power-dialog__output-item" data-key="usb_output">
                  <span>USB output</span>
                  <button type="button" class="power-dialog__switch" role="switch" aria-checked="false" aria-label="USB output"></button>
                </div>
                <div class="power-dialog__output-item" data-key="dc_output">
                  <span>DC output</span>
                  <button type="button" class="power-dialog__switch" role="switch" aria-checked="false" aria-label="DC output"></button>
                </div>
              </div>
              <a class="aircraft-dialog__link power-dialog__open" hidden>Open device page</a>
            </section>
          </div>
          <div class="power-stations-layer"></div>
          <div class="laundry-layer"></div>
          <div class="thermostat-badges-layer"></div>
          <div class="ambient-layer">
              <div class="ambient-light blob-1"></div>
              <div class="ambient-light blob-2"></div>
              <div class="ambient-light blob-3"></div>
          </div>
          <canvas id="weatherCanvas"></canvas>
          <div id="seasonalParticlesLayer" class="seasonal-particles-layer" hidden></div>
          <div class="decorations-layer"></div>
          <div class="nav-links-layer"></div>
          <div class="badges-layer"></div>
        </div>
      `;
      this._aircraftLayer = this.shadowRoot.getElementById('aircraftInteractionLayer');
      this._aircraftDialogLayer = this.shadowRoot.getElementById('aircraftDialogLayer');
      this._laundryDialogLayer = this.shadowRoot.getElementById('laundryDialogLayer');
      this._powerDialogLayer = this.shadowRoot.getElementById('powerDialogLayer');
      this._powerDialogOpen = false;
      this._powerDialogKey = null;
      this._powerDialogDeviceId = null;
      this._selectedLaundryRole = null;
      this._aircraftTargets = new Map();
      this._selectedAircraftId = null;
      this._aircraftDialogLayer.querySelector('.aircraft-dialog__close').addEventListener('click', () => {
        this._setSelectedAircraft(null);
      });
      this._aircraftDialogLayer.querySelector('.aircraft-dialog').addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        this._setSelectedAircraft(null);
      });
      this._laundryDialogLayer.querySelector('.aircraft-dialog__close').addEventListener('click', () => {
        this._closeLaundryDialog();
      });
      this._laundryDialogLayer.querySelector('.aircraft-dialog').addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        this._closeLaundryDialog();
      });
      this._laundryDialogLayer.querySelector('.laundry-dialog__open').addEventListener('click', (event) => {
        const path = event.currentTarget.getAttribute('href');
        if (!path) return;
        event.preventDefault();
        try {
          window.history.pushState(null, '', path);
          window.dispatchEvent(new Event('location-changed'));
        } catch {
          window.location.assign(path);
        }
      });
      this._powerDialogLayer.querySelector('.aircraft-dialog__close').addEventListener('click', () => {
        this._closePowerStationDialog();
      });
      this._powerDialogLayer.querySelector('.aircraft-dialog').addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        this._closePowerStationDialog();
      });
      this._attachPowerOutputHandlers(this._powerDialogLayer);
      this._powerDialogLayer.querySelector('.power-dialog__open').addEventListener('click', (event) => {
        const path = event.currentTarget.getAttribute('href');
        if (!path) return;
        event.preventDefault();
        try {
          window.history.pushState(null, '', path);
          window.dispatchEvent(new Event('location-changed'));
        } catch {
          window.location.assign(path);
        }
      });
      this._aircraftLayer.addEventListener('click', (event) => {
        const button = event.target.closest('.aircraft-target__button');
        if (!button) return;
        const id = button.dataset.aircraftId;
        this._setSelectedAircraft(this._selectedAircraftId === id ? null : id);
      });
      this._aircraftLayer.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || this._selectedAircraftId === null) return;
        const target = this._aircraftTargets.get(this._selectedAircraftId);
        this._setSelectedAircraft(null);
        target?.querySelector('.aircraft-target__button').focus();
      });
      this.shadowRoot.querySelector('.card').addEventListener('click', (event) => {
        if (
          event.target.closest('.aircraft-target__button') ||
          event.target.closest('.aircraft-dialog') ||
          event.target.closest('.power-station-tile')
        ) return;
        if (this._selectedAircraftId !== null) this._setSelectedAircraft(null);
        if (this._selectedLaundryRole !== null) this._closeLaundryDialog(false);
        if (this._powerDialogOpen) this._closePowerStationDialog();
      });
      this._canvas = this.shadowRoot.getElementById('weatherCanvas');
      this._ctx = this._canvas.getContext('2d');
      // Assume visible on initial render (IntersectionObserver will update this)
      this._isVisible = true;
      setTimeout(() => this._resizeCanvas(), 100);
      this.connectedCallback();
    }
  
    _resizeCanvas() {
      if (!this._canvas) return;
      const card = this.shadowRoot.querySelector('.card');
      if (!card) return;
      const width = Math.max(1, card.clientWidth);
      const height = Math.max(1, card.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const scale = this._canvasScale || 1;
      const effectiveScale = dpr * scale;
      const changed = width !== this._canvasWidth || height !== this._canvasHeight
        || dpr !== this._canvasDpr || scale !== this._canvasRenderScale;
      if (!changed) return;

      this._canvasWidth = width;
      this._canvasHeight = height;
      this._canvasDpr = dpr;
      this._canvasRenderScale = scale;
      this._skyGradientLayer = null;
      this._canvas.width = Math.round(width * effectiveScale);
      this._canvas.height = Math.round(height * effectiveScale);
      this._ctx.setTransform(effectiveScale, 0, 0, effectiveScale, 0, 0);
      this._updateSeasonalLayerHeight();
      if (this._stars.length) this._initStars();
    }

    // ───────────────────────────────────────────────────────────────────────────
    // CANVAS ANIMATIONS
    // ───────────────────────────────────────────────────────────────────────────

    // --- ANIMATIONS ---
    _initStars() {
        this._stars = [];
        for (let i = 0; i < 60; i++) {
            this._stars.push({
                x: Math.random() * (this._canvas ? this._canvasWidth : 300),
                y: Math.random() * (this._canvas ? this._canvasHeight : 200),
                size: Math.random() * 1.5, opacity: Math.random(), speed: 0.01 + Math.random() * 0.02
            });
        }
    }

    _prefersReducedMotion() {
      if (!this._motionQuery) {
        this._motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)') || null;
      }
      return this._motionQuery?.matches === true;
    }

    _updateEnvironment(now) {
      if (this._env && now - this._envAt < 1000) return;
      const wEnt = this._config.weather_entity;
      const wState = String(this._config.test_weather_state || (wEnt ? this._hass.states[wEnt]?.state : '') || '').toLowerCase();
      const { speed, bearing } = this._getWindData();
      const cloudSpeed = Math.min(6, Math.max(0, speed / 15));
      const sunEnt = this._config.sun_entity || 'sun.sun';
      const isNight = this._config.test_time_of_day
          ? this._config.test_time_of_day === 'night'
          : this._hass.states[sunEnt]?.state === 'below_horizon';
      this._env = {
        wState,
        windDirX: (bearing > 180 || bearing < 0) ? 1 : -1,
        cloudSpeed,
        moveSpeed: Math.max(0.2, cloudSpeed),
        isNight,
        coverage: this._getCloudCoverage(),
        sunElevation: this._getSunElevation(),
        auroraActive: this._isAuroraActive()
      };
      this._envAt = now;
    }

    _isSceneBusy(env) {
      if (SNOW_STATES.has(env.wState) || LIGHTNING_STATES.has(env.wState)) return true;
      if (RAIN_STATES.has(env.wState)) {
        const stateFactor = (env.wState === 'pouring' || env.wState === 'hail') ? 2 : 1;
        if (stateFactor * ((this._config.rain_intensity ?? 10) / 10) > 0) return true;
      }
      if (CLOUD_STATES.has(env.wState) || env.coverage > 20) return true;
      if (FOG_STATES.has(env.wState) || (env.isNight && ['rainy', 'cloudy'].includes(env.wState))) return true;
      if (env.isNight && this._config.shooting_stars !== false
          && env.coverage <= 70 && (this._config.shooting_star_frequency ?? 1) > 0) return true;
      if (env.isNight && env.auroraActive && (this._config.aurora_intensity ?? 1) > 0) return true;
      return this._flashOpacity > 0 || Boolean(this._lightningBolt);
    }

    _sceneFrameInterval(env) {
      const cap = 1000 / this._animationFps;
      let interval = 1000 / 12;
      if (RAIN_STATES.has(env.wState) || SNOW_STATES.has(env.wState) || LIGHTNING_STATES.has(env.wState)) {
        interval = 1000 / 30;
      } else if (env.isNight && env.auroraActive && (this._config.aurora_intensity ?? 1) > 0) {
        interval = 1000 / 24;
      } else if (CLOUD_STATES.has(env.wState) || env.coverage > 20) {
        interval = 1000 / 20;
      }
      return Math.max(cap, interval);
    }

    _scheduleNextFrame(idle) {
      if (document.hidden || !this._isVisible) return;
      if (idle) {
        this._idleTimer = setTimeout(() => {
          this._idleTimer = null;
          this._animate();
        }, 1000);
      } else {
        this._animationFrame = requestAnimationFrame(() => this._animate());
      }
    }

    _ensureAnimation() {
      // A queued rAF or idle timeout already covers the next redraw. Restarting
      // here made every unrelated hass state update force a full canvas frame.
      if (this._animationFrame || this._idleTimer) return;
      if (this._canvas && this._ctx && this._hass && this._isVisible && !document.hidden) {
        if (this._stars.length === 0) this._initStars();
        this._animate();
      }
    }

    _animate() {
      this._animationFrame = null;
      if (!this._ctx || !this._hass || !this._canvas) return;
      if (document.visibilityState === 'hidden') return;

      const now = Date.now();
      if (this._lastDrawAt && now - this._lastDrawAt < this._frameInterval - 1) {
        this._scheduleNextFrame(false);
        return;
      }
      this._lastDrawAt = now;
      const dtMs = this._lastFrameAt ? Math.min(100, Math.max(0, now - this._lastFrameAt)) : 1000 / 60;
      this._lastFrameAt = now;
      const dt = dtMs / (1000 / 60);

      if (this._canvasDpr !== Math.min(window.devicePixelRatio || 1, 2)) this._resizeCanvas();
      if (this._canvasWidth <= 0 || this._canvasHeight <= 0) {
        this._resizeCanvas();
        if (this._canvasWidth <= 0 || this._canvasHeight <= 0) {
          this._scheduleNextFrame(false);
          return;
        }
      }

      this._updateEnvironment(now);
      const env = this._env;
      const reduced = this._reduceMotion;

      this._ctx.clearRect(0, 0, this._canvasWidth, this._canvasHeight);

      // Update sky gradient layer (CSS-based, behind bg-image)
      this._updateSkyGradient(env.sunElevation);

      if (env.isNight) this._drawStars(env.coverage, now);
      if (env.isNight) this._drawMoon(env.coverage, dt, true);
      else this._drawSun(env.coverage, dt, true);

      if (!RAIN_STATES.has(env.wState) && this._rainParticles.length) {
        this._rainParticles.length = 0;
        this._rainAccumulator = 0;
      }
      if (!SNOW_STATES.has(env.wState) && this._snowParticles.length) {
        this._snowParticles.length = 0;
        this._snowAccumulator = 0;
      }

      if (!reduced) {
        if (env.isNight) this._drawAurora(now);
        if (env.isNight && this._config.shooting_stars !== false) this._handleShootingStars(env.coverage, dt);

        const cloudsEnabled = CLOUD_STATES.has(env.wState) || env.coverage > 20;
        const cloudDensityTarget = cloudsEnabled ? 1 + env.coverage / 100 : 0;
        const cloudyState = RAIN_STATES.has(env.wState) || SNOW_STATES.has(env.wState)
          || FOG_STATES.has(env.wState) || env.wState === 'exceptional';
        const cloudTint = (env.isNight ? 0.72 : 1) * (cloudyState ? 0.85 : 1);
        const fogIntensity = FOG_STATES.has(env.wState)
          ? Math.max(0.5, env.coverage / 100)
          : (env.isNight && ['rainy', 'cloudy'].includes(env.wState))
            ? Math.max(0.3, env.coverage / 100)
            : 0;

        this._drawFog(env.moveSpeed, env.windDirX, fogIntensity, dt);
        this._drawClouds(env.windDirX, env.cloudSpeed, cloudDensityTarget, cloudTint, dt);

        if (RAIN_STATES.has(env.wState)) {
          const stateFactor = (env.wState === 'pouring' || env.wState === 'hail') ? 2 : 1;
          const rainIntensity = stateFactor * ((this._config.rain_intensity ?? 10) / 10);
          this._drawRain(rainIntensity, env.windDirX, env.moveSpeed, dt);
        } else if (SNOW_STATES.has(env.wState)) {
          this._drawSnow(env.windDirX, env.moveSpeed, dt);
        }
        if (LIGHTNING_STATES.has(env.wState)) this._handleLightning(dt);
      }

      if (this._flashOpacity > 0) {
          this._ctx.fillStyle = `rgba(255, 255, 255, ${this._flashOpacity})`;
          this._ctx.fillRect(0, 0, this._canvasWidth, this._canvasHeight);
          this._flashOpacity = Math.max(0, this._flashOpacity - 0.05 * dt);
      }

      this._drawAircraft(now);
      this._frameInterval = this._sceneFrameInterval(env);
      this._scheduleNextFrame(reduced || !this._isSceneBusy(env));
    }

    _drawStars(coverage, timestamp) {
        const visibility = Math.max(0, 1 - (coverage / 80)); 
        if (visibility <= 0) return;
        this._ctx.fillStyle = "#FFF";
        this._stars.forEach(star => {
            this._ctx.globalAlpha = Math.abs(Math.sin(timestamp * 0.001 * star.speed + star.x)) * star.opacity * visibility;
            this._ctx.beginPath();
            this._ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2);
            this._ctx.fill();
        });
        this._ctx.globalAlpha = 1.0;
    }

    // --- WEATHER EFFECTS ---
    _getSprite(key, size, drawFn) {
        let sprite = this._spriteCache.get(key);
        if (sprite) return sprite;
        sprite = document.createElement('canvas');
        sprite.width = size;
        sprite.height = size;
        drawFn(sprite.getContext('2d'), size);
        this._spriteCache.set(key, sprite);
        return sprite;
    }

    _getRadialSprite(key, stops, innerRatio = 0) {
        const size = 256;
        return this._getSprite(key, size, (ctx, s) => {
            const center = s / 2;
            const gradient = ctx.createRadialGradient(center, center, (s / 2) * innerRatio, center, center, s / 2);
            stops.forEach(([offset, color]) => gradient.addColorStop(offset, color));
            ctx.fillStyle = gradient;
            ctx.beginPath();
            ctx.arc(center, center, s / 2, 0, Math.PI * 2);
            ctx.fill();
        });
    }

    _drawSprite(sprite, x, y, radius, alpha) {
        const previousAlpha = this._ctx.globalAlpha;
        this._ctx.globalAlpha = previousAlpha * alpha;
        this._ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
        this._ctx.globalAlpha = previousAlpha;
    }

    _drawFog(speed, dirX, intensity, dt) {
        this._fogLevel += (intensity - this._fogLevel) * (1 - Math.pow(0.96, dt));
        if (Math.abs(intensity - this._fogLevel) < 0.005) this._fogLevel = intensity;
        const level = this._fogLevel;

        if (level < 0.01) {
            if (this._fogParticles.length) this._fogParticles.length = 0;
            this._fogAccumulator = 0;
            return;
        }

        const targetCount = Math.round(4 + 16 * level);
        this._fogAccumulator += dt;
        while (this._fogAccumulator >= 1 && this._fogParticles.length < targetCount) {
            this._fogParticles.push({
                x: Math.random() * this._canvasWidth,
                y: this._canvasHeight - (Math.random() * 50),
                radius: 50 + Math.random() * 50,
                speed: (Math.random() * 0.2) + 0.05
            });
            this._fogAccumulator -= 1;
        }
        if (this._fogParticles.length >= targetCount) this._fogAccumulator = 0;
        while (this._fogParticles.length > targetCount) this._fogParticles.pop();

        const sprite = this._getRadialSprite('fog', [
            [0, 'rgba(200, 200, 210, 1)'],
            [1, 'rgba(200, 200, 210, 0)']
        ]);
        this._ctx.globalAlpha = level * 0.15;
        this._fogParticles.forEach(f => {
            f.x += f.speed * (speed * 0.5) * dirX * dt;
            if (f.x > this._canvasWidth + 100) f.x = -100;
            else if (f.x < -100) f.x = this._canvasWidth + 100;
            this._ctx.drawImage(sprite, f.x - f.radius, f.y - f.radius, f.radius * 2, f.radius * 2);
        });
        this._ctx.globalAlpha = 1;
    }

    _drawClouds(dirX, baseSpeed, densityTarget, tint = 1, dt = 1) {
        this._cloudDensity += (densityTarget - this._cloudDensity) * (1 - Math.pow(0.96, dt));
        if (Math.abs(densityTarget - this._cloudDensity) < 0.005) this._cloudDensity = densityTarget;
        const target = Math.round(5 * this._cloudDensity);
        const desired = Math.round(5 * densityTarget);

        let active = this._clouds.reduce((count, cloud) => count + (cloud.alphaTarget === 1 ? 1 : 0), 0);
        this._cloudAccumulator += dt;
        while (this._cloudAccumulator >= 1) {
            if (active < target) {
                const cloud = this._createCloud(false);
                cloud.x = this._cloudsPrimed
                    ? (dirX > 0 ? -200 : this._canvasWidth + 200)
                    : Math.random() * this._canvasWidth;
                cloud.dirX = dirX;
                cloud.speedScale = 0.8 + Math.random() * 0.4;
                cloud.alpha = 0;
                cloud.alphaTarget = 1;
                this._clouds.push(cloud);
                active++;
                if (active >= desired) this._cloudsPrimed = true;
            } else if (active > target) {
                let retire = null;
                this._clouds.forEach(cloud => {
                    if (cloud.alphaTarget !== 1) return;
                    const progress = dirX > 0 ? cloud.x : -cloud.x;
                    if (!retire || progress > retire.progress) retire = { cloud, progress };
                });
                if (!retire) break;
                retire.cloud.alphaTarget = 0;
                active--;
            } else {
                this._cloudAccumulator = 0;
                break;
            }
            this._cloudAccumulator -= 1;
        }
        if (active === target) this._cloudAccumulator = 0;
        if (!this._clouds.length && desired === 0) this._cloudsPrimed = false;

        const red = Math.round(255 * tint);
        const green = Math.round(255 * tint);
        const blue = Math.round(255 * Math.min(1, tint + 0.05));
        const sprite = this._getRadialSprite(`cloud:${tint.toFixed(3)}`, [
            [0, `rgba(${red}, ${green}, ${blue}, 1)`],
            [1, `rgba(${red}, ${green}, ${blue}, 0)`]
        ]);
        const alphaFactor = 1 - Math.pow(0.94, dt);

        // Update and draw clouds
        for (let i = this._clouds.length - 1; i >= 0; i--) {
            const cloud = this._clouds[i];
            const goal = cloud.alphaTarget === 1 ? 1 : 0;
            cloud.alpha += (goal - cloud.alpha) * alphaFactor;
            cloud.x += baseSpeed * 0.3 * dirX * (cloud.speedScale || 1) * dt;

            // Remove clouds that have exited the screen or fully faded out
            if (
                cloud.x > this._canvasWidth + 200 ||
                cloud.x < -200 ||
                (cloud.alphaTarget === 0 && cloud.alpha < 0.01)
            ) {
                this._clouds.splice(i, 1);
                continue;
            }

            this._ctx.save();
            this._ctx.translate(cloud.x, cloud.y);
            this._ctx.scale(cloud.scale, cloud.scale);
            cloud.puffs.forEach(puff => {
                this._drawSprite(sprite, puff.xOffset, puff.yOffset, puff.radius, cloud.alpha * puff.opacity * 0.8);
            });
            this._ctx.restore();
        }
    }
    _createCloud(randomX) {
        const puffs = []; const numPuffs = 4 + Math.floor(Math.random() * 4); const cloudWidth = 100 + Math.random() * 80;
        for (let j = 0; j < numPuffs; j++) puffs.push({ xOffset: (Math.random() * cloudWidth) - (cloudWidth/2), yOffset: (Math.random() * 30) - 15, radius: 25 + Math.random() * 20, opacity: 0.1 + Math.random() * 0.2 });
        return { x: randomX ? Math.random() * (this._canvas ? this._canvasWidth : 300) : -150, y: (0.02 + Math.random() * 0.2) * (this._canvas ? this._canvasHeight : 200), scale: 0.8 + Math.random() * 0.4, puffs: puffs };
    }

    _drawRain(intensity, windDirX, windSpeed, dt) {
      const cap = Math.floor(150 * intensity);
      this._rainAccumulator += dt;
      while (this._rainAccumulator >= 1 && this._rainParticles.length < cap) {
          this._rainParticles.push({ x: Math.random() * this._canvasWidth, y: -20, speed: 15 + windSpeed, length: 15 + Math.random() * 10 });
          this._rainAccumulator -= 1;
      }
      if (this._rainParticles.length >= cap) this._rainAccumulator = 0;

      this._ctx.strokeStyle = 'rgba(174, 194, 224, 0.6)'; this._ctx.lineWidth = 1; this._ctx.beginPath();
      const angleX = windDirX * (windSpeed * 1.5);
      const canvasHeight = this._canvasHeight;
      const canvasWidth = this._canvasWidth;

      for (let i = 0; i < this._rainParticles.length; i++) {
          const p = this._rainParticles[i];
          this._ctx.moveTo(p.x, p.y); this._ctx.lineTo(p.x + angleX * dt, p.y + p.length);
          p.y += p.speed * dt; p.x += angleX * dt;
      }
      this._ctx.stroke();

      // Compact off-screen particles in place (no per-frame array reallocation)
      let write = 0;
      for (let read = 0; read < this._rainParticles.length; read++) {
          const p = this._rainParticles[read];
          if (p.y <= canvasHeight && p.x <= canvasWidth + 50 && p.x >= -50) this._rainParticles[write++] = p;
      }
      this._rainParticles.length = write;
    }

    _drawSnow(windDirX, windSpeed, dt) {
      const cap = 100;
      this._snowAccumulator += dt;
      while (this._snowAccumulator >= 1 && this._snowParticles.length < cap) {
          this._snowParticles.push({ x: Math.random() * this._canvasWidth, y: -10, speed: 1 + Math.random(), radius: 1.5 + Math.random() });
          this._snowAccumulator -= 1;
      }
      if (this._snowParticles.length >= cap) this._snowAccumulator = 0;

      this._ctx.fillStyle = 'rgba(255, 255, 255, 0.8)'; this._ctx.beginPath();
      const canvasHeight = this._canvasHeight;
      const canvasWidth = this._canvasWidth;

      for (let i = 0; i < this._snowParticles.length; i++) {
          const p = this._snowParticles[i];
          this._ctx.moveTo(p.x, p.y); this._ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          p.y += p.speed * dt; p.x += ((Math.sin(p.y * 0.03) * 0.5) + (windDirX * windSpeed * 0.5)) * dt;
      }
      this._ctx.fill();

      // Compact off-screen particles in place (no per-frame array reallocation)
      let write = 0;
      for (let read = 0; read < this._snowParticles.length; read++) {
          const p = this._snowParticles[read];
          if (p.y <= canvasHeight && p.x <= canvasWidth + 50 && p.x >= -50) this._snowParticles[write++] = p;
      }
      this._snowParticles.length = write;
    }

    // --- SHOOTING STARS ---
    _handleShootingStars(cloudCoverage, dt = 1) {
        // Don't show shooting stars when too cloudy
        if (cloudCoverage > 70) return;

        const frequency = (this._config.shooting_star_frequency ?? 1) * 0.002;

        // Randomly spawn shooting stars (probability per 60 fps frame, scaled by dt)
        this._shootingStarCooldown = Math.max(0, this._shootingStarCooldown - dt);
        if (this._shootingStarCooldown <= 0 && Math.random() < frequency * dt) {
            this._spawnShootingStar();
            this._shootingStarCooldown = 60;
        }

        // Draw and update shooting stars
        for (let i = this._shootingStars.length - 1; i >= 0; i--) {
            const star = this._shootingStars[i];
            this._drawShootingStar(star);

            // Update position
            star.x += star.speedX * dt;
            star.y += star.speedY * dt;
            star.life -= dt;
            star.trailAccumulator = (star.trailAccumulator || 0) + dt;
            if (star.trailAccumulator >= 1) {
                star.trail.unshift({ x: star.x, y: star.y });
                if (star.trail.length > star.trailLength) star.trail.pop();
                star.trailAccumulator -= 1;
            }

            // Remove dead stars
            if (star.life <= 0 || star.x > this._canvasWidth + 50 || star.y > this._canvasHeight + 50) {
                this._shootingStars.splice(i, 1);
            }
        }
    }
    
    _spawnShootingStar() {
        // Start from random position in upper portion of sky
        const startX = Math.random() * this._canvasWidth * 0.8;
        const startY = Math.random() * this._canvasHeight * 0.3;
        
        // Random angle (generally downward diagonal)
        const angle = (Math.PI / 6) + Math.random() * (Math.PI / 4); // 30-75 degrees
        const speed = 8 + Math.random() * 6;
        
        this._shootingStars.push({
            x: startX,
            y: startY,
            speedX: Math.cos(angle) * speed,
            speedY: Math.sin(angle) * speed,
            size: 1.5 + Math.random() * 1.5,
            life: 40 + Math.random() * 30,
            trail: [],
            trailLength: 12 + Math.floor(Math.random() * 8),
            trailAccumulator: 0,
            brightness: 0.8 + Math.random() * 0.2
        });
    }
    
    _drawShootingStar(star) {
        // Draw the trail with fading effect
        if (star.trail.length > 1) {
            this._ctx.beginPath();
            this._ctx.moveTo(star.x, star.y);
            
            for (let i = 0; i < star.trail.length; i++) {
                const point = star.trail[i];
                const alpha = (1 - i / star.trail.length) * star.brightness * 0.6;
                
                this._ctx.lineTo(point.x, point.y);
            }
            
            // Create gradient for trail
            const gradient = this._ctx.createLinearGradient(
                star.x, star.y,
                star.trail[star.trail.length - 1]?.x || star.x,
                star.trail[star.trail.length - 1]?.y || star.y
            );
            gradient.addColorStop(0, `rgba(255, 255, 255, ${star.brightness})`);
            gradient.addColorStop(0.3, `rgba(200, 220, 255, ${star.brightness * 0.6})`);
            gradient.addColorStop(1, 'rgba(150, 180, 255, 0)');
            
            this._ctx.strokeStyle = gradient;
            this._ctx.lineWidth = star.size;
            this._ctx.lineCap = 'round';
            this._ctx.stroke();
        }
        
        // Draw the bright head
        this._ctx.beginPath();
        this._ctx.arc(star.x, star.y, star.size * 1.2, 0, Math.PI * 2);
        this._ctx.fillStyle = `rgba(255, 255, 255, ${star.brightness})`;
        this._ctx.fill();
        
        // Glow effect
        const glow = this._ctx.createRadialGradient(star.x, star.y, 0, star.x, star.y, star.size * 4);
        glow.addColorStop(0, `rgba(200, 220, 255, ${star.brightness * 0.5})`);
        glow.addColorStop(1, 'rgba(200, 220, 255, 0)');
        this._ctx.fillStyle = glow;
        this._ctx.beginPath();
        this._ctx.arc(star.x, star.y, star.size * 4, 0, Math.PI * 2);
        this._ctx.fill();
    }

    // --- SEASONAL PARTICLES ---
    // --- SEASONAL PARTICLES (DOM/CSS) ---
    _getSeasonName() {
      const seasonEnt = this._config.season_entity;
      return String(this._config.test_season_state || this._hass?.states[seasonEnt]?.state || 'summer').toLowerCase();
    }

    _seasonalSvg(shape, fill, stroke) {
      const key = `${shape}:${fill}:${stroke}`;
      const cached = this._seasonalSvgCache.get(key);
      if (cached) return cached;
      const paths = {
        maple: 'M20 0Q30 10 40 14Q32 20 36 30Q26 26 20 40Q14 26 4 30Q8 20 0 14Q10 10 20 0Z',
        oak: 'M20 0C36 8 32 28 26 40L20 34L14 40C8 28 4 8 20 0Z',
        oval: 'M20 0C32 6 32 34 20 40C8 34 8 6 20 0Z',
        petal: 'M20 0C36 10 36 30 20 40C4 30 4 10 20 0Z'
      };
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><path d="${paths[shape] || paths.oval}" fill="${fill}" stroke="${stroke}" stroke-width="1"/></svg>`;
      const url = `data:image/svg+xml,${encodeURIComponent(svg)}`;
      this._seasonalSvgCache.set(key, url);
      return url;
    }

    _updateSeasonalParticles() {
      const layer = this.shadowRoot?.getElementById('seasonalParticlesLayer');
      if (!layer || !this._hass || !this._config) return;

      const season = this._getSeasonName();
      const isAutumn = season === 'autumn' || season === 'fall';
      const isSpring = season === 'spring';
      const density = Math.min(10, Math.max(0, Number(this._config.seasonal_particle_density ?? 10))) / 10;
      const fps = Math.min(60, Math.max(10, Number(this._config.seasonal_particle_fps ?? 60)));
      const active = !this._reduceMotion
        && this._config.seasonal_particles !== false
        && density > 0
        && (isAutumn || isSpring);
      const { bearing } = this._getWindData();
      const direction = bearing > 180 || bearing < 0 ? 1 : -1;
      const signature = `${active}|${isAutumn ? 'leaf' : 'petal'}|${density}|${direction}|${fps}`;
      if (signature === this._seasonalLayerSignature) return;
      this._seasonalLayerSignature = signature;
      this._seasonalLayerActive = active;
      layer.innerHTML = '';

      if (!active) {
        layer.hidden = true;
        return;
      }

      const count = Math.floor(25 * density);
      const leafColors = [
        { fill: '#D2691E', stroke: '#8B4513' },
        { fill: '#FF8C00', stroke: '#CC7000' },
        { fill: '#CD853F', stroke: '#8B6914' },
        { fill: '#B22222', stroke: '#8B0000' },
        { fill: '#DAA520', stroke: '#B8860B' },
        { fill: '#FF6347', stroke: '#CD4F39' }
      ];
      const petalColors = [
        { fill: 'rgba(255, 182, 193, 0.9)', stroke: 'rgba(255, 105, 180, 0.6)' },
        { fill: 'rgba(255, 255, 255, 0.9)', stroke: 'rgba(255, 192, 203, 0.6)' },
        { fill: 'rgba(255, 218, 233, 0.9)', stroke: 'rgba(255, 160, 200, 0.6)' },
        { fill: 'rgba(230, 230, 250, 0.9)', stroke: 'rgba(200, 180, 230, 0.6)' }
      ];
      const palette = isAutumn ? leafColors : petalColors;
      const shapes = isAutumn ? ['maple', 'oak', 'oval'] : ['petal'];
      const parts = [];

      for (let i = 0; i < count; i++) {
        const color = palette[Math.floor(Math.random() * palette.length)];
        const shape = shapes[Math.floor(Math.random() * shapes.length)];
        const size = isAutumn ? 6 + Math.random() * 6 : 4 + Math.random() * 4;
        const duration = 9 + Math.random() * 9;
        const delay = -Math.random() * duration;
        const drift = direction * (20 + Math.random() * 90) + (Math.random() - 0.5) * 40;
        const sway = 8 + Math.random() * 22;
        const swayDuration = 2.5 + Math.random() * 3.5;
        const spinDuration = 6 + Math.random() * 10;
        const spinDirection = Math.random() < 0.5 ? 'reverse' : 'normal';
        const fallEase = fps < 60 ? `steps(${Math.max(1, Math.round(duration * fps))}, end)` : 'linear';
        const swayEase = fps < 60 ? `steps(${Math.max(1, Math.round(swayDuration * fps))}, end)` : 'ease-in-out';
        const spinEase = fps < 60 ? `steps(${Math.max(1, Math.round(spinDuration * fps))}, end)` : 'linear';
        parts.push(`<span class="seasonal-particle" style="left:${(Math.random() * 100).toFixed(2)}%;--particle-size:${size.toFixed(1)}px;--fall-duration:${duration.toFixed(2)}s;--fall-delay:${delay.toFixed(2)}s;--fall-ease:${fallEase};--drift:${drift.toFixed(1)}px;--sway:${sway.toFixed(1)}px;--sway-duration:${swayDuration.toFixed(2)}s;--sway-ease:${swayEase};--spin-duration:${spinDuration.toFixed(2)}s;--spin-ease:${spinEase};--spin-direction:${spinDirection};opacity:${(0.7 + Math.random() * 0.3).toFixed(2)}"><span class="seasonal-particle__sway"><img src="${this._seasonalSvg(shape, color.fill, color.stroke)}" alt=""></span></span>`);
      }

      layer.innerHTML = parts.join('');
      this._updateSeasonalLayerHeight();
      this._updateSeasonalLayerVisibility();
    }

    _updateSeasonalLayerHeight() {
      const layer = this.shadowRoot?.getElementById('seasonalParticlesLayer');
      if (!layer) return;
      const height = (this._canvasHeight || this.shadowRoot.querySelector('.card')?.clientHeight || 0) + 90;
      layer.style.setProperty('--fall-distance', `${height}px`);
    }

    _updateSeasonalLayerVisibility() {
      const layer = this.shadowRoot?.getElementById('seasonalParticlesLayer');
      if (!layer) return;
      layer.hidden = !this._seasonalLayerActive || !this._isVisible || document.hidden;
    }

    // --- AURORA BOREALIS ---
    _isAuroraActive() {
        // Test mode override
        if (this._config.test_aurora === true) return true;
        
        // Check binary sensor entity
        const auroraEnt = this._config.aurora_entity;
        if (!auroraEnt) return false;
        const state = this._hass?.states[auroraEnt]?.state;
        return state === 'on';
    }

    _initAuroraWaves() {
        this._auroraWaves = [];
        const numWaves = 5;
        for (let i = 0; i < numWaves; i++) {
            this._auroraWaves.push({
                baseY: 0.015 + (i * 0.04),      // Vertical position (top portion of sky, 3%-19%)
                amplitude: 8 + Math.random() * 12,  // Wave height in pixels
                frequency: 0.003 + Math.random() * 0.004, // Wave frequency
                speed: 0.0004 + Math.random() * 0.0006,   // Animation speed
                phase: Math.random() * Math.PI * 2,        // Phase offset
                thickness: 15 + Math.random() * 25,        // Band thickness
                // Color: green-cyan core with purple edges, varying per wave
                hue: 120 + (i * 15) - 10 + Math.random() * 20, // 110-185 range (green to cyan)
                opacity: 0.04 + Math.random() * 0.04,     // Base opacity per wave
            });
        }
        this._auroraInitialized = true;
    }

    _drawAurora(timestamp) {
        if (!this._isAuroraActive()) {
            // Reset when aurora becomes inactive so it re-initializes next time
            if (this._auroraInitialized) {
                this._auroraWaves = [];
                this._auroraInitialized = false;
            }
            return;
        }

        if (!this._auroraInitialized || this._auroraWaves.length === 0) {
            this._initAuroraWaves();
        }

        const W = this._canvasWidth;
        const H = this._canvasHeight;
        const intensity = this._config.aurora_intensity ?? 1.0;
        this._auroraTime = timestamp * 0.001; // Convert to seconds

        this._ctx.save();
        this._ctx.globalCompositeOperation = 'screen';

        for (const wave of this._auroraWaves) {
            const t = this._auroraTime;
            // Slowly oscillating master opacity for breathing effect
            const breathe = 0.6 + 0.4 * Math.sin(t * 0.3 + wave.phase);
            const alpha = wave.opacity * intensity * breathe;

            if (alpha <= 0.01) continue;

            const steps = Math.ceil(W / 8);
            const baseY = wave.baseY * H;

            // Draw the band directly: top edge left-to-right, bottom edge right-to-left.
            // No per-frame point arrays; the same sine terms are evaluated in both passes.
            this._ctx.beginPath();
            for (let i = 0; i <= steps; i++) {
                const x = (i / steps) * W;
                const y1 = Math.sin(x * wave.frequency + t * wave.speed * 1000 + wave.phase) * wave.amplitude;
                const y2 = Math.sin(x * wave.frequency * 2.3 + t * wave.speed * 700 - wave.phase * 0.7) * (wave.amplitude * 0.4);
                const y3 = Math.sin(x * wave.frequency * 0.5 + t * wave.speed * 400 + wave.phase * 1.3) * (wave.amplitude * 0.6);
                const y = baseY + y1 + y2 + y3;
                if (i === 0) this._ctx.moveTo(x, y);
                else this._ctx.lineTo(x, y);
            }
            for (let i = steps; i >= 0; i--) {
                const x = (i / steps) * W;
                const y1 = Math.sin(x * wave.frequency + t * wave.speed * 1000 + wave.phase) * wave.amplitude;
                const y2 = Math.sin(x * wave.frequency * 2.3 + t * wave.speed * 700 - wave.phase * 0.7) * (wave.amplitude * 0.4);
                const y3 = Math.sin(x * wave.frequency * 0.5 + t * wave.speed * 400 + wave.phase * 1.3) * (wave.amplitude * 0.6);
                this._ctx.lineTo(x, baseY + y1 + y2 + y3 + wave.thickness + Math.sin(x * 0.01 + t * 0.5) * 5);
            }
            this._ctx.closePath();

            // Cache the band gradient; only the breathing alpha changes per frame
            const gradKey = `${H}|${wave.amplitude}|${wave.thickness}|${wave.hue}`;
            if (wave.gradKey !== gradKey) {
                const grad = this._ctx.createLinearGradient(0, baseY - wave.amplitude, 0, baseY + wave.thickness + wave.amplitude);
                const coreH = wave.hue;          // Green-cyan
                const edgeH = (wave.hue + 180) % 360; // Complementary (magenta-purple range)
                grad.addColorStop(0,   `hsla(${edgeH}, 80%, 50%, 0.2)`);
                grad.addColorStop(0.2, `hsla(${coreH}, 90%, 55%, 0.7)`);
                grad.addColorStop(0.5, `hsla(${coreH}, 95%, 60%, 0.8)`);
                grad.addColorStop(0.8, `hsla(${coreH}, 90%, 55%, 0.7)`);
                grad.addColorStop(1,   `hsla(${edgeH}, 80%, 50%, 0.2)`);
                wave.grad = grad;
                wave.gradKey = gradKey;
            }

            this._ctx.globalAlpha = alpha;
            this._ctx.fillStyle = wave.grad;
            this._ctx.fill();
            this._ctx.globalAlpha = 1;
        }

        this._ctx.restore();
    }

    // --- LIGHTNING ---
    _handleLightning(dt = 1) {
        this._lightningTimer += dt;
        if (this._lightningTimer > 200 && Math.random() < 0.02 * dt) { this._triggerLightning(); this._lightningTimer = 0; }
        if (this._lightningBolt && this._lightningBolt.life > 0) { this._drawBolt(this._lightningBolt); this._lightningBolt.life -= dt; }
    }
    _triggerLightning() {
        const startX = Math.random() * this._canvasWidth; const path = [{x: startX, y: 0}]; let currX = startX, currY = 0;
        while(currY < this._canvasHeight * 0.8) { currY += Math.random() * 40 + 20; currX += (Math.random() * 60) - 30; path.push({x: currX, y: currY}); }
        this._lightningBolt = { path, life: 10 }; this._flashOpacity = 0.5;
    }
    _drawBolt(bolt) {
        this._ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'; this._ctx.lineWidth = 2; this._ctx.beginPath();
        this._ctx.moveTo(bolt.path[0].x, bolt.path[0].y); for(let p of bolt.path) this._ctx.lineTo(p.x, p.y); this._ctx.stroke();
    }
  }
  
  customElements.define('house-card', HouseCard);
  window.customCards = window.customCards || [];
  window.customCards.push({ 
    type: "house-card", 
    name: "House Card", 
    description: "Interactivity Enabled",
    preview: true 
  });

class HouseCountdownPresets extends HTMLElement {
    constructor() {
        super();
        this.attachShadow({ mode: 'open' });
    }

    setConfig(config) {
        if (!config?.countdown_entity || !config?.switch_entity) {
            throw new Error('house-countdown-presets requires countdown_entity and switch_entity');
        }
        this._config = config;
        this._render();
    }

    set hass(hass) {
        this._hass = hass;
    }

    _render() {
        this.shadowRoot.innerHTML = `
            <style>
                :host { display: block; }
                .presets { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 8px; }
                button {
                    min-height: 48px;
                    padding: 8px 4px;
                    border: 0;
                    border-radius: 4px;
                    color: var(--primary-text-color);
                    background: var(--ha-card-background, var(--card-background-color, #fff));
                    box-shadow: var(--ha-card-box-shadow, 0 1px 3px rgba(0, 0, 0, 0.2));
                    cursor: pointer;
                    font: inherit;
                }
                button:active { transform: scale(0.98); }
                button:focus-visible { outline: 2px solid var(--primary-color, #03a9f4); outline-offset: 2px; }
                @media (prefers-reduced-motion: reduce) {
                    button:active { transform: none; }
                }
            </style>
            <div class="presets" role="group" aria-label="Countdown presets">
                <button type="button" data-seconds="900">+15 min</button>
                <button type="button" data-seconds="1800">+30 min</button>
                <button type="button" data-seconds="2700">+45 min</button>
            </div>`;
        this.shadowRoot.querySelectorAll('button').forEach((button) => {
            button.addEventListener('click', () => this._setCountdown(Number(button.dataset.seconds)));
        });
    }

    _setCountdown(seconds) {
        if (!this._hass) return;
        const { countdown_entity: countdownEntity, switch_entity: switchEntity } = this._config;
        if (this._hass.states[switchEntity]?.state !== 'on') {
            this._hass.callService('switch', 'turn_on', {}, { entity_id: switchEntity });
        }
        this._hass.callService('number', 'set_value', { value: seconds }, { entity_id: countdownEntity });
    }
}

customElements.define('house-countdown-presets', HouseCountdownPresets);


// ═══════════════════════════════════════════════════════════════════════════════
// EDITOR COMPONENT
// ═══════════════════════════════════════════════════════════════════════════════

const EDITOR_SCHEMA = [
    { name: "title", selector: { text: {} } },
    { name: "image_path", default: DEFAULT_IMAGE_PATH, selector: { text: {} } },
    { name: "scale", default: 1.0, selector: { number: { min: 0.1, max: 3, step: 0.1, mode: "slider" } } },
    { name: "background_zoom", default: 1.0, selector: { number: { min: 0.1, max: 3, step: 0.1, mode: "slider" } } },
    { name: "badge_opacity", default: 0.75, selector: { number: { min: 0, max: 1, step: 0.05, mode: "slider" } } },
    { name: "image_x_offset", default: 0, selector: { number: { min: -1000, max: 1000, step: 1, mode: "box" } } },
    { name: "image_y_offset", default: 0, selector: { number: { min: -1000, max: 1000, step: 1, mode: "box" } } },
    { name: "weather_entity", selector: { entity: { domain: "weather" } } },
    { name: "season_entity", selector: { entity: { domain: "sensor" } } },
    { name: "sun_entity", selector: { entity: { domain: "sun" } } },
    { name: "aurora_entity", selector: { entity: { domain: "binary_sensor" } } },
    { name: "aircraft_entity", default: "sensor.flightradar24_current_in_area", selector: { entity: { domain: "sensor" } } },
    { name: "cloud_coverage_entity", selector: { entity: { domain: "sensor" } } },
    { name: "wind_speed_entity", selector: { entity: { domain: "sensor" } } },
    { name: "wind_direction_entity", selector: { entity: { domain: "sensor" } } },
    { name: "sun_elevation_entity", selector: { entity: { domain: "sensor" } } },
    { name: "moon_entity", selector: { entity: { domain: "sensor" } } },
    { name: "thermostat_entity", selector: { entity: { domain: "climate" } } },
    { name: "thermostat_title", selector: { text: {} } },
    { name: "thermostat_x", default: 50, selector: { number: { min: 0, max: 100, step: 1, mode: "slider" } } },
    { name: "thermostat_y", default: 50, selector: { number: { min: 0, max: 100, step: 1, mode: "slider" } } },
    { name: "power_station_device_id", selector: { device: {} } },
    { name: "oukitel_integration_id", selector: { text: {} } },
    { name: "washer_device_id", selector: { device: { integration: "connectlife" } } },
    { name: "dryer_device_id", selector: { device: { integration: "connectlife" } } },
    {
        type: "grid",
        name: "Visual Effects",
        schema: [
            { name: "moon_glow", default: true, selector: { boolean: {} } },
            { name: "sun_glow", default: true, selector: { boolean: {} } },
            { name: "sun_rays", default: true, selector: { boolean: {} } },
            { name: "sky_gradient", default: true, selector: { boolean: {} } },
            { name: "shooting_stars", default: true, selector: { boolean: {} } },
            { name: "seasonal_particles", default: true, selector: { boolean: {} } }
        ]
    },
    { name: "shooting_star_frequency", default: 1, selector: { number: { min: 0, max: 10, step: 0.1, mode: "slider" } } },
    { name: "seasonal_particle_density", default: 10, selector: { number: { min: 0, max: 10, step: 0.1, mode: "slider" } } },
    { name: "rain_intensity", default: 10, selector: { number: { min: 0, max: 10, step: 0.1, mode: "slider" } } },
    { name: "animation_fps", default: 30, selector: { number: { min: 5, max: 60, step: 5, mode: "slider" } } },
    { name: "canvas_resolution", default: 1, selector: { number: { min: 0.5, max: 1, step: 0.05, mode: "slider" } } },
    { name: "badge_blur", default: true, selector: { boolean: {} } },
    { name: "seasonal_particle_fps", default: 60, selector: { number: { min: 10, max: 60, step: 5, mode: "slider" } } },
    {
        type: "grid",
        name: "Debug",
        schema: [
            { name: "window_lights_debug", default: false, selector: { boolean: {} } },
            { name: "nav_links_debug", default: false, selector: { boolean: {} } },
            { name: "decorations_debug", default: false, selector: { boolean: {} } },
            { name: "debug_show_tiles", default: false, selector: { boolean: {} } }
        ]
    },
    { name: "rooms", selector: { object: {} } },
    { name: "window_lights", selector: { object: {} } },
    { name: "nav_links", selector: { object: {} } },
    { name: "decorations", selector: { object: {} } }
];

const EDITOR_LABELS = {
    title: "Title (Optional)",
    image_path: "Background Image Path",
    scale: "Badge Scale",
    background_zoom: "Background Zoom",
    badge_opacity: "Badge Opacity",
    image_x_offset: "Background X Offset",
    image_y_offset: "Background Y Offset",
    weather_entity: "Weather Entity",
    season_entity: "Season Entity",
    sun_entity: "Sun Entity",
    aurora_entity: "Aurora Binary Sensor",
    aircraft_entity: "FlightRadar24 Aircraft Sensor",
    cloud_coverage_entity: "Cloud Coverage Sensor (0-100%)",
    wind_speed_entity: "Wind Speed Sensor",
    wind_direction_entity: "Wind Direction Sensor",
    sun_elevation_entity: "Sun Elevation Sensor",
    moon_entity: "Moon Phase Sensor",
    thermostat_entity: "Thermostat Climate Entity",
    thermostat_title: "Thermostat Badge Title",
    thermostat_x: "Thermostat Position X (%)",
    thermostat_y: "Thermostat Position Y (%)",
    power_station_device_id: "Power Station Device",
    oukitel_integration_id: "Oukitel Integration Entry ID",
    washer_device_id: "Washing Machine Device",
    dryer_device_id: "Dryer Device",
    moon_glow: "Moon Glow",
    sun_glow: "Sun Glow",
    sun_rays: "Sun Rays",
    sky_gradient: "Sky Gradients",
    shooting_stars: "Shooting Stars",
    shooting_star_frequency: "Shooting Star Frequency",
    seasonal_particles: "Seasonal Particles",
    seasonal_particle_density: "Seasonal Particle Density",
    rain_intensity: "Rain Intensity",
    animation_fps: "Animation FPS",
    canvas_resolution: "Canvas Resolution",
    badge_blur: "Badge Glass Blur",
    seasonal_particle_fps: "Seasonal Particle FPS",
    window_lights_debug: "Debug Window Lights",
    nav_links_debug: "Debug Nav Links",
    decorations_debug: "Debug Decorations",
    debug_show_tiles: "Preview All Tiles",
    rooms: "Rooms (YAML)",
    window_lights: "Window Lights (YAML)",
    nav_links: "Navigation Links (YAML)",
    decorations: "Decorations (YAML)"
};

const EDITOR_GROUPS = [
    {
        title: "Appearance",
        description: "Choose the background and tune the card's scale and positioning.",
        expanded: true,
        fields: ["title", "image_path", "scale", "background_zoom", "badge_opacity", "image_x_offset", "image_y_offset"]
    },
    {
        title: "Weather & Integrations",
        description: "Connect the entities and devices that power the card.",
        fields: ["weather_entity", "season_entity", "sun_entity", "aurora_entity", "aircraft_entity", "cloud_coverage_entity", "wind_speed_entity", "wind_direction_entity", "sun_elevation_entity", "moon_entity"]
    },
    {
        title: "Thermostat Badge",
        description: "Choose a climate entity, customize the badge title, and position it on the house image.",
        fields: ["thermostat_entity", "thermostat_title", "thermostat_x", "thermostat_y"]
    },
    {
        title: "Visual Effects",
        description: "Enable ambient effects and tune their intensity.",
        fields: ["moon_glow", "sun_glow", "sun_rays", "sky_gradient", "shooting_stars", "shooting_star_frequency", "seasonal_particles", "seasonal_particle_density", "rain_intensity"]
    },
    {
        title: "Performance",
        description: "Lower the frame rate, canvas resolution, or glass blur to reduce CPU and GPU load.",
        fields: ["animation_fps", "canvas_resolution", "badge_blur", "seasonal_particle_fps"]
    },
    {
        title: "Debug",
        description: "Show layout guides, and preview every tile even when its device or entity is missing.",
        fields: ["window_lights_debug", "nav_links_debug", "decorations_debug", "debug_show_tiles"]
    }
];

const EDITOR_MAPPINGS = [
    { name: "rooms", title: "Rooms" },
    { name: "window_lights", title: "Window Lights" },
    { name: "nav_links", title: "Navigation Links" },
    { name: "decorations", title: "Decorations" }
];

class HouseCardEditor extends HTMLElement {
    constructor() {
        super();
        this.attachShadow({ mode: "open" });
        this._config = {};
        this._hass = null;
        this._forms = [];
        this._psSlidersContainer = null;
        this._laundrySlidersContainer = null;
    }

    setConfig(config) {
        this._config = migrateEffectScales(config || {});
        this.render();
    }

    set hass(hass) {
        this._hass = hass;
        this._forms.forEach((form) => {
            form.hass = hass;
        });
    }

    _dispatchConfig() {
        this.dispatchEvent(new CustomEvent("config-changed", {
            detail: { config: this._config },
            bubbles: true,
            composed: true
        }));
    }

    _renderSliderGroup(container, fields) {
        if (!container) return;

        // Build rows once; later renders update values in place so keyboard
        // focus survives the setConfig round-trip after each change event.
        if (container.childElementCount !== fields.length) {
            container.replaceChildren();
            fields.forEach((field) => {
                const row = document.createElement("div");
                row.className = "ps-row";

                const label = document.createElement("label");
                label.htmlFor = `house-card-${field.key}`;
                label.textContent = field.label;

                const input = document.createElement("input");
                input.id = label.htmlFor;
                input.type = "range";
                input.min = String(field.min);
                input.max = String(field.max);
                input.step = String(field.step);
                input.dataset.key = field.key;

                const output = document.createElement("output");
                output.htmlFor = input.id;
                output.className = "ps-val";

                input.addEventListener("input", () => {
                    output.value = input.value;
                    output.textContent = input.value;
                });
                input.addEventListener("change", () => {
                    this._config = { ...this._config, [field.key]: Number(input.value) };
                    this._dispatchConfig();
                });

                row.append(label, input, output);
                container.appendChild(row);
            });
        }

        fields.forEach((field, index) => {
            const value = String(this._config[field.key] ?? field.def);
            const row = container.children[index];
            const input = row.querySelector("input");
            const output = row.querySelector("output");
            if (input.value !== value) input.value = value;
            if (output.textContent !== value) {
                output.value = value;
                output.textContent = value;
            }
        });
    }

    _renderPsSliders() {
        this._renderSliderGroup(this._psSlidersContainer, [
            { key: "power_station_x", label: "Position X (%)", min: 0, max: 100, step: 1, def: 26 },
            { key: "power_station_y", label: "Position Y (%)", min: 0, max: 100, step: 1, def: 84 },
            { key: "power_station_width", label: "Width (%)", min: 10, max: 100, step: 1, def: 34 },
            { key: "power_station_height", label: "Height (%)", min: 8, max: 40, step: 1, def: 18 }
        ]);
    }

    _renderLaundrySliders() {
        this._renderSliderGroup(this._laundrySlidersContainer, [
            { key: "laundry_tile_x", label: "Position X (%)", min: 0, max: 100, step: 1, def: 72 },
            { key: "laundry_tile_y", label: "Position Y (%)", min: 0, max: 100, step: 1, def: 82 },
            { key: "laundry_tile_width", label: "Width (%)", min: 16, max: 100, step: 1, def: 24 },
            { key: "laundry_tile_height", label: "Height (%)", min: 10, max: 50, step: 1, def: 16 }
        ]);
    }

    _getSchema(fields) {
        const selected = new Set(fields);
        return EDITOR_SCHEMA.reduce((schema, field) => {
            if (field.type === "grid") {
                const nestedSchema = field.schema.filter((nestedField) => selected.has(nestedField.name));
                if (nestedSchema.length) schema.push({ ...field, name: "", schema: nestedSchema });
            } else if (selected.has(field.name)) {
                schema.push(field);
            }
            return schema;
        }, []);
    }

    _createForm(schema) {
        const form = document.createElement("ha-form");
        form.schema = schema;
        form.computeLabel = (field) => EDITOR_LABELS[field.name] || field.name;
        form.addEventListener("value-changed", (event) => {
            this._config = { ...this._config, ...event.detail.value };
            this._dispatchConfig();
        });
        this._forms.push(form);
        return form;
    }

    _createSection(title, description, expanded = false) {
        const section = document.createElement("details");
        section.className = "editor-section";
        section.open = expanded;

        const summary = document.createElement("summary");
        summary.className = "section-summary";

        const heading = document.createElement("span");
        heading.className = "section-title";
        heading.textContent = title;

        const supportingText = document.createElement("span");
        supportingText.className = "section-description";
        supportingText.textContent = description;

        summary.append(heading, supportingText);
        section.appendChild(summary);

        const content = document.createElement("div");
        content.className = "section-content";
        section.appendChild(content);

        return { section, content };
    }

    _buildEditor() {
        this.shadowRoot.innerHTML = `<style>
            :host {
                display: block;
                color: var(--primary-text-color);
            }
            .editor-section {
                border-bottom: 1px solid var(--divider-color, rgba(127, 127, 127, 0.28));
            }
            .editor-section:first-child {
                border-top: 1px solid var(--divider-color, rgba(127, 127, 127, 0.28));
            }
            .section-summary {
                cursor: pointer;
                padding: 14px 12px;
                border-radius: 4px;
            }
            .section-summary:hover {
                background: var(--secondary-background-color, rgba(127, 127, 127, 0.08));
            }
            .section-summary:focus-visible,
            .mapping-summary:focus-visible {
                outline: 2px solid var(--primary-color, #03a9f4);
                outline-offset: 2px;
            }
            .section-title {
                font-weight: 600;
            }
            .section-description {
                display: block;
                margin: 3px 0 0 1.1em;
                color: var(--secondary-text-color);
                font-size: 0.9em;
                line-height: 1.4;
            }
            .section-content {
                padding: 0 12px 16px;
            }
            .section-hint {
                margin: 0 0 12px;
                color: var(--secondary-text-color);
                font-size: 0.9em;
                line-height: 1.45;
            }
            .mapping-entry {
                border-top: 1px solid var(--divider-color, rgba(127, 127, 127, 0.2));
            }
            .mapping-summary {
                cursor: pointer;
                padding: 12px 8px;
                font-weight: 500;
            }
            .mapping-entry[open] > .mapping-summary {
                padding-bottom: 4px;
            }
            .mapping-form {
                padding: 0 8px 12px;
            }
            .ps-sliders {
                padding-top: 4px;
            }
            .ps-row {
                display: grid;
                grid-template-columns: minmax(110px, 140px) minmax(80px, 1fr) 3.5em;
                align-items: center;
                gap: 12px;
                margin-bottom: 12px;
            }
            .ps-row label,
            .ps-val {
                color: var(--primary-text-color);
                font-size: 14px;
            }
            .ps-row input[type="range"] {
                width: 100%;
                min-width: 0;
                accent-color: var(--primary-color);
            }
            .ps-val {
                text-align: right;
                font-variant-numeric: tabular-nums;
            }
            @media (max-width: 420px) {
                .section-content {
                    padding: 0 8px 12px;
                }
                .ps-row {
                    grid-template-columns: minmax(0, 1fr) 3.5em;
                    gap: 6px 12px;
                }
                .ps-row label {
                    grid-column: 1 / -1;
                }
            }
        </style>`;

        EDITOR_GROUPS.forEach((group) => {
            if (group.title === "Debug") return;

            const { section, content } = this._createSection(
                group.title,
                group.description,
                group.expanded
            );
            content.appendChild(this._createForm(this._getSchema(group.fields)));
            this.shadowRoot.appendChild(section);
        });

        const { section: mappingsSection, content: mappingsContent } = this._createSection(
            "Rooms & Interactive Elements",
            "Configure room badges, window lights, navigation links, and decorations."
        );
        const mappingHint = document.createElement("p");
        mappingHint.className = "section-hint";
        mappingHint.textContent = "Each mapping opens its own YAML editor. Existing and custom configuration keys are preserved.";
        mappingsContent.appendChild(mappingHint);
        EDITOR_MAPPINGS.forEach((mapping) => {
            const entry = document.createElement("details");
            entry.className = "mapping-entry";

            const summary = document.createElement("summary");
            summary.className = "mapping-summary";
            summary.textContent = `${mapping.title} (YAML)`;
            entry.appendChild(summary);

            const form = this._createForm(this._getSchema([mapping.name]));
            form.classList.add("mapping-form");
            entry.appendChild(form);
            mappingsContent.appendChild(entry);
        });
        this.shadowRoot.appendChild(mappingsSection);

        const { section: powerStationSection, content: powerStationContent } = this._createSection(
            "Power Station Tile",
            "Choose the power station device and set the tile's size and position on the background."
        );
        powerStationContent.appendChild(
            this._createForm(this._getSchema(["power_station_device_id", "oukitel_integration_id"]))
        );
        this._psSlidersContainer = document.createElement("div");
        this._psSlidersContainer.className = "ps-sliders";
        powerStationContent.appendChild(this._psSlidersContainer);
        this.shadowRoot.appendChild(powerStationSection);

        const { section: laundrySection, content: laundryContent } = this._createSection(
            "Washer & Dryer Tile",
            "Select the ConnectLife washer and dryer devices; status, remaining time, cycle progress, and controls are discovered automatically. Then set the tile's size and position."
        );
        laundryContent.appendChild(this._createForm(this._getSchema([
            "washer_device_id", "dryer_device_id"
        ])));
        this._laundrySlidersContainer = document.createElement("div");
        this._laundrySlidersContainer.className = "ps-sliders";
        laundryContent.appendChild(this._laundrySlidersContainer);
        this.shadowRoot.appendChild(laundrySection);

        const debugGroup = EDITOR_GROUPS.find((group) => group.title === "Debug");
        const { section: debugSection, content: debugContent } = this._createSection(
            debugGroup.title,
            debugGroup.description
        );
        debugContent.appendChild(this._createForm(this._getSchema(debugGroup.fields)));
        this.shadowRoot.appendChild(debugSection);
    }

    render() {
        if (!this._psSlidersContainer) this._buildEditor();
        this._forms.forEach((form) => {
            form.data = { ...this._config };
            if (this._hass) form.hass = this._hass;
        });
        this._renderPsSliders();
        this._renderLaundrySliders();
    }
}

customElements.define("house-card-editor", HouseCardEditor);
