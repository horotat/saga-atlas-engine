import { execFileSync } from 'node:child_process';
import { cp, mkdir, readdir, readFile, copyFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const output = resolve(process.argv[2] || join(root, 'dist', 'homepage'));
const release = process.env.LATEST_RELEASE || '';
if (release && !/^v\d+\.\d+\.\d+$/.test(release)) {
  throw new Error('Expected the latest stable release tag in vMAJOR.MINOR.PATCH format.');
}

const repo = 'https://github.com/horotat/saga-atlas-engine';
const releaseLink = release
  ? `<a href="${repo}/releases/tag/${release}">Current release · ${release}</a>`
  : `<a href="${repo}/releases">GitHub releases</a>`;

function escapeHtml(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function codeBlock(label, text, isPrompt = false) {
  const content = escapeHtml(text);
  const rendered = isPrompt ? content : content.replace(/^([\w-]+)/gm, '<span class="command">$1</span>');
  return `<div class="snippet${isPrompt ? ' prompt' : ''}">
    <div class="snippet-head">
      <span class="snippet-kind"><span aria-hidden="true">${isPrompt ? 'Aa' : '&gt;_'}</span>${isPrompt ? 'Prompt' : 'Shell'}</span>
      <button type="button" class="copy" aria-label="Copy ${label}" hidden><svg aria-hidden="true" focusable="false" viewBox="0 0 20 20"><rect x="7" y="7" width="9" height="10" rx="2"/><path d="M12 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v7a1 1 0 0 0 1 1h1"/></svg><span>Copy</span></button>
    </div>
    <pre tabindex="0" aria-label="${label}"><code>${rendered}</code></pre>
    <span class="copy-status" role="status"></span>
  </div>`;
}

const clone = `git clone ${release ? `--branch ${release} --depth 1 ` : ''}${repo}.git`;
const exampleBlock = codeBlock('example commands', [clone, 'cd saga-atlas-engine', 'node build.mjs'].join('\n'));
const worldBlock = codeBlock('world build commands', 'cp -R example my-world\nnode build.mjs my-world my-atlas');
const prompt = [
  'Help me build a Saga Atlas for [story title or source]. Use the atlas-building skill at https://atlas.app.ali.mk/skills/build-saga-atlas/SKILL.md.',
  'Ask which edition and spoilers to cover. Research the characters, groups and relationships, cite the story moments behind them, and build a local preview. Include the engine creator’s credit. I’ll tell you if I want to publish it.'
].join('\n\n');
const packageGuide = release ? `<h3>Install it in an existing project</h3>
        <p>From a project with a <code>world/</code> folder, install the released engine as a build dependency.</p>
        ${codeBlock('package install and build commands', `npm install --save-dev ${repo}/releases/download/${release}/saga-atlas-engine-${release.slice(1)}.tgz\nnpx saga-atlas ./world ./dist`)}
        <p>Commit the lockfile and run <code>npm ci</code> before the build in your publishing workflow.</p>` : '';
const template = await readFile(join(root, 'site/index.html'), 'utf8');
await mkdir(output, { recursive: true });
await writeFile(join(output, 'index.html'), template
  .replace('@@RELEASE_LINK@@', releaseLink)
  .replace('@@PACKAGE_GUIDE@@', packageGuide)
  .replace('@@EXAMPLE_BLOCK@@', exampleBlock)
  .replace('@@WORLD_BLOCK@@', worldBlock)
  .replace('@@READER_BLOCK@@', codeBlock('Reader starter', 'node bin/saga-atlas.mjs init --reader novels'))
  .replace('@@POLITICS_BLOCK@@', codeBlock('Politics starter', 'node bin/saga-atlas.mjs init --politics assembly'))
  .replace('@@PROMPT_BLOCK@@', codeBlock('atlas starter prompt', prompt, true)));
await copyFile(join(root, 'src/saga-atlas-engine.svg'), join(output, 'saga-atlas-engine.svg'));
await copyFile(join(root, 'site/style.css'), join(output, 'style.css'));
await copyFile(join(root, 'site/homepage.js'), join(output, 'homepage.js'));
const skills = join(output, 'skills');
const publishedSkill = join(skills, 'build-saga-atlas');
const sourceSkill = join(root, 'skills/build-saga-atlas');
await cp(sourceSkill, publishedSkill, {recursive: true});
await copyFile(join(root, 'LICENSE'), join(publishedSkill, 'LICENSE'));
const skillFiles = ['LICENSE', ...await readdir(sourceSkill, {recursive: true})];
const archive = execFileSync('zip', ['-q', '-X', '-', ...skillFiles.map(name => join('build-saga-atlas', name))], {cwd: skills});
await writeFile(join(output, 'build-saga-atlas.zip'), archive);
execFileSync(process.execPath, [join(root, 'build.mjs'), join(root, 'example'), join(output, 'lantern-coast')], { stdio: 'inherit' });

// Publish the same data-only starter worlds that ship in the CLI archive.
for (const id of ['reader', 'politics']) {
  execFileSync(process.execPath, [join(root, 'build.mjs'), join(root, 'extensions', id, 'example'), join(output, id)], {stdio: 'inherit'});
}
