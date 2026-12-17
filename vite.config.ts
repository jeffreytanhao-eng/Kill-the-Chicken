import { defineConfig } from 'vite';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

/** 把 NodeNext 风格的 './x.js' 导入解析到同目录的 './x.ts'。 */
function resolveTsFromJs() {
  return {
    name: 'resolve-ts-from-js',
    enforce: 'pre' as const,
    resolveId(source: string, importer?: string) {
      if (!importer || !source.startsWith('.') || !source.endsWith('.js')) return null;
      const candidate = path.resolve(path.dirname(importer), `${source.slice(0, -3)}.ts`);
      return existsSync(candidate) ? candidate : null;
    },
  };
}

/** 端外网页从 assets/ 运行时加载模型，内联 base64 模块替换为空串以减小体积。 */
function stubInlineAssets() {
  return {
    name: 'stub-inline-assets',
    load(id: string) {
      if (id.replace(/\\/g, '/').endsWith('/web/game/characters.ts')) {
        return "export const SKELETON_WARRIOR = '';\nexport const SKELETON_ROGUE = '';\nexport const ROOSTER = '';\n";
      }
      return null;
    },
  };
}

/** TRAE 端内构建会注入入口脚本；端外网页在这里替换成真实的模块引用。 */
function injectWebEntry() {
  return {
    name: 'inject-web-entry',
    transformIndexHtml: {
      order: 'pre' as const,
      handler(html: string) {
        return html.replace('<!-- TRAE_PAGE_ENTRY -->', '<script type="module" src="./main.ts"></script>');
      },
    },
  };
}

export default defineConfig({
  root: path.join(projectRoot, 'web'),
  base: './',
  publicDir: path.join(projectRoot, 'web-public'),
  define: { __STANDALONE__: 'true' },
  build: {
    outDir: path.join(projectRoot, 'site'),
    emptyOutDir: true,
    target: 'es2020',
    assetsInlineLimit: 0,
  },
  plugins: [resolveTsFromJs(), stubInlineAssets(), injectWebEntry()],
});
