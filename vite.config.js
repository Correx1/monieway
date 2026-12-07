import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { resolve, relative } from 'node:path';
import { readdirSync, statSync } from 'node:fs';

function collectHtmlInputs(rootDir) {
  const inputs = {};
  const allowedRoots = new Set(['admin', 'agent', 'customer', 'q', 'dev']);

  for (const entry of readdirSync(rootDir)) {
    if (!entry.endsWith('.html')) continue;
    const fullPath = resolve(rootDir, entry);
    if (!statSync(fullPath).isFile()) continue;
    const key = entry === 'index.html' ? 'main' : entry.replace(/\.html$/, '');
    inputs[key] = fullPath;
  }

  for (const dirName of allowedRoots) {
    const dirPath = resolve(rootDir, dirName);
    try {
      if (!statSync(dirPath).isDirectory()) continue;
    } catch {
      continue;
    }

    const walk = (currentDir) => {
      for (const entry of readdirSync(currentDir)) {
        const fullPath = resolve(currentDir, entry);
        const stat = statSync(fullPath);
        if (stat.isDirectory()) {
          walk(fullPath);
        } else if (entry.endsWith('.html')) {
          const key = relative(rootDir, fullPath)
            .replace(/\\/g, '/')
            .replace(/\.html$/, '');
          inputs[key] = fullPath;
        }
      }
    };

    walk(dirPath);
  }

  return inputs;
}

function qrGateRewritePlugin() {
  return {
    name: 'monieway-qr-gate-rewrite',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url && /^\/q\/[^/.?#]+(\?.*)?$/.test(req.url)) {
          const queryIdx = req.url.indexOf('?');
          const qs = queryIdx >= 0 ? req.url.slice(queryIdx) : '';
          req.url = `/q/index.html${qs}`;
        }
        next();
      });
    }
  };
}

export default defineConfig({
  plugins: [tailwindcss(), qrGateRewritePlugin()],
  build: {
    rollupOptions: {
      input: collectHtmlInputs(import.meta.dirname)
    }
  }
});
