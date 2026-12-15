import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      {
        name: 'copy-static-spa-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          if (!fs.existsSync(distDir)) {
            return;
          }
          for (const folder of ['css', 'js', 'images']) {
            const srcDir = path.resolve(__dirname, folder);
            const destDir = path.resolve(distDir, folder);
            if (fs.existsSync(srcDir)) {
              fs.cpSync(srcDir, destDir, {recursive: true, force: true});
            }
          }
          const nojekyll = path.resolve(__dirname, '.nojekyll');
          if (fs.existsSync(nojekyll)) {
            fs.copyFileSync(nojekyll, path.resolve(distDir, '.nojekyll'));
          }
        },
      },
    ],
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
