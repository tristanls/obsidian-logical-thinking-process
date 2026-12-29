/** Builds the plugin into `dist`: npm run build */
import { cp, readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const MAKES_SCRIPT = /\b[\w$]+\.createElement\((["'`])script\1\)/g;

/**
 * React can load scripts from elsewhere for a page that asks for it. The plugin never does, and Obsidian's review rejects
 * code that is able to, so what would make the script throws instead.
 */
const withoutScripts = {
  name: 'without-scripts',
  setup({ onLoad }) {
    onLoad({ filter: /react-dom-client\.production\.js$/ }, async ({ path }) => ({
      contents: (await readFile(path, 'utf8')).replace(MAKES_SCRIPT, '(() => { throw new Error("The plugin loads no scripts."); })()'),
    }));
  },
};

const { metafile } = await build({
  entryPoints: ['src/main.ts', 'src/styles.css'],
  bundle: true,
  external: ['obsidian'],
  format: 'cjs',
  target: 'es2022',
  jsx: 'automatic',
  loader: { '.woff2': 'dataurl' },
  define: { 'process.env.NODE_ENV': '"production"' },
  minify: true,
  outdir: 'dist',
  plugins: [withoutScripts],
  logLevel: 'info',
  metafile: true,
});
for (const file of Object.keys(metafile.outputs)) {
  if ((await readFile(file, 'utf8')).match(MAKES_SCRIPT)) throw new Error(`${file} can still make a script, which Obsidian's review rejects.`);
}
await cp('manifest.json', 'dist/manifest.json');
