/**
 * Dark theme for Windy's location forecast (#plugin-detail) and the Compare view (#plugin-multimodel).
 *
 * The forecast is half DOM (<table> with texts) and half one big canvas
 * (.forecast-table__canvas) that paints backgrounds, day/night shading,
 * wind barbs, labels and – in Meteogram/Airgram – whole bitmaps
 * (clouds, temperature bands) via drawImage/putImageData.
 *
 * One colour mapping is applied everywhere:
 *   - neutral / pastel colours  → lightness inverted (white bg → dark bg, black text → light text)
 *   - saturated data colours    → kept (wind/gust cells, ptype symbols…)
 *   - dark saturated text       → lightened so it stays readable on dark bg
 *
 * Canvas: CanvasRenderingContext2D prototype is patched once; the patch only
 * acts while enabled and only for the forecast canvas.
 * DOM: computed colours are remapped into inline !important styles, kept up to
 * date by a MutationObserver.
 */

type RGBA = [number, number, number, number];

const CANVAS_CLASS = 'forecast-table__canvas';
// detail forecast + every model card of the Compare (multimodel) view
const DOM_ROOT = '#plugin-detail .main-table, #plugin-multimodel .model-box';
const SCOPE = ':is(#plugin-detail, #plugin-multimodel)';

let enabled = false;

/* ------------------------------------------------------------------ colours */

// Exact hits for Windy's known light surfaces, so day/night keep their order
// (night stays darker than day) and panels look intentional.
const EXACT: Record<string, [number, number, number]> = {
    '248,248,248': [30, 33, 38], // table / day background
    '234,234,245': [17, 19, 27], // night shading: clearly darker than day
    '236,236,236': [38, 41, 46], // legend column, secondary surfaces
    '255,255,255': [30, 33, 38],
};

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
    if (s === 0) { const v = Math.round(l * 255); return [v, v, v]; }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = (t: number) => {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
    };
    return [Math.round(f(h + 1 / 3) * 255), Math.round(f(h) * 255), Math.round(f(h - 1 / 3) * 255)];
}

/**
 * Mode:
 *  - 'text' foreground (text, barbs, lines): must end up light
 *  - 'fill' small marks (bars, dots, curves): keep data colours, darken only pastels
 *  - 'area' large surfaces (gradient bands, bitmaps): darken continuously so the
 *           colour scale keeps its order and white text/barbs stay readable on it
 */
export type Mode = 'text' | 'fill' | 'area';

/*
 * Darkness: 100 = the deepest look (default), lower values lift every surface we darken
 * (backgrounds, night shading, bands, Compare panel) towards a softer charcoal. Lightness is
 * lifted with l' = lift + l·(1 − lift), so the order of surfaces (night darker than day) stays.
 * Text and kept data colours are untouched, so contrast stays high on lighter surfaces.
 */
const MAX_LIFT = 0.18;
let lift = 0;

const liftL = (l: number) => lift + l * (1 - lift);

function liftRgb(rgb: [number, number, number]): [number, number, number] {
    if (!lift) {
        return rgb;
    }
    const [h, s, l] = rgbToHsl(...rgb);
    return hslToRgb(h, s, liftL(l));
}

function mapRgb(r: number, g: number, b: number, mode: Mode): [number, number, number] {
    const out = mapRgbBase(r, g, b, mode);
    // only surfaces we darkened get lifted: text and data colours we kept stay as they are
    if (mode === 'text' || (out[0] === r && out[1] === g && out[2] === b)) {
        return out;
    }
    return liftRgb(out);
}

function mapRgbBase(r: number, g: number, b: number, mode: Mode): [number, number, number] {
    const exact = EXACT[`${r},${g},${b}`];
    if (exact && mode !== 'text') return exact;
    const [h, s, l] = rgbToHsl(r, g, b);
    if (s < 0.2) {
        // light text already sits on a dark/coloured surface (e.g. Airgram isotherm labels): keep it
        if (mode === 'text' && l > 0.75) {
            return [r, g, b];
        }
        // neutral: invert; text is compressed into the readable 0.67–0.92 range
        const nl = mode === 'text' ? Math.min(0.92, 0.5 + (1 - l) * 0.42) : Math.min(0.92, Math.max(0.1, 1.04 - l));
        return hslToRgb(h, s, nl);
    }
    if (mode === 'area') return hslToRgb(h, Math.min(s, 0.5), Math.min(l, 0.06 + l * 0.26));
    if (l > 0.78) return hslToRgb(h, Math.min(s, 0.55), 0.18 + (1 - l) * 0.6); // pastel → dark tint
    if (mode === 'text' && h > 0.55 && h < 0.7) {
        // blue text (rain/snow amounts) reads dim on dark: pull it towards azure, brighter
        return hslToRgb(0.555 + (h - 0.555) * 0.3, s, Math.max(l, 0.76));
    }
    if (mode === 'text' && l < 0.72) return hslToRgb(h, s, 0.74); // dark coloured text → readable
    return [r, g, b]; // saturated data colour: keep
}

const pixelCache = new Map<number, number>();
function mapPixel(r: number, g: number, b: number): number {
    const key = (r << 16) | (g << 8) | b;
    let v = pixelCache.get(key);
    if (v === undefined) {
        const [nr, ng, nb] = mapRgb(r, g, b, 'area');
        v = (nr << 16) | (ng << 8) | nb;
        if (pixelCache.size > 200_000) pixelCache.clear();
        pixelCache.set(key, v);
    }
    return v;
}

/* ------------------------------------------------------------------- canvas */

const P = CanvasRenderingContext2D.prototype;
// Survives plugin reloads (dev "Reload plugin" re-evaluates this module): the true
// originals are captured once per page, so patches never wrap earlier patches.
const G = window as unknown as {
    __forecastDark?: { orig: typeof originals; off?: () => void };
};
const originals = {
    fillStyle: Object.getOwnPropertyDescriptor(P, 'fillStyle')!,
    strokeStyle: Object.getOwnPropertyDescriptor(P, 'strokeStyle')!,
    putImageData: P.putImageData,
    drawImage: P.drawImage,
    fillText: P.fillText,
    createLinearGradient: P.createLinearGradient,
    createRadialGradient: P.createRadialGradient,
    addColorStop: CanvasGradient.prototype.addColorStop,
};
G.__forecastDark ??= { orig: originals };
const orig = G.__forecastDark.orig;

let scratch: CanvasRenderingContext2D | null = null;
function parse(css: string): RGBA | null {
    const s = css.trim();
    let m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(s);
    if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
    m = /^#([\da-f]{3,8})$/i.exec(s);
    if (m) {
        let hex = m[1];
        if (hex.length <= 4) hex = [...hex].map(c => c + c).join('');
        const n = parseInt(hex.slice(0, 6), 16);
        const a = hex.length === 8 ? parseInt(hex.slice(6), 16) / 255 : 1;
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a];
    }
    if (/^transparent$/i.test(s)) return [0, 0, 0, 0];
    // named colours etc.: let the browser normalise it (unpatched setter)
    scratch ??= document.createElement('canvas').getContext('2d')!;
    orig.fillStyle.set!.call(scratch, '#010203');
    orig.fillStyle.set!.call(scratch, s);
    const norm = orig.fillStyle.get!.call(scratch) as string;
    return norm === '#010203' || norm === s ? null : parse(norm);
}

const cssCache = new Map<string, string>();
/**
 * @param stop gradient colour stop: map the colour even when fully transparent.
 *   Canvas gradients interpolate unpremultiplied, so a "transparent white → dark"
 *   stop pair would otherwise leave a light grey haze in the middle.
 */
export function mapCss(css: string, mode: Mode | boolean = 'fill', stop = false): string {
    if (typeof mode === 'boolean') mode = mode ? 'text' : 'fill';
    const key = mode + (stop ? 's:' : ':') + css;
    let out = cssCache.get(key);
    if (out === undefined) {
        const p = parse(css);
        if (!p || (p[3] === 0 && !stop)) out = css;
        else {
            const [r, g, b] = mapRgb(Math.round(p[0]), Math.round(p[1]), Math.round(p[2]), mode);
            // faint text (drawn at ~50 % on white) needs more opacity on dark backgrounds
            const a = mode === 'text' && p[3] < 1 ? Math.min(1, p[3] * 1.5) : p[3];
            out = a >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${+a.toFixed(3)})`;
        }
        if (cssCache.size > 5000) cssCache.clear();
        cssCache.set(key, out);
    }
    return out;
}

function mapImageData(src: ImageData): ImageData {
    const out = new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
    const d = out.data;
    for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        const v = mapPixel(d[i], d[i + 1], d[i + 2]);
        d[i] = v >> 16;
        d[i + 1] = (v >> 8) & 255;
        d[i + 2] = v & 255;
    }
    return out;
}

const darkGradients = new WeakSet<CanvasGradient>();
/** raw (unmapped) style the page asked for, so getters/fillText see the original */
type Raw = { raw: string; mapped: unknown };
const rawStyle = {
    fillStyle: new WeakMap<CanvasRenderingContext2D, Raw>(),
    strokeStyle: new WeakMap<CanvasRenderingContext2D, Raw>(),
};
let imageCache = new WeakMap<object, HTMLCanvasElement>();

const isTarget = (ctx: CanvasRenderingContext2D) =>
    enabled && !!(ctx.canvas as HTMLCanvasElement | undefined)?.classList?.contains(CANVAS_CLASS);

function darkenSource(src: CanvasImageSource): CanvasImageSource {
    if ((src as HTMLCanvasElement).classList?.contains(CANVAS_CLASS)) return src; // self-copy: already dark
    const isImg = src instanceof HTMLImageElement;
    if (isImg && !src.complete) return src;
    const cached = isImg ? imageCache.get(src) : undefined;
    if (cached) return cached;
    const w = isImg ? src.naturalWidth : (src as HTMLCanvasElement).width;
    const h = isImg ? src.naturalHeight : (src as HTMLCanvasElement).height;
    if (!w || !h) return src;
    try {
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const octx = off.getContext('2d')!;
        (orig.drawImage as (...x: unknown[]) => void).call(octx, src, 0, 0);
        (orig.putImageData as (...x: unknown[]) => void).call(octx, mapImageData(octx.getImageData(0, 0, w, h)), 0, 0);
        if (isImg) imageCache.set(src, off);
        return off;
    } catch {
        return src; // tainted (cross-origin) source: draw as is
    }
}

/**
 * Meteogram labels get a halo: the text is drawn ~8× at small offsets in translucent white
 * (#ffffff95, ~58 % alpha) before the real colour. As text that white would turn light grey and
 * smear the label, so a faint near-white text fill becomes a dark halo instead.
 * Airgram isotherm labels are real white text at 80 % (rgba(255,255,255,0.8)) drawn once, so
 * only clearly faint white counts as halo; anything more opaque stays light text.
 */
const HALO_MAX_ALPHA = 0.7;
const haloCache = new Map<string, string>();
function textOrHalo(raw: string): string {
    let out = haloCache.get(raw);
    if (out === undefined) {
        const p = parse(raw);
        const isHalo = !!p && p[3] > 0 && p[3] < HALO_MAX_ALPHA && Math.min(p[0], p[1], p[2]) > 215
            && Math.max(p[0], p[1], p[2]) - Math.min(p[0], p[1], p[2]) < 25;
        out = isHalo ? `rgba(14, 16, 20, ${+Math.min(1, p![3] * 1.4).toFixed(3)})` : mapCss(raw, true);
        haloCache.set(raw, out);
    }
    return out;
}

let patched = false;
function patchCanvas() {
    if (patched) return;
    patched = true;

    for (const prop of ['fillStyle', 'strokeStyle'] as const) {
        const d = orig[prop];
        const raws = rawStyle[prop];
        Object.defineProperty(P, prop, {
            configurable: true,
            enumerable: d.enumerable,
            get() {
                const cur = d.get!.call(this);
                const r = raws.get(this);
                return r && r.mapped === cur ? r.raw : cur;
            },
            set(v: unknown) {
                if (isTarget(this) && typeof v === 'string') {
                    // strokes are barbs / grid lines → treat as foreground
                    d.set!.call(this, mapCss(v, prop === 'strokeStyle'));
                    raws.set(this, { raw: v, mapped: d.get!.call(this) });
                } else {
                    d.set!.call(this, v);
                    raws.delete(this);
                }
            },
        });
    }

    // text shares fillStyle with areas: re-map the raw colour as text for readability
    P.fillText = function (this: CanvasRenderingContext2D, ...a: Parameters<CanvasRenderingContext2D['fillText']>) {
        const cur = orig.fillStyle.get!.call(this);
        const r = isTarget(this) ? rawStyle.fillStyle.get(this) : undefined;
        if (r && r.mapped === cur) {
            orig.fillStyle.set!.call(this, textOrHalo(r.raw));
            orig.fillText.apply(this, a);
            orig.fillStyle.set!.call(this, cur);
            return;
        }
        return orig.fillText.apply(this, a);
    };

    P.createLinearGradient = function (this: CanvasRenderingContext2D, ...a: Parameters<CanvasRenderingContext2D['createLinearGradient']>) {
        const g = orig.createLinearGradient.apply(this, a);
        if (isTarget(this)) darkGradients.add(g);
        return g;
    };
    P.createRadialGradient = function (this: CanvasRenderingContext2D, ...a: Parameters<CanvasRenderingContext2D['createRadialGradient']>) {
        const g = orig.createRadialGradient.apply(this, a);
        if (isTarget(this)) darkGradients.add(g);
        return g;
    };
    CanvasGradient.prototype.addColorStop = function (this: CanvasGradient, offset: number, color: string) {
        return orig.addColorStop.call(this, offset, darkGradients.has(this) ? mapCss(color, 'area', true) : color);
    };

    P.putImageData = function (this: CanvasRenderingContext2D, img: ImageData, ...rest: number[]) {
        return (orig.putImageData as (...x: unknown[]) => void).call(this, isTarget(this) ? mapImageData(img) : img, ...rest);
    } as CanvasRenderingContext2D['putImageData'];

    P.drawImage = function (this: CanvasRenderingContext2D, src: CanvasImageSource, ...rest: number[]) {
        return (orig.drawImage as (...x: unknown[]) => void).call(this, isTarget(this) ? darkenSource(src) : src, ...rest);
    } as CanvasRenderingContext2D['drawImage'];
}

/* ---------------------------------------------------------------------- DOM */

/**
 * Translucent gradients made only of neutral colours (white/grey fades, overlays) are UI, not data:
 * returns the darkened gradient, or null for gradients that carry data colours.
 */
function mapNeutralGradient(bi: string): string | null {
    let neutral = true;
    let translucent = false; // fades/overlays use alpha; data cells (incl. white calm-wind) are opaque
    const out = bi.replace(/rgba?\([^)]*\)/g, c => {
        const p = parse(c);
        if (p && p[3] < 1) translucent = true;
        if (p && p[3] > 0 && rgbToHsl(p[0], p[1], p[2])[1] >= 0.2) neutral = false;
        return mapCss(c, 'fill', true);
    });
    return neutral && translucent ? out : null;
}

/*
 * Calm end of the data scales. On light Windy the calm/white end of the wind scale is
 * "no colour": it melts into the page. On a dark page it would be the brightest thing
 * there, so near-white stops sink into a slate a step above the card instead, blending
 * continuously into the coloured part (pale cyan becomes a slate with a cyan cast).
 */
const SLATE: [number, number, number] = [58, 63, 72];
const CALM_TEXT = 'rgb(226, 230, 238)';

function calmGradient(bi: string): { bi: string; dark: boolean } | null {
    let changed = false;
    const stops: [number, number, number][] = [];
    const out = bi.replace(/rgba?\([^)]*\)/g, c => {
        const p = parse(c);
        if (!p) return c;
        const l = rgbToHsl(p[0], p[1], p[2])[2];
        const t = Math.min(1, Math.max(0, (l - 0.72) / 0.23));
        const slate = liftRgb(SLATE);
        const rgb = [0, 1, 2].map(i => Math.round(p[i] + (slate[i] - p[i]) * t)) as [number, number, number];
        stops.push(rgb);
        if (t === 0) return c;
        changed = true;
        return p[3] < 1 ? `rgba(${rgb.join(', ')}, ${p[3]})` : `rgb(${rgb.join(', ')})`;
    });
    if (!changed) return null;
    // text sits in the middle of the cell: light text when that part ended up dark
    const [r, g, b] = stops[Math.floor(stops.length / 2)];
    return { bi: out, dark: (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.42 };
}

/*
 * Windy sets some colours inline itself (e.g. the wind-scale gradient in `style="background:…"`).
 * Our !important override replaces that inline value, so the page's own one is kept here
 * and put back when we let go, otherwise turning the theme off would erase it.
 */
const pageInline = new WeakMap<HTMLElement, Record<string, [string, string]>>();

function setOurs(el: HTMLElement, prop: string, value: string) {
    if (el.style.getPropertyPriority(prop) !== 'important') {
        // not ours yet: whatever is there now belongs to the page
        const saved = pageInline.get(el) ?? {};
        saved[prop] = [el.style.getPropertyValue(prop), el.style.getPropertyPriority(prop)];
        pageInline.set(el, saved);
    }
    el.style.setProperty(prop, value, 'important');
}

function clearOurs(el: HTMLElement, prop: string) {
    const saved = pageInline.get(el)?.[prop];
    if (saved?.[0]) el.style.setProperty(prop, saved[0], saved[1]);
    else el.style.removeProperty(prop);
    if (saved) delete pageInline.get(el)![prop];
}

/** last value we wrote per element+property, so we never re-map our own output */
const applied = new WeakMap<Element, Record<string, string>>();
const PROPS: [prop: string, text: boolean][] = [
    ['color', true],
    ['background-color', false],
    ['border-top-color', false],
    ['border-bottom-color', false],
    ['border-left-color', false],
    ['border-right-color', false],
];

/**
 * Two passes (all reads, then all writes) so the browser recalculates styles once,
 * not once per element. Values are always mapped from what the page itself set;
 * the only already-mapped values we can read are our own (skipped via `applied`)
 * and ones a new child inherits from an already-mapped parent (skipped too).
 */
function remapTree(...roots: Element[]) {
    // one batch for every root: interleaving reads and writes across roots would force
    // a full style recalculation per root (seconds of jank after a view switch)
    const set = new Set<Element>();
    for (const root of roots) {
        if (!root.isConnected) continue;
        set.add(root);
        root.querySelectorAll('*').forEach(e => set.add(e));
    }
    // document order guarantees parents are read before their children
    const els = Array.from(set);
    if (roots.length > 1) {
        els.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    }
    const html = els.filter((el): el is HTMLElement => el instanceof HTMLElement && !(el instanceof HTMLCanvasElement));
    /** value null = drop our override */
    const writes: [HTMLElement, string, string | null][] = [];
    const attrWrites: [HTMLElement, string, string | null][] = []; // null = remove
    for (const el of html) {
        const cs = getComputedStyle(el);
        const done = applied.get(el) ?? {};
        const parent = el.parentElement;
        const parentDone = parent ? applied.get(parent) : undefined;
        const color = cs.color;
        const inheritsMapped = !!parentDone?.color && color === parentDone.color && !done.color;
        // the page's own text colour, even when what we read is our mapped one
        const origColor =
            done.color && color === done.color
                ? done.origColor ?? color
                : inheritsMapped
                  ? parentDone!.origColor ?? color
                  : color;
        done.origColor = origColor;

        // Data cells (wind/gust colour scale, badges…) keep their background, so their
        // text must keep its original colour too, or white-on-light becomes unreadable.
        const bgc = cs.backgroundColor;
        const ownBg = !!done['background-color'] && bgc === done['background-color']; // we darkened it
        const bi = cs.backgroundImage;
        const isGradient = /gradient/.test(bi);
        // our own darkened gradient is still in the inline style (!important is only ever ours)
        const ownGradient = isGradient && el.style.getPropertyPriority('background-image') === 'important';
        const ownCalm = ownGradient && done.calmBi !== undefined; // our calm-darkened data gradient
        const uiGradient = isGradient && !ownGradient ? mapNeutralGradient(bi) : null;
        const dataBg =
            !!parentDone?.data ||
            ownCalm ||
            (isGradient && !ownGradient && uiGradient === null) ||
            (!ownBg && !!parse(bgc)?.[3] && mapCss(bgc) === bgc);
        if (dataBg) {
            done.data = '1'; // children (gust numbers, arrows…) sit on the same background
            // outermost data element gets the marker the stylesheet tones down
            if (!parentDone?.data && !el.hasAttribute(DATA_ATTR)) attrWrites.push([el, DATA_ATTR, '1']);
            let textColor = origColor;
            if (parentDone?.dataText) {
                textColor = done.dataText = parentDone.dataText;
            } else if (isGradient && !parentDone?.data) {
                const calm = ownCalm ? { bi: done.calmBi!, dark: !!done.dataText } : calmGradient(bi);
                if (calm && !ownCalm) {
                    writes.push([el, 'background-image', calm.bi]);
                    done.calmBi = calm.bi;
                } else if (!calm && done.calmBi !== undefined) {
                    delete done.calmBi;
                }
                if (calm?.dark) textColor = done.dataText = CALM_TEXT;
                else delete done.dataText;
            } else {
                delete done.dataText;
            }
            if (done.color !== textColor) {
                writes.push([el, 'color', textColor]);
                done.color = textColor;
            }
            for (const prop of [...PROPS.map(([p]) => p), 'background-image']) {
                if (prop.startsWith('border-')) {
                    // separators (white day-end borders = "gaps" on light Windy) must become
                    // dark gaps here too, or they glow across the colour bar
                    const cur = cs.getPropertyValue(prop);
                    if (!cur || cur === done[prop]) continue;
                    if (cur === color) {
                        delete done[prop]; // currentColor border follows the text colour
                        continue;
                    }
                    const next = mapCss(cur, 'fill');
                    if (next !== cur) writes.push([el, prop, next]);
                    done[prop] = next;
                    continue;
                }
                if (prop !== 'color' && done[prop]) {
                    // a calm gradient we just wrote owns background-image now
                    if (!(prop === 'background-image' && done.calmBi !== undefined)) writes.push([el, prop, null]);
                    delete done[prop];
                }
            }
            applied.set(el, done);
            continue;
        }
        delete done.data;
        if (el.hasAttribute(DATA_ATTR)) attrWrites.push([el, DATA_ATTR, null]);
        if (uiGradient !== null) {
            writes.push([el, 'background-image', uiGradient]);
            done['background-image'] = uiGradient;
        }

        for (const [prop, text] of PROPS) {
            const cur = prop === 'color' ? color : cs.getPropertyValue(prop);
            if (!cur || cur === done[prop]) continue;
            if (inheritsMapped && cur === color) {
                done[prop] = cur; // inherited colour / currentColor border: already dark
                continue;
            }
            const next = mapCss(cur, text);
            if (next !== cur) writes.push([el, prop, next]);
            done[prop] = next;
        }
        applied.set(el, done);
        for (const ps of PSEUDOS) {
            const id = pseudoRuleId(el, ps);
            if (id !== null && el.getAttribute(PSEUDO_ATTR[ps]) !== id) attrWrites.push([el, PSEUDO_ATTR[ps], id]);
        }
    }
    for (const [el, prop, value] of writes) {
        if (value === null) clearOurs(el, prop);
        else setOurs(el, prop, value);
    }
    for (const [el, attr, v] of attrWrites) {
        if (v === null) el.removeAttribute(attr);
        else el.setAttribute(attr, v);
    }
    if (pseudoDirty) {
        pseudoDirty = false;
        sheetsSeen = -1;
        syncStyle();
    }
}

/*
 * ::before/::after can't take inline styles, yet Windy draws decorations with them
 * (e.g. the rounded left corners of Compare cards: a radial-gradient from the light
 * card colour to the panel colour). Light colours in their backgrounds get darkened
 * through generated rules keyed by a data attribute on the originating element; dark
 * ones are left alone, they already belong to a dark surface (Compare panel).
 */
const DATA_ATTR = 'data-fd-data'; // data-coloured cell (wind/gust scale, badges)
const PSEUDOS = ['::before', '::after'] as const;
const PSEUDO_ATTR = { '::before': 'data-fd-before', '::after': 'data-fd-after' } as const;
const pseudoRules = new Map<string, string>(); // rule body → id
let pseudoCss = '';
let pseudoDirty = false;

function darkenLight(c: string): string {
    const p = parse(c);
    if (!p || p[3] === 0 || rgbToHsl(p[0], p[1], p[2])[2] <= 0.5) return c;
    return mapCss(c, 'fill');
}

function pseudoRuleId(el: Element, ps: (typeof PSEUDOS)[number]): string | null {
    const cs = getComputedStyle(el, ps);
    if (cs.content === 'none' || cs.content === 'normal') return null;
    const decls: string[] = [];
    const bc = cs.backgroundColor;
    const bcM = darkenLight(bc);
    if (bcM !== bc) decls.push(`background-color: ${bcM} !important`);
    const bi = cs.backgroundImage;
    if (/gradient/.test(bi)) {
        const biM = bi.replace(/rgba?\([^)]*\)/g, darkenLight);
        if (biM !== bi) decls.push(`background-image: ${biM} !important`);
    }
    if (!decls.length) return null;
    const body = decls.join('; ');
    let id = pseudoRules.get(body);
    if (id === undefined) {
        id = String(pseudoRules.size);
        pseudoRules.set(body, id);
        for (const p of PSEUDOS) pseudoCss += `\nbody.forecast-dark [${PSEUDO_ATTR[p]}="${id}"]${p} { ${body} }`;
        pseudoDirty = true; // stylesheet is rebuilt after the read pass
    }
    return id;
}

function unmapTree(root: Element) {
    for (const el of [root, ...Array.from(root.querySelectorAll('*'))]) {
        const done = applied.get(el);
        if (!done || !(el instanceof HTMLElement)) continue;
        for (const prop of [...PROPS.map(([p]) => p), 'background-image']) {
            const ours = done[prop] || (prop === 'background-image' && done.calmBi !== undefined);
            if (ours && el.style.getPropertyPriority(prop) === 'important') clearOurs(el, prop);
        }
        for (const ps of PSEUDOS) el.removeAttribute(PSEUDO_ATTR[ps]);
        el.removeAttribute(DATA_ATTR);
        applied.delete(el);
    }
}

let observer: MutationObserver | null = null;
let pending = new Set<Element>();
let raf = 0;

function flush() {
    raf = 0;
    const roots = [...pending];
    pending = new Set();
    syncStyle();
    remapTree(...roots);
}

function onMutations(muts: MutationRecord[]) {
    for (const m of muts) {
        const t = m.target as Element;
        if (m.type === 'childList') {
            m.addedNodes.forEach(n => {
                if (!(n instanceof Element)) return;
                if (n.closest(DOM_ROOT)) pending.add(n);
                else n.querySelectorAll(DOM_ROOT).forEach(x => pending.add(x));
            });
        } else if (t.closest?.(DOM_ROOT)) {
            // our own inline-style writes land here too; remapTree skips them (value already in `applied`)
            pending.add(t);
        }
    }
    if (pending.size && !raf) raf = requestAnimationFrame(flush);
}

/* ------------------------------------------------------------- stylesheet */

// A soft dark halo keeps light text readable wherever it crosses the lighter parts
// of the canvas bands (temperature curve, rain). Data cells (inline background) keep
// their dark text and get no halo.
const STYLE_ID = 'forecast-dark-style';
const PANEL: [number, number, number] = [18, 20, 24]; // Compare panel, darker than the cards
const styleCss = (panel = `rgb(${liftRgb(PANEL).join(', ')})`) => `
body.forecast-dark ${SCOPE} .forecast-table__table td:not([data-fd-data]),
body.forecast-dark ${SCOPE} .legend-left {
    text-shadow: 0 0 2px rgba(10, 12, 16, 0.95), 0 0 6px rgba(10, 12, 16, 0.7);
}
body.forecast-dark ${SCOPE} .forecast-table__table {
    font-variant-numeric: tabular-nums;
}
/* data colour scales (wind, gusts…) at full strength shout on a dark page */
body.forecast-dark ${SCOPE} [data-fd-data] {
    filter: saturate(0.8) brightness(0.86);
}
/* Compare: a darker panel, so the cards read as raised surfaces, not holes
   (the variable also feeds the cards' rounded-corner pseudo-elements) */
body.forecast-dark #plugin-multimodel {
    --color-background-primary: ${panel};
}
body.forecast-dark #plugin-multimodel .plugin__content {
    background-color: ${panel} !important;
}
/* provider logos: one quiet monochrome tone instead of grey text next to grey discs */
body.forecast-dark #plugin-multimodel .model-box a img {
    filter: brightness(0) invert(1);
    opacity: 0.4;
}`;

/**
 * Hover/focus/active colours only exist while the pointer is on an element, so the
 * DOM pass never sees them. Mirror every such rule from Windy's stylesheets with a
 * darkened copy, scoped to the forecast (e.g. `.metric-clickable:hover` light grey).
 */
const STATE_RE = /:(hover|focus|focus-visible|focus-within|active)\b/;
const STATE_PROPS: [string, Mode][] = [
    ['color', 'text'],
    ['background-color', 'fill'],
    ['border-top-color', 'fill'],
    ['border-right-color', 'fill'],
    ['border-bottom-color', 'fill'],
    ['border-left-color', 'fill'],
];

function stateRulesCss(): string {
    const out: string[] = [];
    const walk = (rules: CSSRuleList) => {
        for (const rule of Array.from(rules)) {
            if ('cssRules' in rule && (rule as CSSGroupingRule).cssRules?.length) walk((rule as CSSGroupingRule).cssRules);
            if (!(rule instanceof CSSStyleRule) || !STATE_RE.test(rule.selectorText)) continue;
            const decls: string[] = [];
            for (const [prop, mode] of STATE_PROPS) {
                const v = rule.style.getPropertyValue(prop);
                const mapped = v && mapCss(v, mode);
                if (mapped && mapped !== v) decls.push(`${prop}: ${mapped} !important`);
            }
            if (decls.length) {
                out.push(`body.forecast-dark :is(${rule.selectorText}):is(${SCOPE} *) { ${decls.join('; ')} }`);
            }
        }
    };
    for (const sheet of Array.from(document.styleSheets)) {
        if (sheet.ownerNode instanceof Element && sheet.ownerNode.id === STYLE_ID) continue;
        try {
            walk(sheet.cssRules);
        } catch {
            /* cross-origin stylesheet: not readable */
        }
    }
    return out.join('\n');
}

let sheetsSeen = -1;
/** (Re)builds our stylesheet when Windy has loaded more CSS (plugins load theirs lazily). */
function syncStyle() {
    if (!enabled || document.styleSheets.length === sheetsSeen) return;
    let el = document.getElementById(STYLE_ID);
    if (!el) {
        el = document.createElement('style');
        el.id = STYLE_ID;
        document.head.appendChild(el);
    }
    el.textContent = styleCss() + '\n' + stateRulesCss() + pseudoCss;
    sheetsSeen = document.styleSheets.length;
}

function injectStyle(on: boolean) {
    if (on) syncStyle();
    else {
        document.getElementById(STYLE_ID)?.remove();
        sheetsSeen = -1;
    }
}

/* --------------------------------------------------------------------- API */

/**
 * The forecast canvas ignores resize/store pokes; the only reliable repaint is
 * switching the view (Basic/Meteogram/…) away and back.
 */
function redrawForecast() {
    const cur =
        document.querySelector<HTMLElement>('#plugin-detail .detail-box-desktop .switch__item.selected') ??
        document.querySelector<HTMLElement>('#plugin-detail .switch__item.selected');
    const other = Array.from(cur?.parentElement?.querySelectorAll<HTMLElement>('.switch__item') ?? []).find(
        e => e !== cur,
    );
    if (!cur || !other) return;
    other.click();
    requestAnimationFrame(() => cur.click());
}

export function setDarkForecast(on: boolean) {
    if (on === enabled) return;
    enabled = on;
    document.body.classList.toggle('forecast-dark', on);
    injectStyle(on);
    const mains = Array.from(document.querySelectorAll(DOM_ROOT));
    if (on) {
        // a previously loaded copy of this module (plugin reload) hands over to us
        const prevOff = G.__forecastDark!.off;
        G.__forecastDark!.off = turnOff;
        if (prevOff && prevOff !== turnOff) prevOff();
        patchCanvas();
        if (mains.length) remapTree(...mains);
        observer = new MutationObserver(onMutations);
        observer.observe(document.body, {
            subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'class'],
        });
    } else {
        observer?.disconnect();
        observer = null;
        mains.forEach(unmapTree);
    }
    redrawForecast();
}

const turnOff = () => setDarkForecast(false);

/** Forget everything mapped with the previous darkness, so it is recomputed with the new one. */
function resetMapped() {
    cssCache.clear();
    pixelCache.clear();
    haloCache.clear();
    imageCache = new WeakMap();
    pseudoRules.clear();
    pseudoCss = '';
    sheetsSeen = -1;
}

/**
 * Colour as the dark theme would draw it at the given darkness, without touching the live
 * state or caches. Used by the panel preview while the slider moves.
 */
export function previewColor(css: string, mode: Mode, darkness: number): string {
    const p = parse(css);
    if (!p) {
        return css;
    }
    const saved = lift;
    lift = (1 - Math.min(100, Math.max(0, darkness)) / 100) * MAX_LIFT;
    const [r, g, b] = mapRgb(p[0], p[1], p[2], mode);
    lift = saved;
    return `rgb(${r}, ${g}, ${b})`;
}

/** @param darkness 0 (softest) … 100 (deepest, default) */
export function setDarkness(darkness: number) {
    const next = (1 - Math.min(100, Math.max(0, darkness)) / 100) * MAX_LIFT;
    if (next === lift) {
        return;
    }
    lift = next;
    resetMapped();
    if (!enabled) {
        return;
    }
    const mains = Array.from(document.querySelectorAll(DOM_ROOT));
    mains.forEach(unmapTree);
    syncStyle();
    if (mains.length) {
        remapTree(...mains);
    }
    redrawForecast();
}

export const isDarkForecast = () => enabled;

/* ------------------------------------------------------------- persistence */

const KEY = 'windy-plugin-darkmode-forecast:on';
const DARKNESS_KEY = 'windy-plugin-darkmode-forecast:darkness';

export const savedPreference = () => localStorage.getItem(KEY) !== '0';

export function savedDarkness(): number {
    const v = Number(localStorage.getItem(DARKNESS_KEY));
    return localStorage.getItem(DARKNESS_KEY) !== null && Number.isFinite(v) ? v : 100;
}

export function saveDarkness(darkness: number) {
    localStorage.setItem(DARKNESS_KEY, String(darkness));
    setDarkness(darkness);
}

export function saveAndApply(on: boolean) {
    localStorage.setItem(KEY, on ? '1' : '0');
    setDarkForecast(on);
}

// Apply as soon as the plugin code loads (also takes over from an older copy after a reload).
setDarkness(savedDarkness());
setDarkForecast(savedPreference());
