// Compile a JSON-only political world into standard static engine inputs.
// Scripts are generated here so the published atlas also works from file://.
import { lstat, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const escape = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
function link(url) {
  if (typeof url !== 'string' || !/^(?:https?:\/\/|sources\.html(?:#[-\w]+)?$)/i.test(url))
    throw new Error('Expected an HTTP(S) or local sources.html link in politics data.');
  return escape(url);
}
function paragraph(text) {
  const pattern = /\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\(([^)]+)\)/g;
  let html = '', start = 0;
  for (const match of text.matchAll(pattern)) {
    const [full,bold,em,label,url] = match;
    html += escape(text.slice(start,match.index));
    html += bold ? '<b>'+escape(bold)+'</b>' : em ? '<em>'+escape(em)+'</em>' :
      '<a href="'+link(url)+'" target="_blank" rel="noopener">'+escape(label)+'</a>';
    start = match.index+full.length;
  }
  return '<p>'+html+escape(text.slice(start))+'</p>';
}

async function json(world,name) {
  if (typeof name !== 'string' || !/^[\w-]+\.json$/.test(name) ||
      !(await lstat(join(world,name))).isFile()) throw new Error('Expected a local JSON file: '+name);
  return JSON.parse(await readFile(join(world,name),'utf8'));
}

function checkLinks(value, ids) {
  if (!value || typeof value !== 'object') return;
  for (const [key,v] of Object.entries(value)) {
    if (key === 'url' || key === 'sourceUrl') {
      link(v);
      if (v.startsWith('sources.html') && (!ids.size || (v.includes('#') && !ids.has(v.split('#')[1]))))
        throw new Error('Missing local source: '+v);
    } else if (typeof v === 'object') checkLinks(v, ids);
  }
}

// JSON.parse preserves quoted keys, including names with special characters.
const literal = data => 'JSON.parse('+JSON.stringify(JSON.stringify(data))+')';
export async function readPoliticsInputs(world, manifest) {
  if (manifest.scripts || manifest.extensions.length !== 1)
    throw new Error('A JSON politics world must use only the politics extension and no authored scripts.');
  const { page = {}, categories, politics, ...display } = await json(world, manifest.config);
  const { rules, ...data } = await json(world, manifest.data);
  const directory = manifest.members ? await json(world, manifest.members) : {};
  if (!rules || !categories || !politics) throw new Error('Expected data.rules, config.categories and config.politics.');
  const ids = new Set();
  const sources = (page.sources ?? []).map(({id,title,paragraphs}) => {
    if (!/^[-\w]+$/.test(id) || ids.has(id)) throw new Error('Invalid or duplicate local source id: '+id);
    ids.add(id);
    return '<section id="'+id+'"><h2>'+escape(title)+'</h2>'+paragraphs.map(paragraph).join('')+'</section>';
  });
  checkLinks(data,ids);
  checkLinks(directory,ids);
  const title = escape(page.title ?? display.title);
  const head = ['<title>'+title+'</title>','<meta name="theme-color" content="#091522">'];
  if (page.description) head.push('<meta name="description" content="'+escape(page.description)+'">');
  if (page.canonical) head.push('<link rel="canonical" href="'+link(page.canonical)+'">');
  let brand = '';
  if (page.icon) {
    if (!/^data:image\/(?:svg\+xml|png|webp);base64,[a-zA-Z0-9+/]+=*$/.test(page.icon))
      throw new Error('Use a base64 SVG, PNG or WebP data URL for page.icon.');
    head.push('<link rel="icon" href="'+page.icon+'">');
    brand = '<img src="'+page.icon+'" class="brand-mark" alt="">';
  }
  const guide = (page.guide ?? []).map(({heading,paragraphs}) =>
    '<h3>'+escape(heading)+'</h3>'+paragraphs.map(paragraph).join('')).join('\n');
  const fragments = { head:head.join('\n'),brand,guide:'<section id="scope" class="sources" v-pre>'+guide+'</section>' };
  const theme = await Promise.all(['../example/theme.css','../extensions/politics/theme.css']
    .map(path => readFile(new URL(path,import.meta.url),'utf8')));
  const assets = [{name:'theme.css',code:theme.join('\n')}];
  if (sources.length) assets.push({name:'sources.html',code:
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
    '<title>'+title+' · Sources</title><style>body{background:#091522;color:#e3efff;font:1rem/1.6 system-ui;margin:3rem auto;max-width:44rem;padding:0 2rem}a{color:#99d9ff}section:target{border-left:3px solid #ffc978;padding-left:1rem}</style>'+
    '<main><a href="./">← '+title+'</a><h1>Sources</h1>'+sources.join('\n')+'</main></html>'});
  const scripts = [];
  function script(name,code) {
    scripts.push(name);
    assets.push({name,code:code+'\n'});
  }
  script('data.js','window.AtlasWorld = '+literal(data)+';\nwindow.AtlasRules = {categories:'+
    literal(categories)+',definitions:new Map(Object.entries('+literal(rules)+'))};');
  if (manifest.members) script('members.js','window.AtlasWorld.politics = {directory:'+literal(directory)+'};');
  script('world.js','Object.assign(window.AtlasWorld,'+literal(display)+');\n'+
    'window.AtlasWorld.politics = {...'+literal(politics)+',...window.AtlasWorld.politics};');
  return {fragments,assets,scripts};
}
