import { fileURLToPath } from 'node:url';

function getAdapter(args) {
    return {
        name: 'bun-adapter',
        serverEntrypoint: fileURLToPath(new URL('./runtime.mjs', import.meta.url)),
        args,
        supportedAstroFeatures: {
            i18nDomains: "experimental",
            hybridOutput: 'stable',
            staticOutput: 'stable',
            serverOutput: 'stable',
            sharpImageService: 'stable',
            envGetSecret: 'stable',
            assets: {
                supportKind: 'stable',
                isDefaultService: true,
            },
        },
    };
}

export default function bunAdapter() {
    return {
        name: 'bun-integration',
        hooks: {
            'astro:config:setup': ({ updateConfig }) => {
                updateConfig({
                    output: 'server',
                });
            },
            'astro:config:done': ({ setAdapter, config }) => {
                setAdapter(getAdapter({
                    host: config.server.host,
                    port: config.server.port,
                }));
            },
        },
    };
}
