import type { ExternalPluginConfig } from '@windy/interfaces';

const config: ExternalPluginConfig = {
    name: 'windy-plugin-darkmode-forecast',
    version: '0.2.0',
    icon: '🌙',
    title: 'Dark forecast',
    description: 'Dark theme for the location forecast (table, meteogram, airgram, waves…).',
    author: 'Jiří Caldr',
    repository: 'https://github.com/caldrjir/windy-darkmode-forecast',
    desktopUI: 'rhpane',
    mobileUI: 'small',
    routerPath: '/darkmode-forecast',
    addToContextmenu: true,
    private: false,
};

export default config;
