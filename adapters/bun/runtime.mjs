import { App } from 'astro/app';
import { join } from 'node:path';
import { createBrotliCompress } from 'node:zlib';
import { Readable } from 'node:stream';

async function compressResponse(req, res) {
    if (!res.body || res.headers.has('Content-Encoding')) {
        return res;
    }

    const contentType = res.headers.get('Content-Type') || '';
    const isCompressible = /json|text|javascript|css|xml|svg|html/.test(contentType);

    if (!isCompressible) {
        return res;
    }

    const acceptEncoding = req.headers.get('Accept-Encoding') || '';
    let encoding = '';
    let body = res.body;

    try {
        if (acceptEncoding.includes('zstd')) {
            encoding = 'zstd';
            const buffer = await res.arrayBuffer();
            body = await Bun.zstdCompress(buffer);
        } else if (acceptEncoding.includes('br')) {
            encoding = 'br';
            const brotli = createBrotliCompress();
            body = Readable.toWeb(Readable.fromWeb(body).pipe(brotli));
        } else if (acceptEncoding.includes('gzip')) {
            encoding = 'gzip';
            body = body.pipeThrough(new CompressionStream('gzip'));
        } else if (acceptEncoding.includes('deflate')) {
            encoding = 'deflate';
            body = body.pipeThrough(new CompressionStream('deflate'));
        }
    } catch (e) {
        console.error(`[@bun-adapter] Compression Error: ${e.message}`);
        return res;
    }

    if (encoding) {
        const headers = new Headers(res.headers);
        headers.set('Content-Encoding', encoding);
        headers.delete('Content-Length');
        headers.append('Vary', 'Accept-Encoding');

        return new Response(body, {
            status: res.status,
            statusText: res.statusText,
            headers,
        });
    }

    return res;
}

export function start(ssrHandler) {
    const app = new App(ssrHandler);

    const host = process.env.HOST || '0.0.0.0';
    const port = process.env.PORT || 4321;
    const clientDir = join(process.cwd(), 'dist', 'client');
    const publicDir = join(process.cwd(), 'public');

    console.log(`[@bun-adapter] Server listening on http://${host}:${port}`);

    // Global Error Handlers
    process.on('uncaughtException', (err) => {
        console.error(`[@bun-adapter] ${new Date().toISOString()} | CRITICAL UNCAUGHT EXCEPTION: ${err.stack || err.message}`);
    });

    process.on('unhandledRejection', (reason, promise) => {
        console.error(`[@bun-adapter] ${new Date().toISOString()} | CRITICAL UNHANDLED REJECTION:`, reason);
    });

    // Graceful Shutdown Handlers
    const shutdown = (signal) => {
        console.log(`[@bun-adapter] ${new Date().toISOString()} | Received ${signal}. Shutting down gracefully...`);
        process.exit(0);
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));

    return Bun.serve({
        hostname: host,
        port: port,
        async fetch(req) {
            const startTime = performance.now();
            let finalReq = req;
            const url = new URL(req.url);

            // Respect X-Forwarded-Proto and X-Forwarded-Host to ensure correct Astro.url.origin
            const forwardedProto = req.headers.get('x-forwarded-proto');
            const forwardedHost = req.headers.get('x-forwarded-host');

            if (forwardedProto || forwardedHost) {
                const newUrl = new URL(req.url);
                if (forwardedProto) newUrl.protocol = forwardedProto + ':';
                if (forwardedHost) newUrl.host = forwardedHost;
                finalReq = new Request(newUrl.toString(), req);
            }

            const pathName = url.pathname;
            const method = finalReq.method;
            const userAgent = finalReq.headers.get('user-agent') || 'Unknown';

            let response;
            let type = 'SSR';

            try {
                // 1. Check ./public
                const publicPath = join(publicDir, pathName);
                const publicFile = Bun.file(publicPath);
                if (await publicFile.exists() && publicPath !== publicDir) {
                    response = new Response(publicFile);
                    type = 'STATIC (PUBLIC)';
                }

                // 2. Check dist/client
                if (!response) {
                    const clientPath = join(clientDir, pathName);
                    const clientFile = Bun.file(clientPath);
                    if (await clientFile.exists() && clientPath !== clientDir) {
                        response = new Response(clientFile);
                        type = 'STATIC (CLIENT)';
                    }
                }

                if (!response) {
                    // Try handle first (handles middleware, redirects, etc.)
                    // Most modern Astro versions prefer handle, but render with addCookieHeader is common in custom adapters
                    const options = { addCookieHeader: true };

                    if (app.handle) {
                        response = await app.handle(finalReq, options);
                    } else {
                        response = await app.render(finalReq, options);
                    }
                }
            } catch (e) {
                type = 'ERROR';
                console.error(`[@bun-adapter] ${new Date().toISOString()} | Fetch Error [${method} ${pathName}]: ${e.stack || e.message}`);
                response = new Response('Internal Server Error', { status: 500 });
            }

            // Log request duration and details
            const duration = (performance.now() - startTime).toFixed(2);
            const status = response.status;

            if (status >= 500) {
                console.error(`[@bun-adapter] ${new Date().toISOString()} | ${status} | ${duration}ms | ${method} ${pathName} | ${type} | ${userAgent}`);
            } else {
                console.log(`[@bun-adapter] ${new Date().toISOString()} | ${status} | ${duration}ms | ${method} ${pathName} | ${type} | ${userAgent}`);
            }

            response = await compressResponse(req, response);

            return response;
        },
    });
}
