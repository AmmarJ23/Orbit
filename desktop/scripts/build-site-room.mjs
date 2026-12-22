// Builds the website's control room from the app's own code, so the site shows the real thing.
// Run `npm run build:site-room` after a change to src/control-room.js or the files it imports, and
// commit site/control-room.js: the site itself has no build step.
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const desktop = fileURLToPath(new URL('..', import.meta.url));
await build({
  root: desktop,
  configFile: false,
  publicDir: false,
  build: {
    outDir: fileURLToPath(new URL('../../site', import.meta.url)),
    emptyOutDir: false,
    target: 'es2022',
    lib: { entry: 'src/control-room.js', formats: ['es'], fileName: () => 'control-room.js' },
    minify: true,
    rolldownOptions: {
      external: ['three'], // The page already loads it.
      output: { banner: '// Generated from desktop/src/control-room.js by desktop/scripts/build-site-room.mjs. Do not edit.' },
    },
  },
});
