import { readFileSync } from 'node:fs';

// Data worlds inherit the same full palette as the script-based starter.
const base = readFileSync(new URL('../example/theme.css', import.meta.url), 'utf8');
const escape = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function url(text) {
  const target = new URL(text);
  if (!['https:', 'http:'].includes(target.protocol)) throw new Error('Expected HTTP or HTTPS link');
  return escape(target.href);
}

function picture(svg) {
  if (!svg) return '';
  // Only render artwork as an image. Never paste SVG into the Vue template.
  if (typeof svg !== 'string' || !/^<svg\b/.test(svg.trim()) || !svg.trim().endsWith('</svg>')) {
    throw new Error('Expected SVG artwork');
  }
  return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}

function color(value) {
  if (typeof value !== 'string' || !/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(value)) {
    throw new Error('Expected a hex color in the theme');
  }
  return value;
}

export function appearance(config) {
  const { title, description, canonical, colors = {}, guide = [] } = config;
  const logo = picture(config.emblem);
  const backdrop = picture(config.backdrop);
  const head = [
    '<title>' + escape(title) + '</title>',
    description && '<meta name="description" content="' + escape(description) + '">',
    canonical && '<link rel="canonical" href="' + url(canonical) + '">',
    colors.background && '<meta name="theme-color" content="' + color(colors.background) + '">',
    config.webApp && '<link rel="manifest" href="manifest.webmanifest">',
    config.webApp && '<meta name="mobile-web-app-capable" content="yes">',
    config.webApp && '<meta name="apple-mobile-web-app-capable" content="yes">',
    config.webApp && '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
    config.touchIcon && '<link rel="apple-touch-icon" href="' + escape(config.touchIcon) + '">',
    logo && '<link rel="icon" type="image/svg+xml" href="' + logo + '">'
  ].filter(Boolean).join('\n  ');
  const brand = logo ? '<img class="brand-mark" alt="" src="' + logo + '">' : '';
  const content = guide.map(({ heading, paragraphs = [], links = [] }) => [
    heading && '<h3>' + escape(heading) + '</h3>',
    ...paragraphs.map(p => '<p>' + escape(p) + '</p>'),
    links.length && '<div class="sources">' + links.map(({label, href}) =>
      '<a href="' + url(href) + '" target="_blank" rel="noopener">' + escape(label) + '</a>'
    ).join('\n') + '</div>'
  ].filter(Boolean).join('\n')).join('\n');
  const variables = Object.entries(colors).map(([name,value]) => {
    if (!/^(?:text|muted|accent|highlight|surface|background|shade-\d\d)$/.test(name)) {
      throw new Error('Unknown palette key: ' + name);
    }
    return '  --palette-' + name + ': ' + color(value) + ';';
  });
  const theme = [
    base, ':root {', ...variables, '}',
    colors.background && '.universe-shell { background:radial-gradient(ellipse at 50% 43%,var(--palette-surface),var(--palette-background) 85%) }',
    backdrop && '.universe-shell::before { content:"";position:absolute;inset:0;pointer-events:none;opacity:.22;background:url("' +
      backdrop + '") 57% 46% / max(87vmin,640px) auto no-repeat }'
  ].filter(Boolean).join('\n');
  return { fragments: { head, brand, guide: content ? '<div v-pre>' + content + '</div>' : '' }, theme };
}
