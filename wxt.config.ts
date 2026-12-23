import { defineConfig } from 'wxt';

export default defineConfig({
  imports: false,
  manifest: ({ browser }) => ({
    name: 'Hacker News UI',
    description: 'Dark mode and reading comfort controls for Hacker News.',
    permissions: ['storage'],
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: 'hacker-news-ui@local',
              data_collection_permissions: { required: ['none'] },
            },
          },
        }
      : null),
  }),
  zip: {
    zipSources: false,
  },
});
