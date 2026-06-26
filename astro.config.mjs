// @ts-check
import { defineConfig, envField } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';


import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
export default defineConfig({
  vite: {
    plugins: [tailwindcss()]
  },

  build: {
    assets: "_app",
    concurrency: 10,
    inlineStylesheets: process.env.BUILD_MODE === 'development' ? 'auto' : 'always',
  },
  server: {
    port: process.env.PORT ? Number(process.env.PORT) : 4321,
    host: process.env.HOST ? process.env.HOST : '0.0.0.0'
  },
  output: 'server',
  adapter: cloudflare(),
  env: {
    schema: {
      PUBLIC_STORAGE: envField.string({
        context: 'client',
        access: 'public',
        default: 'localhost'
      }),
      DOMAIN: envField.string({
        context: 'server',
        access: 'public',
        default: 'localhost'
      }),
      REDIS_HOST: envField.string({
        context: 'server',
        access: 'public',
        default: 'localhost'
      }),
      REDIS_PORT: envField.number({
        context: 'server',
        access: 'public',
        default: 6370
      }),
      SURREAL_ENDPOINT: envField.string({
        context: 'server',
        access: 'secret',
        default: 'ws://localhost:9100'
      }),
      SURREAL_USER: envField.string({
        context: 'server',
        access: 'secret',
        default: 'admin'
      }),
      SURREAL_PASSWORD: envField.string({
        context: 'server',
        access: 'secret',
        default: 'localhost'
      }),
      SURREAL_NAMESPACE: envField.string({
        context: 'server',
        access: 'secret',
        default: 'db'
      }),
      SURREAL_DATABASE: envField.string({
        context: 'server',
        access: 'secret',
        default: 'pwi_central_platform'
      }),
      SITE_TITLE: envField.string({
        context: 'server',
        access: 'public',
        default: 'Persatuan Wartawan Indonesia'
      }),
      SITE_DESCRIPTION: envField.string({
        context: 'server',
        access: 'public',
        default: 'Situs resmi Persatuan Wartawan Indonesia'
      }),
    }
  }
});