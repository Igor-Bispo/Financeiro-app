import { defineConfig } from 'vite';
import { resolve } from 'path';
import viteCompression from 'vite-plugin-compression';
import { copyFileSync, existsSync, readFileSync, writeFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { SERVO_ICON_FILES } from './scripts/servo-icons.mjs';


// Favicon PNG 16/32 (escudo ST): completam o conjunto 16/32/48/180/192/512
// para o Google trocar o globo genérico pelo escudo no recrawl.
const SERVO_FAVICON_EXTRA = {
  'icon-16.png': 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAB/ElEQVR42nWSPWhTURiG3+/ce3NvbqP5aUE6GBp/cRGLUhwFHQTppIuLLQiKg8TBrg51UURwcXBx0UUHVxFpkTp0EMUqSjAxqTXaVGma2Ca36bnn+xxibWLtu573+Yb3PKSS+/CfEABANj+o7pqCskAQCSEhICAF6urYXVfXGtAtimy3/DgDopvQvyCAE9sEkBIRO3PUOjQsXsxuVU2+wqFPfk9Ym+HyS5IQYv4CJCZEPKOPXNdv7mB2qlX/AWggBn8vRm+pki8vHpPvg7kNiLIss1w7vvbo7KXB0D2hHJeF67XqtuDbzcqrOT9FbNpLKABEZDTv6HPu3zgfqOj812JlLr9aW7h8cSS9/7Aplqj4DhEPwhsrESFsBQs/64l4Ip3ZtbTSupK99jGXH799t6wHrDAU4XbTomgvALKdZq0+OfHcc5357+Wxq9llLZn+3plK+NkdorcPhIggHSuxIcc5Nzqye2CnblS/lGaLhcLE08VpnEH+mWksIpoAMwBq/7SIiAmHDu5J9fWr9LHC1MNP76e9k/dWrZSavCBuEqyJ0AGwEREEAfQSDmRx6rT1IWcCT70eYxUBKQIT0QYAZgErZYNAKxUMDnPTk9wT+EmQDTFE1HaEuuUTgKAsNGqwBG4CIgCvu/ivS+uSskFPHAL8mZK2kq8jzNgivwGgsOSUrMem7QAAAABJRU5ErkJggg==',
  'favicon-16x16.png': 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAB/ElEQVR42nWSPWhTURiG3+/ce3NvbqP5aUE6GBp/cRGLUhwFHQTppIuLLQiKg8TBrg51UURwcXBx0UUHVxFpkTp0EMUqSjAxqTXaVGma2Ca36bnn+xxibWLtu573+Yb3PKSS+/CfEABANj+o7pqCskAQCSEhICAF6urYXVfXGtAtimy3/DgDopvQvyCAE9sEkBIRO3PUOjQsXsxuVU2+wqFPfk9Ym+HyS5IQYv4CJCZEPKOPXNdv7mB2qlX/AWggBn8vRm+pki8vHpPvg7kNiLIss1w7vvbo7KXB0D2hHJeF67XqtuDbzcqrOT9FbNpLKABEZDTv6HPu3zgfqOj812JlLr9aW7h8cSS9/7Aplqj4DhEPwhsrESFsBQs/64l4Ip3ZtbTSupK99jGXH799t6wHrDAU4XbTomgvALKdZq0+OfHcc5357+Wxq9llLZn+3plK+NkdorcPhIggHSuxIcc5Nzqye2CnblS/lGaLhcLE08VpnEH+mWksIpoAMwBq/7SIiAmHDu5J9fWr9LHC1MNP76e9k/dWrZSavCBuEqyJ0AGwEREEAfQSDmRx6rT1IWcCT70eYxUBKQIT0QYAZgErZYNAKxUMDnPTk9wT+EmQDTFE1HaEuuUTgKAsNGqwBG4CIgCvu/ivS+uSskFPHAL8mZK2kq8jzNgivwGgsOSUrMem7QAAAABJRU5ErkJggg==',
  'icon-32.png': 'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAE8klEQVR42uVWbWiWZRS+zrmf5/3edG5lm85N59dcqSsy0TLSIOhDQ1Ep+zAMMcLSIMIIBKEfWmREmkFFZRBZmmTI/iwpESL6IblSN/Njc3Mfbmvr/X6e+5x+vFtuuk0M96vz6+F57udc93XOdV/3IS6YjtEMxijHqAM4N7KYQIDmnvXmAVCOpaqKCjiXmghg9AHqfwIgBjGsBy8JKLHrOAHjGg9GxJL6EE9FFEwcABNUoEMwc4aoA0iZ4XtkkxQbx0XVPHaaxCYiOi44ztVzlzOdfzOS5HUj26bpFk00i+fBjRABaqEyAgApGSUmKI+vMFWPSeViO77MNz7FL1F3YzzeqpnL4KgfnYHQbRSIkcMsjaa1Vs4fU/EAIvgDMWjwOWA1jlqf8op51T4tLKJEOzfs1/oaNNWht1OzaRDgODBRREtQeKdOWioVS7mc+MzHdt92hGPw06R22BIpiMQHAnCK8MvX9uA6q2kgAjcGtwguQxWShZdCZz06j6P+ExxfiJ3fCk+Glev0QHOyUGETssc+c0/vnHLHXIQLQQSFSE6oyqSkCvVVfPIzrQ3H4x0XWcLCQ+jpmiaLmEDUtp2cN8HfVfP55IppDBATAaogAgAmFu2Lgvzw6jUb9vVknJCxej2ZEgCCWInGgh/seXdO1dSe3pTn+4Y5l1tEVQWA6zjM7Pk2lfGSWZ+sUHszILkcIzEgJkkkps+uLi+d0NTcsXz56tMn/3CCYRElolg04rqOn0nv/eLT+++bv+Odj3a991avFjh/dtneLg2GIT4NrtO1JVJAU/GedDrj+3b+wntLS8tNMEjQdNY78uPPqeYOqE2l04apK55ubrrkzrlb1u/FV6+j9QAiY0hHYqAiwuFwQ92JH2qPLH182fY3t0bCxvR//u3U+RVPbTz7+wliBkBOkCnPVCyyNkQtJ8kEIDKyivp8xpKz6eVNFy5cmFVVZRwnEHCZqbikZPbMyZs3rn1x7Qte1kv7Kp4nJiAzltH5em2rhxPFgBMwnFWoiFIkr7Oj7Y0tm/sdzQDZ5zds3vX+22UTihEIxuOJVEYSnS2oeECLJuHwNs2mNZpH4mOEHhCgqobZJpMrnl6zaMG8eDzuuK5hVutXVs6MxzMXGpuQTQQCwVN1dQe+r+FH90t7t574RoP5JBYKhdKwJVIASgSkU/fcNfeZJ1d1/9UbDIbYGCXyPe/s2XO7d3/IwWAmk93y6kvt5evMxOl6aIv2tlGsGNaDylVCvcqLoKpEJMnEg0sWVM+5PZXKGEPwEwykPa2pPXruXEsgv6AsP9NQuMI8tEMbavW7JxC6FVBAoEqDZTQIIHc4c2pFz2UgCfgITUXFKrgu6r9E8izll0KSWrWeF2zT7jN08GG1WbgxqFXNFUeIrrAwFC4c0ANVSE5PJhQx4bEcKmC/h0sW8uKtzpJn2Umgt5vnvobKV7S7gQ6v1FSHhgpI/NzvuQ4PCwAoVAkKYgULSHK0Gg8h2Wqrl8rKR5CaZRNTcPkojjyHZCui4yE2ZzE59kR0HYB+V+rfDjtwY2j6iU7VOLeU0cUu/XUPTu+EeBouhPhEBO1fDCUiDAC4qskKVajoICn0jxLJLuaARsZqsh3BMeAAIH0W/69XYlD2IVQ0eCShwVeRgVpYH04QKhiY+wanChr6pQrAcAL9Vy7d9MHril39n2bTUQf4B6+Of2vKbxfEAAAAAElFTkSuQmCC',
  'favicon-32x32.png': 'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAE8klEQVR42uVWbWiWZRS+zrmf5/3edG5lm85N59dcqSsy0TLSIOhDQ1Ep+zAMMcLSIMIIBKEfWmREmkFFZRBZmmTI/iwpESL6IblSN/Njc3Mfbmvr/X6e+5x+vFtuuk0M96vz6+F57udc93XOdV/3IS6YjtEMxijHqAM4N7KYQIDmnvXmAVCOpaqKCjiXmghg9AHqfwIgBjGsBy8JKLHrOAHjGg9GxJL6EE9FFEwcABNUoEMwc4aoA0iZ4XtkkxQbx0XVPHaaxCYiOi44ztVzlzOdfzOS5HUj26bpFk00i+fBjRABaqEyAgApGSUmKI+vMFWPSeViO77MNz7FL1F3YzzeqpnL4KgfnYHQbRSIkcMsjaa1Vs4fU/EAIvgDMWjwOWA1jlqf8op51T4tLKJEOzfs1/oaNNWht1OzaRDgODBRREtQeKdOWioVS7mc+MzHdt92hGPw06R22BIpiMQHAnCK8MvX9uA6q2kgAjcGtwguQxWShZdCZz06j6P+ExxfiJ3fCk+Glev0QHOyUGETssc+c0/vnHLHXIQLQQSFSE6oyqSkCvVVfPIzrQ3H4x0XWcLCQ+jpmiaLmEDUtp2cN8HfVfP55IppDBATAaogAgAmFu2Lgvzw6jUb9vVknJCxej2ZEgCCWInGgh/seXdO1dSe3pTn+4Y5l1tEVQWA6zjM7Pk2lfGSWZ+sUHszILkcIzEgJkkkps+uLi+d0NTcsXz56tMn/3CCYRElolg04rqOn0nv/eLT+++bv+Odj3a991avFjh/dtneLg2GIT4NrtO1JVJAU/GedDrj+3b+wntLS8tNMEjQdNY78uPPqeYOqE2l04apK55ubrrkzrlb1u/FV6+j9QAiY0hHYqAiwuFwQ92JH2qPLH182fY3t0bCxvR//u3U+RVPbTz7+wliBkBOkCnPVCyyNkQtJ8kEIDKyivp8xpKz6eVNFy5cmFVVZRwnEHCZqbikZPbMyZs3rn1x7Qte1kv7Kp4nJiAzltH5em2rhxPFgBMwnFWoiFIkr7Oj7Y0tm/sdzQDZ5zds3vX+22UTihEIxuOJVEYSnS2oeECLJuHwNs2mNZpH4mOEHhCgqobZJpMrnl6zaMG8eDzuuK5hVutXVs6MxzMXGpuQTQQCwVN1dQe+r+FH90t7t574RoP5JBYKhdKwJVIASgSkU/fcNfeZJ1d1/9UbDIbYGCXyPe/s2XO7d3/IwWAmk93y6kvt5evMxOl6aIv2tlGsGNaDylVCvcqLoKpEJMnEg0sWVM+5PZXKGEPwEwykPa2pPXruXEsgv6AsP9NQuMI8tEMbavW7JxC6FVBAoEqDZTQIIHc4c2pFz2UgCfgITUXFKrgu6r9E8izll0KSWrWeF2zT7jN08GG1WbgxqFXNFUeIrrAwFC4c0ANVSE5PJhQx4bEcKmC/h0sW8uKtzpJn2Umgt5vnvobKV7S7gQ6v1FSHhgpI/NzvuQ4PCwAoVAkKYgULSHK0Gg8h2Wqrl8rKR5CaZRNTcPkojjyHZCui4yE2ZzE59kR0HYB+V+rfDjtwY2j6iU7VOLeU0cUu/XUPTu+EeBouhPhEBO1fDCUiDAC4qskKVajoICn0jxLJLuaARsZqsh3BMeAAIH0W/69XYlD2IVQ0eCShwVeRgVpYH04QKhiY+wanChr6pQrAcAL9Vy7d9MHril39n2bTUQf4B6+Of2vKbxfEAAAAAElFTkSuQmCC',
};

// Plugin para copiar arquivos PWA e corrigir HTML
function copyPWAFiles() {
  return {
    name: 'copy-pwa-files',
    closeBundle() {
      const filesToCopy = [
        'public/service-worker.js',
        'public/manifest.json',
        'public/offline.html'
      ];
      
      filesToCopy.forEach(file => {
        const sourcePath = join(__dirname, file);
        const destPath = join(__dirname, 'dist', file.replace('public/', ''));
        
        if (existsSync(sourcePath)) {
          copyFileSync(sourcePath, destPath);
          console.log(`📱 PWA: Copiado ${file} para dist/`);
        } else {
          console.warn(`⚠️ PWA: Arquivo ${file} não encontrado`);
        }
      });

      // Ícone oficial (escudo ST): os PNGs nascem de texto embutido no build,
      // pois a publicação não transporta binário novo. Escrever por último
      // garante que dist/ não fique com o ícone antigo de saco de dinheiro.
      Object.entries({ ...SERVO_ICON_FILES, ...SERVO_FAVICON_EXTRA }).forEach(([file, base64]) => {
        writeFileSync(join(__dirname, 'dist', file), Buffer.from(base64, 'base64'));
        console.log(`🛡️ Servo Finanças: ícone ${file} gerado em dist/`);
      });
      
      // Corrigir HTML para incluir o script principal
      const htmlPath = join(__dirname, 'dist', 'index.html');
      
      if (existsSync(htmlPath)) {
        let htmlContent = readFileSync(htmlPath, 'utf8');
        
        // Verificar se o script já está incluído
        if (!htmlContent.includes('<script type="module" src="./assets/')) {
          // Encontrar o arquivo JS gerado
          const assetsDir = join(__dirname, 'dist', 'assets');
          if (existsSync(assetsDir)) {
            const files = readdirSync(assetsDir);
            const jsFile = files.find(f => f.endsWith('.js') && f.startsWith('main-'));
            
            if (jsFile) {
              const scriptTag = `    <script type="module" src="./assets/${jsFile}"></script>`;
              htmlContent = htmlContent.replace(
                '    <!-- App Principal -->',
                `    <!-- App Principal -->\n${scriptTag}`
              );
              writeFileSync(htmlPath, htmlContent);
              console.log(`✅ Script ${jsFile} adicionado ao HTML`);
            }
          }
        }
      }
    }
  };
}

export default defineConfig({
  root: 'src',
  publicDir: resolve(__dirname, 'public'),
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    cssCodeSplit: true, // Habilitar code splitting CSS
    rollupOptions: {
      external: ['css'],
      input: {
        main: resolve(__dirname, 'src/index.html')
      },
      output: {
        // Configurações básicas de output
        chunkFileNames: 'assets/[name]-[hash].js',
        entryFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash].[ext]'
      }
    },
    // Otimizações de build
    minify: true,
    // Análise de bundle
    reportCompressedSize: true,
    chunkSizeWarningLimit: 1000
  },
  resolve: {
    alias: {
      '@js': resolve(__dirname, 'src/js'),
      '@css': resolve(__dirname, 'src/css'),
      '@assets': resolve(__dirname, 'src/assets'),
      '@app': resolve(__dirname, 'src/app'),
      '@core': resolve(__dirname, 'src/core'),
      '@data': resolve(__dirname, 'src/data'),
      '@features': resolve(__dirname, 'src/features'),
      '@ui': resolve(__dirname, 'src/ui'),
    },
  },
  server: {
    open: true,
    host: true,
  port: 5176,
  strictPort: true,
  },
  plugins: [
    viteCompression({
      algorithm: 'brotliCompress',
      ext: '.br',
      threshold: 10240,
    }),
    copyPWAFiles(),
  ],
  test: {
    environment: 'node',
    globals: true,
    include: ['../tests/**/*.test.js', 'tests/**/*.test.js'],
  },
  // Otimizações de desenvolvimento
  optimizeDeps: {
    include: [
      'firebase/app',
  'firebase/auth',
      'firebase/firestore',
      '@core/events/eventBus',
      '@core/store/createStore'
    ]
  }
});
