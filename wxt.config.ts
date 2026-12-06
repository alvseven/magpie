import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'magpie',
    description: 'You saved it. Now find it. Search, categorize and clean up your X bookmarks. Free and open source.',
    permissions: ['unlimitedStorage'],
    host_permissions: ['https://x.com/*'],
    action: { default_title: 'Open magpie' },
  },
  vite: () => ({ plugins: [tailwindcss()] }),
});
