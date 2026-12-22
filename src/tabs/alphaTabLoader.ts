import type * as AlphaTabTypes from '@coderline/alphatab';

declare global {
  interface Window {
    alphaTab?: typeof AlphaTabTypes;
  }
}

let loadPromise: Promise<typeof AlphaTabTypes> | null = null;

/**
 * Lazily loads alphaTab's self-contained runtime from /alphatab/alphaTab.min.js
 * served as an immutable Cloudflare Static Asset. Using the standalone browser build
 * guarantees that both the Web Worker and AudioWorklet load from the same cached URL
 * without bundler data-URL relative import issues.
 */
export function loadAlphaTab(): Promise<typeof AlphaTabTypes> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('alphaTab only runs in browser environments'));
  }

  if (window.alphaTab) {
    return Promise.resolve(window.alphaTab);
  }

  if (!loadPromise) {
    loadPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>('script[data-alphatab-loader="true"]');
      if (existing) {
        existing.addEventListener('load', () => {
          if (window.alphaTab) resolve(window.alphaTab);
          else reject(new Error('alphaTab cargado pero no disponible en window'));
        });
        existing.addEventListener('error', () =>
          reject(new Error('No se pudo cargar /alphatab/alphaTab.min.js')),
        );
        return;
      }

      const script = document.createElement('script');
      script.src = '/alphatab/alphaTab.min.js';
      script.async = true;
      script.dataset.alphatabLoader = 'true';
      script.onload = () => {
        if (window.alphaTab) {
          resolve(window.alphaTab);
        } else {
          reject(new Error('alphaTab no inicializó correctamente.'));
        }
      };
      script.onerror = () => {
        loadPromise = null;
        reject(new Error('Error cargando el motor de tablaturas (/alphatab/alphaTab.min.js).'));
      };
      document.head.appendChild(script);
    });
  }

  return loadPromise;
}
