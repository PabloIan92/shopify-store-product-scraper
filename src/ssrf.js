import dns from 'node:dns/promises';
import net from 'node:net';

const USER_AGENT =
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export function isPrivateIp(ip) {
    if (!ip || typeof ip !== 'string') return true;
    const lower = ip.toLowerCase().trim();
    if (lower.startsWith('::ffff:')) return isPrivateIp(lower.slice(7));

    if (net.isIPv4(lower)) {
        const parts = lower.split('.').map(Number);
        if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
        const [a, b] = parts;
        if (a === 0 || a === 10 || a === 127) return true;
        if (a === 100 && b >= 64 && b <= 127) return true;
        if (a === 169 && b === 254) return true;
        if (a === 172 && b >= 16 && b <= 31) return true;
        if (a === 192 && (b === 168 || b === 0)) return true;
        if (a === 198 && (b === 18 || b === 19)) return true;
        if (a >= 224) return true;
        return false;
    }

    if (net.isIPv6(lower)) {
        if (lower === '::' || lower === '::1') return true;
        const val = parseInt(lower.split(':')[0] || '0', 16);
        if (Number.isNaN(val)) return true;
        if ((val & 0xfe00) === 0xfc00) return true;
        if ((val & 0xffc0) === 0xfe80) return true;
        if ((val & 0xff00) === 0xff00) return true;
        return false;
    }

    return true;
}

export function parseStoreUrl(raw) {
    if (!raw || typeof raw !== 'string') return null;
    let s = raw.trim();
    if (!s) return null;
    if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
    let parsed;
    try {
        parsed = new URL(s);
    } catch {
        return null;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
    if (!hostname || hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) return null;
    if (!hostname.includes('.') && !net.isIP(hostname)) return null;

    const colMatch = parsed.pathname.match(/\/collections\/([a-zA-Z0-9_-]+)/i);
    const collectionHandle = colMatch && colMatch[1] !== 'all' ? colMatch[1] : null;

    return {
        input: raw,
        origin: parsed.origin,
        hostname,
        domain: hostname.replace(/^www\./, ''),
        collectionHandle,
    };
}

export async function assertPublicHost(hostname) {
    if (!hostname) throw new Error('SSRF_BLOCKED: empty hostname');
    if (net.isIP(hostname)) {
        if (isPrivateIp(hostname)) throw new Error(`SSRF_BLOCKED: private IP ${hostname}`);
        return [hostname];
    }
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!records || records.length === 0) throw new Error(`DNS_FAIL: ${hostname}`);
    for (const rec of records) {
        if (isPrivateIp(rec.address)) {
            throw new Error(`SSRF_BLOCKED: ${hostname} resolves to private IP ${rec.address}`);
        }
    }
    return records.map((r) => r.address);
}

async function readBodyLimited(response, maxBytes) {
    const reader = response.body?.getReader();
    if (!reader) return '';
    const chunks = [];
    let total = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            total += value.byteLength;
            if (total > maxBytes) {
                const slice = value.subarray(0, Math.max(0, value.byteLength - (total - maxBytes)));
                if (slice.byteLength > 0) chunks.push(slice);
                await reader.cancel();
                break;
            }
            chunks.push(value);
        }
    } catch {
        // ignore read truncation
    }
    return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
}

export async function safeFetch(url, options = {}) {
    const {
        timeoutMs = 12000,
        maxRedirects = 3,
        maxBytes = 5 * 1024 * 1024,
        maxRetries = 2,
        accept = 'application/json,text/html;q=0.9,*/*;q=0.8',
    } = options;

    let currentUrl = url;
    for (let hop = 0; hop <= maxRedirects; hop += 1) {
        const parsed = new URL(currentUrl);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            throw new Error(`SSRF_BLOCKED: protocol ${parsed.protocol}`);
        }
        await assertPublicHost(parsed.hostname);

        let lastErr;
        for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), timeoutMs);
            try {
                const res = await fetch(currentUrl, {
                    method: 'GET',
                    redirect: 'manual',
                    signal: controller.signal,
                    headers: {
                        'user-agent': USER_AGENT,
                        accept,
                        'accept-language': 'en-US,en;q=0.9',
                    },
                });
                clearTimeout(timer);

                if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
                    const nextUrl = new URL(res.headers.get('location'), currentUrl).href;
                    await res.body?.cancel?.();
                    currentUrl = nextUrl;
                    lastErr = null;
                    break;
                }

                if ((res.status === 429 || res.status === 503 || res.status === 502) && attempt < maxRetries) {
                    const retryAfter = Number(res.headers.get('retry-after'));
                    const delayMs = Number.isFinite(retryAfter) && retryAfter > 0
                        ? Math.min(retryAfter * 1000, 6000)
                        : 900 * (attempt + 1) + Math.floor(Math.random() * 500);
                    await res.body?.cancel?.();
                    await new Promise((r) => setTimeout(r, delayMs));
                    continue;
                }

                const body = await readBodyLimited(res, maxBytes);
                return {
                    ok: res.ok,
                    status: res.status,
                    finalUrl: currentUrl,
                    contentType: (res.headers.get('content-type') || '').toLowerCase(),
                    body,
                };
            } catch (err) {
                clearTimeout(timer);
                lastErr = err;
                if (attempt < maxRetries) {
                    await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
                }
            }
        }
        if (lastErr) throw lastErr;
    }
    throw new Error(`REDIRECT_LIMIT: exceeded ${maxRedirects} hops for ${url}`);
}
