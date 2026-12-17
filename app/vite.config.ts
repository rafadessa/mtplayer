import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

// Junta o JS e o CSS dentro do index.html, como um script comum (sem módulos).
// As TVs carregam o app de file:// ou de um esquema próprio (app://), onde um
// script externo do tipo módulo pode ser bloqueado pelo navegador.
function inlineBundle(): Plugin {
  const escapeRe = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  return {
    name: 'inline-bundle',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const htmlFile = Object.values(bundle).find((file) => file.fileName === 'index.html');
      if (!htmlFile || htmlFile.type !== 'asset') return this.error('inline-bundle: index.html não encontrado.');

      let html = String(htmlFile.source);
      const scripts: string[] = [];

      for (const [name, file] of Object.entries(bundle)) {
        if (file.type === 'chunk') {
          const tag = new RegExp(`<script[^>]*src="[^"]*${escapeRe(file.fileName)}"[^>]*></script>`);
          if (!tag.test(html)) this.error(`inline-bundle: tag de ${file.fileName} não encontrada no index.html.`);
          // "</script" e "<!--" encerrariam ou confundiriam o script dentro do HTML.
          if (/<\/script|<!--/i.test(file.code)) this.error(`inline-bundle: ${file.fileName} contém uma sequência que não pode ser embutida.`);
          scripts.push(`<script>${file.code}</script>`);
          html = html.replace(tag, '');
          delete bundle[name];
        } else if (name.endsWith('.css')) {
          const tag = new RegExp(`<link[^>]*href="[^"]*${escapeRe(file.fileName)}"[^>]*>`);
          if (!tag.test(html)) this.error(`inline-bundle: tag de ${file.fileName} não encontrada no index.html.`);
          html = html.replace(tag, () => `<style>${String(file.source).replace(/<\/style/gi, '<\\/style')}</style>`);
          delete bundle[name];
        }
      }

      // O script comum roda na hora: precisa vir depois do <div id="root">.
      if (!/<\/body>/i.test(html)) this.error('inline-bundle: </body> não encontrado no index.html.');
      htmlFile.source = html.replace(/<\/body>/i, () => `${scripts.join('\n')}\n</body>`);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), inlineBundle()],
  server: {
    port: 5174,
    proxy: { '/api': 'http://localhost:4000' },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // TVs de 2017 e 2018 usam Chromium 53 a 56: a compilação rebaixa a sintaxe para eles.
    target: ['chrome56', 'safari11'],
    cssTarget: 'chrome56',
    // 'iife' gera um script comum, sem módulos (a TV carrega de file:// ou app://).
    rolldownOptions: {
      output: { format: 'iife' },
    },
    // O hls.js entra no pacote; o aviso de tamanho não se aplica.
    chunkSizeWarningLimit: 1500,
  },
});
