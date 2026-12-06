import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'magpie',
    description: 'Organize, filter and search your X bookmarks. Everything stays in your browser.',
    permissions: ['unlimitedStorage'],
    host_permissions: ['https://x.com/*'],
    action: { default_title: 'Open magpie' },
  },
  vite: () => ({ plugins: [tailwindcss()] }),
});
