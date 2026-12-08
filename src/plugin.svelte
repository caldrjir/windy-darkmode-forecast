<div class="plugin__mobile-header">
    { title }
</div>
<section class="plugin__content">
    <div
        class="plugin__title plugin__title--chevron-back"
        role="button"
        tabindex="0"
        on:click={ openMenu }
        on:keydown={ onKey(openMenu) }
    >
    { title }
    </div>

    <p class="fd-intro">
        Switches Windy's location forecast to dark colours, so it is easier on the eyes at night.
    </p>

    <label class="fd-row">
        <span>
            <b>Dark mode</b>
            <small>{ dark ? 'On' : 'Off' }</small>
        </span>
        <input type="checkbox" bind:checked={ dark } on:change={ apply } />
        <i class="fd-switch" class:on={ dark } aria-hidden="true"></i>
    </label>

    <div
        class="button button--variant-orange size-s fd-open"
        role="button"
        tabindex="0"
        on:click={ openForecast }
        on:keydown={ onKey(openForecast) }
    >
        Open forecast for map center
    </div>

    <h3 class="fd-heading">What it covers</h3>
    <ul class="fd-list">
        <li>Location forecast: Basic table, Meteogram, Airgram, Waves &amp; Tides and Wind</li>
        <li>Compare view with forecasts from several models</li>
        <li>Only backgrounds and text get darker. Data colours for wind, gusts, rain and temperature stay the same.</li>
    </ul>

    <h3 class="fd-heading">How to use it</h3>
    <ol class="fd-list">
        <li>Turn on <b>Dark mode</b> above.</li>
        <li>
            Open a forecast as you normally would, or use the button above. You can also right-click
            anywhere on the map and pick <b>Dark forecast</b>.
        </li>
        <li>You can close this panel, dark mode stays on. After reloading Windy, open this plugin again to bring it back.</li>
        <li>Turn <b>Dark mode</b> off to restore Windy's original look.</li>
    </ol>
</section>

<script lang="ts">
    import bcast from '@windy/broadcast';
    import { map } from '@windy/map';

    import config from './pluginConfig';
    import { saveAndApply, savedPreference } from './darkForecast';

    const { title } = config;
    let dark = savedPreference();

    const apply = () => saveAndApply(dark);

    const openMenu = () => bcast.emit('rqstOpen', 'menu');

    /** Activate a role="button" element with Enter or Space, like a native button. */
    const onKey = (action: () => void) => (e: KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            action();
        }
    };

    const openDetail = (lat: number, lon: number) => bcast.emit('rqstOpen', 'detail', { lat, lon });

    function openForecast() {
        const { lat, lng } = map.getCenter();
        openDetail(lat, lng);
    }

    /** Opened from the map context menu: Windy passes the clicked point as { lat, lon }. */
    export const onopen = (params: unknown) => {
        const p = (params ?? {}) as { lat?: unknown; lon?: unknown };
        if (p.lat == null || p.lon == null) {
            return;
        }
        const lat = Number(p.lat);
        const lon = Number(p.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
            return;
        }
        if (!dark) {
            dark = true;
            apply();
        }
        openDetail(lat, lon);
    };
</script>

<style lang="less">
    .fd-row {
        position: relative;
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 12px 0;
        cursor: pointer;
        span { flex: 1; display: flex; flex-direction: column; gap: 2px; }
        small { opacity: 0.6; font-size: 11px; }
        // visually hidden but still focusable, so the toggle works from the keyboard
        input {
            position: absolute;
            width: 1px;
            height: 1px;
            margin: -1px;
            overflow: hidden;
            clip: rect(0 0 0 0);
            white-space: nowrap;
            border: 0;
        }
        input:focus-visible + .fd-switch {
            outline: 2px solid #2f80ed;
            outline-offset: 2px;
        }
    }
    .fd-switch {
        position: relative;
        width: 38px;
        height: 22px;
        border-radius: 11px;
        background: rgba(128, 128, 128, 0.45);
        transition: background 0.2s;
        &::after {
            content: '';
            position: absolute;
            top: 3px;
            left: 3px;
            width: 16px;
            height: 16px;
            border-radius: 50%;
            background: #fff;
            box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
            transition: transform 0.2s;
        }
        &.on { background: #2f80ed; }
        &.on::after { transform: translateX(16px); }
    }
    .fd-intro { opacity: 0.8; font-size: 12px; line-height: 1.5; margin: 4px 0 4px; }
    .fd-open { margin: 6px 0 14px; text-align: center; }
    .fd-heading {
        margin: 14px 0 6px;
        font-size: 12px;
        font-weight: bold;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        opacity: 0.7;
    }
    .fd-list {
        margin: 0;
        padding-left: 18px;
        opacity: 0.75;
        font-size: 12px;
        line-height: 1.5;
        li + li { margin-top: 4px; }
    }
</style>
