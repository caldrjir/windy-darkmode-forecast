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

    <div class="fd-darkness" class:disabled={ !dark }>
        <label for="fd-darkness">Darkness</label>
        <input
            id="fd-darkness"
            type="range"
            min="0"
            max="100"
            step="10"
            disabled={ !dark }
            bind:value={ darkness }
            on:change={ applyDarkness }
        />
        <div class="fd-darkness__ends" aria-hidden="true"><span>Softer</span><span>Deepest</span></div>
    </div>

    <div class="fd-preview" role="img" aria-label="Preview of the forecast table with the current settings">
        <div class="fd-preview__legend" style:background={ paint(LEGEND, 'area') } style:color={ paint(TEXT_DIM, 'text') }>
            <span>Hours</span><span>°C</span><span>m/s</span>
        </div>
        {#each PREVIEW as h}
            <div class="fd-preview__col" style:background={ paint(h.night ? NIGHT : DAY, 'area') }>
                <span style:color={ paint(TEXT_DIM, 'text') }>{ h.hour }</span>
                <b style:color={ paint(TEXT, 'text') }>{ h.temp }°</b>
                <span class="fd-preview__wind" style:background={ paint(windColor(h.wind), 'fill') }>{ h.wind }</span>
            </div>
        {/each}
    </div>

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
        <li>Turn on <b>Dark mode</b> above. If it feels too dark, move <b>Darkness</b> towards Softer.</li>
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
    import { previewColor, saveAndApply, saveDarkness, savedDarkness, savedPreference } from './darkForecast';
    import type { Mode } from './darkForecast';

    const { title } = config;
    let dark = savedPreference();
    let darkness = savedDarkness();

    const apply = () => saveAndApply(dark);
    const applyDarkness = () => saveDarkness(darkness);

    // Preview: a few hours of the forecast table in Windy's own light colours, recoloured with
    // the same mapping the dark theme uses, live while the slider moves.
    const DAY = 'rgb(248, 248, 248)';
    const NIGHT = 'rgb(234, 234, 245)';
    const LEGEND = 'rgb(236, 236, 236)';
    const TEXT = 'rgb(34, 34, 34)';
    const TEXT_DIM = 'rgb(110, 110, 110)';
    const PREVIEW = [
        { hour: 0, temp: 1, wind: 3, night: true },
        { hour: 3, temp: 0, wind: 3, night: true },
        { hour: 6, temp: 2, wind: 4, night: false },
        { hour: 9, temp: 5, wind: 6, night: false },
        { hour: 12, temp: 8, wind: 8, night: false },
        { hour: 15, temp: 7, wind: 7, night: false },
        { hour: 18, temp: 4, wind: 5, night: true },
        { hour: 21, temp: 2, wind: 4, night: true },
    ];
    const windColor = (ms: number) =>
        ms <= 3 ? 'rgb(98, 160, 200)' : ms <= 5 ? 'rgb(64, 175, 140)' : ms <= 7 ? 'rgb(110, 190, 70)' : 'rgb(215, 180, 50)';

    $: paint = (css: string, mode: Mode) => (dark ? previewColor(css, mode, darkness) : css);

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
    .fd-darkness {
        margin: 0 0 12px;
        label { display: block; font-weight: bold; margin-bottom: 4px; }
        input { width: 100%; margin: 0; accent-color: #2f80ed; cursor: pointer; }
        &.disabled { opacity: 0.4; input { cursor: default; } }
    }
    .fd-darkness__ends {
        display: flex;
        justify-content: space-between;
        font-size: 11px;
        opacity: 0.6;
    }
    .fd-preview {
        display: flex;
        margin: 0 0 12px;
        border-radius: 6px;
        overflow: hidden;
        font-size: 11px;
        line-height: 1;
        text-align: center;
        box-shadow: 0 0 0 1px rgba(128, 128, 128, 0.25);
        > div {
            display: flex;
            flex-direction: column;
            gap: 6px;
            padding: 7px 0;
        }
    }
    .fd-preview__legend {
        padding: 7px 6px !important;
        text-align: left;
    }
    .fd-preview__col { flex: 1; }
    .fd-preview__wind {
        margin: 0 1px;
        padding: 3px 0;
        border-radius: 2px;
        color: #fff;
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
