import { execFileSync } from 'node:child_process';
import { mkdir, readFile, copyFile, writeFile } from 'node:fs/promises';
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
const packageGuide = release ? `<h3>Install it in an existing project</h3>
        <p>Keep your world in your own repository and install the released engine as a build dependency.</p>
        <pre tabindex="0" aria-label="Shell commands to install and use the CLI"><code>npm install --save-dev ${repo}/releases/download/${release}/saga-atlas-engine-${release.slice(1)}.tgz
npx saga-atlas ./world ./dist</code></pre>
        <p>Commit the lockfile and run <code>npm ci</code> before the build in your publishing workflow.</p>` : '';
const template = await readFile(join(root, 'site/index.html'), 'utf8');
await mkdir(output, { recursive: true });
await writeFile(join(output, 'index.html'), template
  .replace('@@RELEASE_LINK@@', releaseLink)
  .replace('@@PACKAGE_GUIDE@@', packageGuide)
  .replace('@@CLONE_REF@@', release ? `--branch ${release} --depth 1 ` : ''));
await copyFile(join(root, 'site/style.css'), join(output, 'style.css'));
execFileSync(process.execPath, [join(root, 'build.mjs'), join(root, 'example'), join(output, 'lantern-coast')], { stdio: 'inherit' });
