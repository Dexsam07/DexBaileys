/*! DexBaileys v1.15.1 — DEX SHYAM TECH | Shyam Chaudhari | Official library: https://github.com/Dexsam07/DexBaileys */
import { Boom } from '@hapi/boom';
import { createHmac, timingSafeEqual } from 'crypto';
import { EventEmitter } from 'events';
import { promises as fs } from 'fs';
import { createServer } from 'http';
import { dirname } from 'path';
import { proto } from '../../WAProto/index.js';
import { areJidsSameUser, jidNormalizedUser } from '../WABinary/index.js';
import { getMessageText } from './dex-bot.js';
import { BufferJSON } from './generics.js';
const senderOf = (msg) => jidNormalizedUser(msg.key.participant || msg.key.remoteJid || '');
const quotedIdOf = (msg) => {
    const content = msg.message;
    if (!content)
        return undefined;
    for (const value of Object.values(content)) {
        const id = value?.contextInfo?.stanzaId;
        if (id)
            return id;
    }
    return undefined;
};
/**
 * Wait for the next message in `jid` that fits the options.
 * Resolves with the reply, or with undefined when the time is up.
 */
export const waitForReply = (ev, jid, options = {}) => {
    const timeoutMs = options.timeoutMs ?? 60000;
    const wanted = options.from === undefined ? undefined : [].concat(options.from).filter(Boolean);
    const sameUser = options.sameUser ?? ((a, b) => areJidsSameUser(a, b));
    const chat = jidNormalizedUser(jid);
    return new Promise(resolve => {
        let done = false;
        let timer;
        const finish = (result) => {
            if (done)
                return;
            done = true;
            if (timer)
                clearTimeout(timer);
            ev.off('messages.upsert', listener);
            options.signal?.removeEventListener('abort', onAbort);
            resolve(result);
        };
        const onAbort = () => finish(undefined);
        const accepts = async (msg) => {
            if (!msg?.message || !msg.key?.remoteJid)
                return false;
            if (jidNormalizedUser(msg.key.remoteJid) !== chat)
                return false;
            if (msg.key.fromMe && !options.includeFromMe)
                return false;
            if (msg.message.protocolMessage || msg.message.reactionMessage)
                return false;
            if (options.quotedId && quotedIdOf(msg) !== options.quotedId)
                return false;
            if (wanted) {
                const sender = senderOf(msg);
                let ok = false;
                for (const user of wanted) {
                    if (await sameUser(sender, user)) {
                        ok = true;
                        break;
                    }
                }
                if (!ok)
                    return false;
            }
            if (options.filter && !(await options.filter(msg, getMessageText(msg.message))))
                return false;
            return true;
        };
        const listener = async ({ messages }) => {
            for (const msg of messages || []) {
                if (done)
                    return;
                try {
                    if (await accepts(msg)) {
                        return finish({
                            message: msg,
                            text: getMessageText(msg.message),
                            chat,
                            sender: senderOf(msg)
                        });
                    }
                }
                catch {
                    // a throwing filter must not end the wait
                }
            }
        };
        if (options.signal?.aborted)
            return resolve(undefined);
        options.signal?.addEventListener('abort', onAbort);
        ev.on('messages.upsert', listener);
        if (timeoutMs > 0 && Number.isFinite(timeoutMs)) {
            timer = setTimeout(() => finish(undefined), timeoutMs);
            timer.unref?.();
        }
    });
};
/**
 * Keeps received and sent messages in one SQLite file, so `getMessage`,
 * anti-delete and poll results still work after a restart.
 * Needs Node 22.5 or newer.
 */
export const createMessageStore = async (file, options = {}) => {
    const table = options.table ?? 'dex_messages';
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(table)) {
        throw new Boom('the table name may only use letters, numbers and _', { statusCode: 400 });
    }
    let DatabaseSync;
    try {
        const moduleName = 'node:sqlite';
        ({ DatabaseSync } = await import(moduleName));
    }
    catch {
        throw new Boom('the message store needs Node 22.5 or newer; use makeInMemoryStore on older Node', { statusCode: 501 });
    }
    if (file !== ':memory:')
        await fs.mkdir(dirname(file), { recursive: true });
    const max = options.max ?? 20000;
    const ttlMs = options.ttlMs ?? 7 * 24 * 60 * 60 * 1000;
    const now = options.now ?? Date.now;
    const db = new DatabaseSync(file);
    db.exec('PRAGMA busy_timeout = 5000');
    db.exec(`CREATE TABLE IF NOT EXISTS ${table} (jid TEXT NOT NULL, id TEXT NOT NULL, ts INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (jid, id)) WITHOUT ROWID`);
    db.exec(`CREATE INDEX IF NOT EXISTS ${table}_id ON ${table} (id)`);
    db.exec(`CREATE INDEX IF NOT EXISTS ${table}_ts ON ${table} (ts)`);
    const put = db.prepare(`INSERT INTO ${table} (jid, id, ts, data) VALUES (?, ?, ?, ?) ON CONFLICT(jid, id) DO UPDATE SET data = excluded.data`);
    const one = db.prepare(`SELECT data FROM ${table} WHERE jid = ? AND id = ?`);
    const byId = db.prepare(`SELECT data FROM ${table} WHERE id = ? ORDER BY ts DESC LIMIT 1`);
    const latest = db.prepare(`SELECT data FROM ${table} WHERE jid = ? ORDER BY ts DESC LIMIT ?`);
    const remove = db.prepare(`DELETE FROM ${table} WHERE jid = ? AND id = ?`);
    const removeOld = db.prepare(`DELETE FROM ${table} WHERE ts < ?`);
    const removeOver = db.prepare(`DELETE FROM ${table} WHERE (jid, id) IN (SELECT jid, id FROM ${table} ORDER BY ts DESC LIMIT -1 OFFSET ?)`);
    const total = db.prepare(`SELECT COUNT(*) AS n FROM ${table}`);
    let open = true;
    let sincePrune = 0;
    let lastStamp = 0;
    // two messages of the same millisecond still keep their order
    const stamp = () => (lastStamp = Math.max(now(), lastStamp + 1));
    const decode = (data) => {
        if (!data)
            return undefined;
        try {
            return proto.WebMessageInfo.decode(data);
        }
        catch {
            return undefined;
        }
    };
    const prune = () => {
        if (!open)
            return;
        if (ttlMs > 0)
            removeOld.run(now() - ttlMs);
        if (max > 0)
            removeOver.run(max);
        sincePrune = 0;
    };
    const save = (msg) => {
        if (!open)
            return false;
        const jid = msg?.key?.remoteJid;
        const id = msg?.key?.id;
        if (!jid || !id || !msg.message)
            return false;
        if (msg.message.protocolMessage || msg.message.reactionMessage)
            return false;
        if (jid === 'status@broadcast' && !options.includeStatus)
            return false;
        let data;
        try {
            data = proto.WebMessageInfo.encode(proto.WebMessageInfo.fromObject(msg)).finish();
        }
        catch {
            return false;
        }
        put.run(jidNormalizedUser(jid), id, stamp(), data);
        if (++sincePrune >= 200)
            prune();
        return true;
    };
    const load = (jid, id) => {
        if (!open || !id)
            return undefined;
        const hit = jid ? one.get(jidNormalizedUser(jid), id) : undefined;
        // the same chat can show up under its phone number or under its LID
        return decode((hit ?? byId.get(id))?.data);
    };
    const onUpsert = ({ messages }) => {
        for (const msg of messages || [])
            save(msg);
    };
    return {
        /** start saving what the socket receives and sends; returns a function that stops it */
        bind: (ev) => {
            ev.on('messages.upsert', onUpsert);
            return () => ev.off('messages.upsert', onUpsert);
        },
        save,
        /** the full stored message */
        load,
        /** give this to makeWASocket as `getMessage` */
        getMessage: async (key) => load(key.remoteJid, key.id)?.message || undefined,
        /** newest first */
        recent: (jid, limit = 20) => open
            ? latest.all(jidNormalizedUser(jid), Math.max(1, Math.floor(limit)))
                .map(row => decode(row.data))
                .filter((m) => !!m)
            : [],
        delete: (jid, id) => void (open && remove.run(jidNormalizedUser(jid), id)),
        prune,
        count: () => (open ? Number(total.get().n) : 0),
        close: () => {
            if (open) {
                open = false;
                db.close();
            }
        }
    };
};
/**
 * Sends right away while the connection is open. When it is not, or the send
 * fails, the message waits (in a file, if one is given) and goes out as soon
 * as the connection is open again.
 *
 * A send that failed half way may already have reached WhatsApp, so a retry
 * can in rare cases deliver the same message twice.
 */
export const createOutbox = (sock, options = {}) => {
    const maxAttempts = options.maxAttempts ?? 5;
    const maxPending = options.maxPending ?? 500;
    const maxAgeMs = options.maxAgeMs ?? 24 * 60 * 60 * 1000;
    const gapMs = options.gapMs ?? 1500;
    const now = options.now ?? Date.now;
    const events = new EventEmitter();
    const report = (error) => {
        try {
            options.onError?.(error);
        }
        catch { }
    };
    let items = [];
    let online = false;
    let flushing;
    let stopped = false;
    let counter = 0;
    let writing = Promise.resolve();
    const persist = () => {
        if (!options.file)
            return writing;
        const file = options.file;
        const snapshot = JSON.stringify(items, BufferJSON.replacer);
        writing = writing
            .then(async () => {
            await fs.mkdir(dirname(file), { recursive: true });
            const tmp = `${file}.tmp`;
            await fs.writeFile(tmp, snapshot);
            await fs.rename(tmp, file);
        })
            .catch(report);
        return writing;
    };
    const ready = (async () => {
        if (!options.file)
            return;
        try {
            const raw = await fs.readFile(options.file, 'utf8');
            const parsed = JSON.parse(raw, BufferJSON.reviver);
            if (Array.isArray(parsed)) {
                items = parsed.filter(item => item && typeof item.jid === 'string' && item.content && typeof item.id === 'string');
            }
        }
        catch (error) {
            if (error?.code !== 'ENOENT')
                report(error);
        }
    })();
    const enqueue = async (jid, content, sendOptions, error) => {
        if (items.length >= maxPending) {
            throw new Boom(`the outbox is full (${maxPending} messages waiting)`, { statusCode: 429 });
        }
        const item = {
            id: `${now().toString(36)}-${(++counter).toString(36)}`,
            jid,
            content,
            options: sendOptions,
            queuedAt: now(),
            attempts: error ? 1 : 0,
            ...(error ? { lastError: String(error?.message || error) } : {})
        };
        items.push(item);
        await persist();
        events.emit('queued', item);
        return item;
    };
    const flush = () => {
        if (flushing)
            return flushing;
        flushing = (async () => {
            await ready;
            let sent = 0;
            while (online && !stopped && items.length) {
                const item = items[0];
                if (maxAgeMs > 0 && now() - item.queuedAt > maxAgeMs) {
                    items.shift();
                    await persist();
                    events.emit('dropped', item, 'too-old');
                    continue;
                }
                try {
                    const message = await sock.sendMessage(item.jid, item.content, item.options);
                    items.shift();
                    await persist();
                    sent++;
                    events.emit('sent', item, message);
                }
                catch (error) {
                    item.attempts++;
                    item.lastError = String(error?.message || error);
                    if (item.attempts >= maxAttempts) {
                        items.shift();
                        await persist();
                        events.emit('dropped', item, 'too-many-attempts');
                        continue;
                    }
                    await persist();
                    report(error);
                    break;
                }
                if (gapMs > 0 && items.length)
                    await new Promise(r => setTimeout(r, gapMs));
            }
            if (sent)
                events.emit('flushed', sent);
            return sent;
        })().finally(() => {
            flushing = undefined;
        });
        return flushing;
    };
    const onConnection = (update) => {
        if (update.connection === 'open') {
            online = true;
            void flush().catch(report);
        }
        else if (update.connection === 'close' || update.connection === 'connecting') {
            online = false;
        }
    };
    sock.ev.on('connection.update', onConnection);
    return {
        /** send now, or keep the message until the connection is back */
        send: async (jid, content, sendOptions) => {
            if (stopped)
                throw new Boom('this outbox was stopped', { statusCode: 410 });
            await ready;
            // keep the order: nothing overtakes messages that are already waiting
            if (online && !items.length) {
                try {
                    return { status: 'sent', message: await sock.sendMessage(jid, content, sendOptions) };
                }
                catch (error) {
                    const item = await enqueue(jid, content, sendOptions, error);
                    return { status: 'queued', id: item.id };
                }
            }
            const item = await enqueue(jid, content, sendOptions);
            if (online)
                void flush().catch(report);
            return { status: 'queued', id: item.id };
        },
        /** try to send everything that is waiting; resolves with how many went out */
        flush,
        /** tell the outbox the connection state yourself (it also listens to connection.update) */
        setOnline: (value) => {
            online = value;
            if (value)
                void flush().catch(report);
        },
        pending: () => items.map(item => ({ ...item })),
        size: () => items.length,
        /** remove one waiting message */
        cancel: async (id) => {
            const before = items.length;
            items = items.filter(item => item.id !== id);
            if (items.length !== before)
                await persist();
            return items.length !== before;
        },
        clear: async () => {
            items = [];
            await persist();
        },
        on: (event, listener) => {
            events.on(event, listener);
            return () => events.off(event, listener);
        },
        ready,
        stop: () => {
            stopped = true;
            sock.ev.off('connection.update', onConnection);
            events.removeAllListeners();
        }
    };
};
/** sha256 HMAC of the body, the value of the `x-dex-signature` header */
export const signWebhookBody = (body, secret) => createHmac('sha256', secret).update(body).digest('hex');
const safeEqual = (a, b) => {
    const x = Buffer.from(a);
    const y = Buffer.from(b);
    return x.length === y.length && timingSafeEqual(x, y);
};
/** "919876543210" or a full jid -> jid; undefined when it is neither */
export const webhookTargetJid = (to) => {
    if (typeof to !== 'string')
        return undefined;
    const value = to.trim();
    if (/^[0-9A-Za-z.:_-]+@(s\.whatsapp\.net|g\.us|lid|newsletter)$/.test(value))
        return value;
    const digits = value.replace(/[\s+()-]/g, '');
    if (/^[0-9]{7,15}$/.test(digits))
        return `${digits}@s.whatsapp.net`;
    return undefined;
};
/**
 * Connects the socket to a website or shop.
 *  - out: every incoming message is POSTed to `url` as JSON, signed with `x-dex-signature`
 *  - in:  POST /send { "to": "9198...", "text": "..." } with the header `x-dex-secret`
 */
export const createWebhook = (sock, options) => {
    if (typeof options?.secret !== 'string' || options.secret.length < 16) {
        throw new Boom('createWebhook needs a secret of at least 16 characters', { statusCode: 400 });
    }
    if (options.url && !/^https?:\/\//i.test(options.url)) {
        throw new Boom('the webhook url must start with http:// or https://', { statusCode: 400 });
    }
    const secret = options.secret;
    const now = options.now ?? Date.now;
    const perMinute = options.sendPerMinute ?? 30;
    const maxBody = options.maxBodyBytes ?? 64 * 1024;
    const timeoutMs = options.timeoutMs ?? 10000;
    const doFetch = options.fetch ?? globalThis.fetch;
    const send = options.send ?? ((jid, content) => sock.sendMessage(jid, content));
    const report = (error) => {
        try {
            options.onError?.(error);
        }
        catch { }
    };
    const stats = { forwarded: 0, forwardFailed: 0, received: 0, rejected: 0 };
    let recent = [];
    const forward = async (payload) => {
        if (!options.url)
            return false;
        const body = JSON.stringify(payload);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const response = await doFetch(options.url, {
                method: 'POST',
                headers: { 'content-type': 'application/json', 'x-dex-signature': signWebhookBody(body, secret) },
                body,
                signal: controller.signal
            });
            if (!response.ok)
                throw new Boom(`the webhook answered ${response.status}`, { statusCode: 502 });
            stats.forwarded++;
            return true;
        }
        catch (error) {
            stats.forwardFailed++;
            report(error);
            return false;
        }
        finally {
            clearTimeout(timer);
        }
    };
    const onUpsert = ({ messages, type }) => {
        if (!options.url || (type && type !== 'notify'))
            return;
        for (const msg of messages || []) {
            const chat = msg?.key?.remoteJid;
            if (!chat || !msg.message || chat === 'status@broadcast')
                continue;
            if (msg.message.protocolMessage || msg.message.reactionMessage)
                continue;
            if (msg.key.fromMe && !options.includeFromMe)
                continue;
            const isGroup = chat.endsWith('@g.us');
            if (isGroup && options.groups === false)
                continue;
            const content = msg.message;
            void forward({
                event: 'message',
                id: msg.key.id || '',
                chat,
                sender: senderOf(msg),
                fromMe: !!msg.key.fromMe,
                isGroup,
                pushName: msg.pushName || '',
                text: getMessageText(msg.message),
                type: Object.keys(content).find(key => key !== 'messageContextInfo' && key !== 'senderKeyDistributionMessage'),
                timestamp: Number(msg.messageTimestamp) || Math.floor(now() / 1000)
            });
        }
    };
    const answer = (res, status, data) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(data));
    };
    const readBody = (req) => new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        req.on('data', (chunk) => {
            size += chunk.length;
            if (size > maxBody) {
                reject(new Boom('the request is too big', { statusCode: 413 }));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        req.on('error', reject);
    });
    /** the request handler; usable inside your own express / http server too */
    const handle = async (req, res) => {
        const path = (req.url || '').split('?')[0];
        if (req.method === 'GET' && path === '/health')
            return answer(res, 200, { ok: true });
        if (req.method !== 'POST' || path !== '/send')
            return answer(res, 404, { ok: false, error: 'not found' });
        const given = req.headers['x-dex-secret'];
        if (typeof given !== 'string' || !safeEqual(given, secret)) {
            stats.rejected++;
            return answer(res, 401, { ok: false, error: 'wrong or missing x-dex-secret' });
        }
        const time = now();
        recent = recent.filter(t => time - t < 60000);
        if (recent.length >= perMinute) {
            stats.rejected++;
            return answer(res, 429, { ok: false, error: 'too many messages, slow down' });
        }
        try {
            const body = JSON.parse(await readBody(req));
            const jid = webhookTargetJid(body?.to);
            if (!jid)
                return answer(res, 400, { ok: false, error: '"to" must be a phone number with country code or a jid' });
            if (typeof body.text !== 'string' || !body.text.trim())
                return answer(res, 400, { ok: false, error: '"text" is missing' });
            if (body.text.length > 4096)
                return answer(res, 400, { ok: false, error: '"text" is longer than 4096 characters' });
            recent.push(time);
            await send(jid, { text: body.text });
            stats.received++;
            return answer(res, 200, { ok: true, to: jid });
        }
        catch (error) {
            const status = error?.output?.statusCode;
            if (error instanceof SyntaxError)
                return answer(res, 400, { ok: false, error: 'the body is not valid JSON' });
            if (status === 413)
                return answer(res, 413, { ok: false, error: 'the request is too big' });
            report(error);
            return answer(res, 502, { ok: false, error: 'the message could not be sent' });
        }
    };
    sock.ev.on('messages.upsert', onUpsert);
    let server;
    let listening;
    if (options.port !== undefined) {
        server = createServer((req, res) => {
            handle(req, res).catch(error => {
                report(error);
                if (!res.headersSent)
                    answer(res, 500, { ok: false, error: 'server error' });
            });
        });
        const current = server;
        listening = new Promise((resolve, reject) => {
            current.once('error', reject);
            current.listen(options.port, options.host ?? '127.0.0.1', () => {
                const address = current.address();
                resolve(typeof address === 'object' && address ? address.port : options.port);
            });
        });
        listening.catch(report);
    }
    return {
        handle,
        /** resolves with the port once the server is listening (undefined when no port was given) */
        listening,
        stats: () => ({ ...stats }),
        close: async () => {
            sock.ev.off('messages.upsert', onUpsert);
            if (server) {
                const current = server;
                server = undefined;
                await new Promise(resolve => current.close(() => resolve()));
            }
        }
    };
};
