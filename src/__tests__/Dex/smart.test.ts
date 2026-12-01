import { jest } from '@jest/globals'
import { EventEmitter } from 'events'
import { promises as fs } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { makeDexHelpers } from '../../Socket/dex'
import {
	createMessageStore,
	createOutbox,
	createWebhook,
	signWebhookBody,
	waitForReply,
	webhookTargetJid
} from '../../Utils'

const CHAT = '919000000001@s.whatsapp.net'
const GROUP = '120363000000000001@g.us'
let seq = 0
const text = (body: string, extra: Record<string, any> = {}, key: Record<string, any> = {}): any => ({
	key: { remoteJid: CHAT, id: `ID${++seq}`, fromMe: false, ...key },
	message: { conversation: body },
	messageTimestamp: 1700000000 + seq,
	pushName: 'Tester',
	...extra
})
const upsert = (ev: EventEmitter, ...messages: any[]) => ev.emit('messages.upsert', { messages, type: 'notify' })
const tick = (ms = 5) => new Promise(r => setTimeout(r, ms))
const tmp = (name: string) => fs.mkdtemp(join(tmpdir(), `dex-${name}-`))

describe('DexBaileys v1.9 waitForReply', () => {
	it('resolves with the next message of the chat', async () => {
		const ev = new EventEmitter()
		const wait = waitForReply(ev, CHAT, { timeoutMs: 1000 })
		upsert(ev, text('other chat', {}, { remoteJid: '919000000002@s.whatsapp.net' }))
		upsert(ev, text('Shyam'))
		const reply = await wait
		expect(reply?.text).toBe('Shyam')
		expect(reply?.sender).toBe(CHAT)
		expect(ev.listenerCount('messages.upsert')).toBe(0)
	})

	it('gives undefined when the time is up and removes its listener', async () => {
		const ev = new EventEmitter()
		expect(await waitForReply(ev, CHAT, { timeoutMs: 20 })).toBeUndefined()
		expect(ev.listenerCount('messages.upsert')).toBe(0)
	})

	it('ignores own messages, reactions and other users in a group', async () => {
		const ev = new EventEmitter()
		const a = '919000000011@s.whatsapp.net'
		const b = '919000000022@s.whatsapp.net'
		const wait = waitForReply(ev, GROUP, { from: a, timeoutMs: 1000 })
		upsert(ev, text('mine', {}, { remoteJid: GROUP, fromMe: true, participant: a }))
		upsert(ev, text('b says', {}, { remoteJid: GROUP, participant: b }))
		upsert(ev, { key: { remoteJid: GROUP, id: 'R1', participant: a }, message: { reactionMessage: { text: '👍' } } })
		upsert(ev, text('a says', {}, { remoteJid: GROUP, participant: a }))
		expect((await wait)?.text).toBe('a says')
	})

	it('reads a tapped button, honours quotedId and filter', async () => {
		const ev = new EventEmitter()
		const button = waitForReply(ev, CHAT, { timeoutMs: 1000 })
		upsert(ev, { key: { remoteJid: CHAT, id: 'B1' }, message: { buttonsResponseMessage: { selectedButtonId: 'yes' } } })
		expect((await button)?.text).toBe('yes')

		const quoted = waitForReply(ev, CHAT, { quotedId: 'Q7', timeoutMs: 1000 })
		upsert(ev, text('no quote'))
		upsert(ev, { key: { remoteJid: CHAT, id: 'B2' }, message: { extendedTextMessage: { text: 'quoting', contextInfo: { stanzaId: 'Q7' } } } })
		expect((await quoted)?.text).toBe('quoting')

		const filtered = waitForReply(ev, CHAT, {
			timeoutMs: 1000,
			filter: (_m, t) => {
				if (t === 'boom') throw new Error('bad filter')
				return /^\d+$/.test(t)
			}
		})
		upsert(ev, text('boom'), text('abc'), text('42'))
		expect((await filtered)?.text).toBe('42')
	})

	it('stops on an abort signal', async () => {
		const ev = new EventEmitter()
		const controller = new AbortController()
		const wait = waitForReply(ev, CHAT, { timeoutMs: 5000, signal: controller.signal })
		controller.abort()
		expect(await wait).toBeUndefined()
		expect(ev.listenerCount('messages.upsert')).toBe(0)
	})

	it('socket: ask() sends the question and matches a LID sender to a phone number', async () => {
		const ev = new EventEmitter()
		const sendMessage = jest.fn(async () => ({ key: { id: 'Q' } }))
		const sock: any = {
			ev,
			sendMessage,
			user: { id: '919000000099@s.whatsapp.net' },
			signalRepository: {
				lidMapping: {
					getLIDForPN: async (pn: string) => (pn.startsWith('919000000011') ? '55511@lid' : null),
					getPNForLID: async (lid: string) => (lid.startsWith('55511') ? '919000000011@s.whatsapp.net' : null)
				}
			}
		}
		const dex = makeDexHelpers(sock, { debug() {}, info() {}, warn() {}, error() {}, trace() {}, child() {} } as any)
		const wait = dex.ask(GROUP, 'Naam?', { from: '919000000011', timeoutMs: 1000 })
		await tick()
		expect(sendMessage).toHaveBeenCalledWith(GROUP, { text: 'Naam?' }, undefined)
		upsert(ev, text('wrong', {}, { remoteJid: GROUP, participant: '77777@lid' }))
		upsert(ev, text('Shyam', {}, { remoteJid: GROUP, participant: '55511@lid' }))
		expect((await wait)?.text).toBe('Shyam')
	})
})

describe('DexBaileys v1.9 message store', () => {
	it('keeps messages across a restart and serves getMessage', async () => {
		const dir = await tmp('msgs')
		const file = join(dir, 'm.db')
		const ev = new EventEmitter()
		const store = await createMessageStore(file)
		const unbind = store.bind(ev)
		const first = text('Kal 5 baje milte hain')
		upsert(ev, first, text('second'))
		upsert(ev, { key: { remoteJid: CHAT, id: 'P1' }, message: { protocolMessage: { type: 0 } } })
		upsert(ev, text('a status', {}, { remoteJid: 'status@broadcast' }))
		expect(store.count()).toBe(2)
		unbind()
		upsert(ev, text('after unbind'))
		expect(store.count()).toBe(2)
		store.close()
		store.close()

		const again = await createMessageStore(file)
		expect(again.count()).toBe(2)
		expect((await again.getMessage(first.key))?.conversation).toBe('Kal 5 baje milte hain')
		expect(again.load(CHAT, first.key.id)?.pushName).toBe('Tester')
		// same message id, chat known under another jid (LID)
		expect((await again.getMessage({ remoteJid: '55511@lid', id: first.key.id }))?.conversation).toBe('Kal 5 baje milte hain')
		expect(await again.getMessage({ remoteJid: CHAT, id: 'missing' })).toBeUndefined()
		expect(again.recent(CHAT, 5).map(m => m.message?.conversation)).toEqual(['second', 'Kal 5 baje milte hain'])
		again.delete(CHAT, first.key.id)
		expect(again.count()).toBe(1)
		again.close()
		expect(again.count()).toBe(0)
		await fs.rm(dir, { recursive: true, force: true })
	})

	it('drops the oldest over max and anything past the ttl', async () => {
		let time = 1000
		const store = await createMessageStore(':memory:', { max: 3, ttlMs: 500, now: () => time })
		for (let i = 0; i < 5; i++) {
			time += 10
			store.save(text(`m${i}`))
		}

		store.prune()
		expect(store.count()).toBe(3)
		expect(store.recent(CHAT, 10).map(m => m.message?.conversation)).toEqual(['m4', 'm3', 'm2'])
		time += 1000
		store.prune()
		expect(store.count()).toBe(0)
		store.close()
	})

	it('keeps media messages with binary fields and rejects a bad table name', async () => {
		const store = await createMessageStore(':memory:')
		const mediaKey = Buffer.from('0123456789abcdef0123456789abcdef')
		const msg = { key: { remoteJid: CHAT, id: 'IMG1' }, message: { imageMessage: { mediaKey, mimetype: 'image/jpeg', caption: 'hi' } } }
		expect(store.save(msg as any)).toBe(true)
		const back = store.load(CHAT, 'IMG1')
		expect(Buffer.from(back!.message!.imageMessage!.mediaKey!).equals(mediaKey)).toBe(true)
		expect(store.save({ key: { remoteJid: CHAT, id: 'X' } } as any)).toBe(false)
		store.close()
		await expect(createMessageStore(':memory:', { table: 'x; DROP' })).rejects.toMatchObject({ output: { statusCode: 400 } })
	})
})

describe('DexBaileys v1.9 outbox', () => {
	const makeSock = () => {
		const ev = new EventEmitter()
		const sent: any[] = []
		let fail = 0
		const sock = {
			ev,
			sendMessage: jest.fn(async (jid: string, content: any) => {
				if (fail > 0) {
					fail--
					throw new Error('Connection Closed')
				}

				sent.push({ jid, content })
				return { key: { id: `S${sent.length}` } } as any
			})
		}
		return { ev, sock, sent, failNext: (n: number) => (fail = n) }
	}

	it('queues while offline, survives a restart and sends in order when online', async () => {
		const dir = await tmp('outbox')
		const file = join(dir, 'outbox.json')
		const a = makeSock()
		const box = createOutbox(a.sock, { file, gapMs: 0 })
		expect((await box.send(CHAT, { text: 'one' })).status).toBe('queued')
		expect((await box.send(CHAT, { image: Buffer.from('img'), caption: 'two' } as any)).status).toBe('queued')
		expect(box.size()).toBe(2)
		expect(a.sock.sendMessage).not.toHaveBeenCalled()
		box.stop()

		// "restart": a new outbox reads the file
		const b = makeSock()
		const box2 = createOutbox(b.sock, { file, gapMs: 0 })
		await box2.ready
		expect(box2.size()).toBe(2)
		const flushed = jest.fn()
		box2.on('flushed', flushed)
		b.ev.emit('connection.update', { connection: 'open' })
		await box2.flush()
		expect(b.sent.map(s => s.content.text || s.content.caption)).toEqual(['one', 'two'])
		expect(Buffer.isBuffer(b.sent[1].content.image)).toBe(true)
		expect(b.sent[1].content.image.toString()).toBe('img')
		expect(flushed).toHaveBeenCalledWith(2)
		expect(box2.size()).toBe(0)
		expect(JSON.parse(await fs.readFile(file, 'utf8'))).toEqual([])
		box2.stop()
		await fs.rm(dir, { recursive: true, force: true })
	})

	it('sends straight away when online, queues a failed send and retries it', async () => {
		const s = makeSock()
		const box = createOutbox(s.sock, { gapMs: 0 })
		s.ev.emit('connection.update', { connection: 'open' })
		expect((await box.send(CHAT, { text: 'direct' })).status).toBe('sent')
		s.failNext(1)
		expect((await box.send(CHAT, { text: 'retry me' })).status).toBe('queued')
		expect(box.pending()[0]!.attempts).toBe(1)
		expect(await box.flush()).toBe(1)
		expect(s.sent.map(x => x.content.text)).toEqual(['direct', 'retry me'])
		box.stop()
	})

	it('drops after maxAttempts, drops old ones, can cancel and refuses when full', async () => {
		let time = 0
		const s = makeSock()
		const dropped = jest.fn()
		const box = createOutbox(s.sock, { gapMs: 0, maxAttempts: 2, maxPending: 2, maxAgeMs: 1000, now: () => time })
		box.on('dropped', dropped)
		await box.send(CHAT, { text: 'a' })
		const second = await box.send(CHAT, { text: 'b' })
		await expect(box.send(CHAT, { text: 'c' })).rejects.toMatchObject({ output: { statusCode: 429 } })
		expect(await box.cancel((second as any).id)).toBe(true)
		expect(await box.cancel('nope')).toBe(false)

		s.failNext(5)
		box.setOnline(true)
		await box.flush()
		await box.flush()
		expect(dropped).toHaveBeenCalledWith(expect.objectContaining({ content: { text: 'a' } }), 'too-many-attempts')
		expect(box.size()).toBe(0)

		s.failNext(0)
		box.setOnline(false)
		await box.send(CHAT, { text: 'old' })
		time = 5000
		box.setOnline(true)
		await box.flush()
		expect(dropped).toHaveBeenLastCalledWith(expect.objectContaining({ content: { text: 'old' } }), 'too-old')
		expect(s.sent).toHaveLength(0)
		box.stop()
		await expect(box.send(CHAT, { text: 'x' })).rejects.toMatchObject({ output: { statusCode: 410 } })
	})

	it('stops flushing when the connection closes again', async () => {
		const s = makeSock()
		const box = createOutbox(s.sock, { gapMs: 0 })
		await box.send(CHAT, { text: '1' })
		await box.send(CHAT, { text: '2' })
		s.sock.sendMessage.mockImplementationOnce(async () => {
			s.ev.emit('connection.update', { connection: 'close' })
			return { key: { id: 'S' } } as any
		})
		s.ev.emit('connection.update', { connection: 'open' })
		await box.flush()
		expect(box.size()).toBe(1)
		box.stop()
	})
})

describe('DexBaileys v1.9 webhook bridge', () => {
	const SECRET = 'a-very-long-secret-123'
	const makeSock = () => {
		const ev = new EventEmitter()
		return { ev, sendMessage: jest.fn(async (_jid: string, _content: any) => ({ key: { id: 'W1' } }) as any) }
	}

	const post = (port: number, path: string, body: any, headers: Record<string, string> = {}) =>
		fetch(`http://127.0.0.1:${port}${path}`, {
			method: 'POST',
			headers: { 'content-type': 'application/json', ...headers },
			body: typeof body === 'string' ? body : JSON.stringify(body)
		})

	it('refuses to start without a real secret or with a bad url', () => {
		const sock = makeSock()
		expect(() => createWebhook(sock, { secret: 'short' })).toThrow(/16 characters/)
		expect(() => createWebhook(sock, {} as any)).toThrow(/16 characters/)
		expect(() => createWebhook(sock, { secret: SECRET, url: 'ftp://x' })).toThrow(/http/)
		expect(sock.ev.listenerCount('messages.upsert')).toBe(0)
	})

	it('turns numbers and jids into a target', () => {
		expect(webhookTargetJid('+91 90000-00001')).toBe('919000000001@s.whatsapp.net')
		expect(webhookTargetJid(GROUP)).toBe(GROUP)
		expect(webhookTargetJid('hello')).toBeUndefined()
		expect(webhookTargetJid('123')).toBeUndefined()
		expect(webhookTargetJid(42)).toBeUndefined()
	})

	it('forwards incoming messages, signed, and skips own / status / history', async () => {
		const sock = makeSock()
		const calls: any[] = []
		const fakeFetch: any = async (url: string, init: any) => {
			calls.push({ url, init })
			return { ok: true, status: 200 }
		}
		const hook = createWebhook(sock, { secret: SECRET, url: 'https://shop.example/wa', fetch: fakeFetch })
		upsert(sock.ev, text('order status?'))
		upsert(sock.ev, text('mine', {}, { fromMe: true }))
		upsert(sock.ev, text('status', {}, { remoteJid: 'status@broadcast' }))
		sock.ev.emit('messages.upsert', { messages: [text('old history')], type: 'append' })
		await tick()
		expect(calls).toHaveLength(1)
		const { url, init } = calls[0]
		expect(url).toBe('https://shop.example/wa')
		const payload = JSON.parse(init.body)
		expect(payload).toMatchObject({ event: 'message', chat: CHAT, sender: CHAT, text: 'order status?', isGroup: false, type: 'conversation' })
		expect(init.headers['x-dex-signature']).toBe(signWebhookBody(init.body, SECRET))
		expect(init.body).not.toContain(SECRET)
		expect(hook.stats().forwarded).toBe(1)
		await hook.close()
		upsert(sock.ev, text('after close'))
		await tick()
		expect(calls).toHaveLength(1)
	})

	it('counts a failing webhook without throwing', async () => {
		const sock = makeSock()
		const errors: unknown[] = []
		const hook = createWebhook(sock, {
			secret: SECRET,
			url: 'https://shop.example/wa',
			fetch: (async () => ({ ok: false, status: 500 })) as any,
			onError: e => errors.push(e)
		})
		upsert(sock.ev, text('hi'))
		await tick()
		expect(hook.stats()).toMatchObject({ forwarded: 0, forwardFailed: 1 })
		expect(errors).toHaveLength(1)
		await hook.close()
	})

	it('POST /send needs the secret, validates the body and sends', async () => {
		const sock = makeSock()
		const hook = createWebhook(sock, { secret: SECRET, port: 0 })
		const port = await hook.listening!

		expect((await fetch(`http://127.0.0.1:${port}/health`)).status).toBe(200)
		expect((await post(port, '/send', { to: '919000000001', text: 'x' })).status).toBe(401)
		expect((await post(port, '/send', { to: '919000000001', text: 'x' }, { 'x-dex-secret': 'wrong-secret-wrong-123' })).status).toBe(401)
		expect(sock.sendMessage).not.toHaveBeenCalled()

		const ok = { 'x-dex-secret': SECRET }
		expect((await post(port, '/other', {}, ok)).status).toBe(404)
		expect((await post(port, '/send', '{not json', ok)).status).toBe(400)
		expect((await post(port, '/send', { to: 'abc', text: 'x' }, ok)).status).toBe(400)
		expect((await post(port, '/send', { to: '919000000001' }, ok)).status).toBe(400)
		expect((await post(port, '/send', { to: '919000000001', text: 'y'.repeat(70000) }, ok).catch(() => ({ status: 413 }))).status).toBe(413)

		const good = await post(port, '/send', { to: '+91 9000000001', text: 'Naya order #1024' }, ok)
		expect(good.status).toBe(200)
		expect(await good.json()).toEqual({ ok: true, to: '919000000001@s.whatsapp.net' })
		expect(sock.sendMessage).toHaveBeenCalledTimes(1)
		expect(sock.sendMessage).toHaveBeenCalledWith('919000000001@s.whatsapp.net', { text: 'Naya order #1024' })
		expect(hook.stats()).toMatchObject({ received: 1, rejected: 2 })
		await hook.close()
	})

	it('limits /send per minute, reports a failed send as 502 and can use a custom sender', async () => {
		let time = 0
		const sock = makeSock()
		const custom = jest.fn(async (_jid: string, _content: any) => {})
		const hook = createWebhook(sock, { secret: SECRET, port: 0, sendPerMinute: 2, now: () => time, send: custom })
		const port = await hook.listening!
		const ok = { 'x-dex-secret': SECRET }
		const body = { to: '919000000001', text: 'x' }
		expect((await post(port, '/send', body, ok)).status).toBe(200)
		expect((await post(port, '/send', body, ok)).status).toBe(200)
		expect((await post(port, '/send', body, ok)).status).toBe(429)
		time = 61_000
		custom.mockRejectedValueOnce(new Error('not connected'))
		const failed = await post(port, '/send', body, ok)
		expect(failed.status).toBe(502)
		expect(JSON.stringify(await failed.json())).not.toContain('not connected')
		expect(custom).toHaveBeenCalledTimes(3)
		expect(sock.sendMessage).not.toHaveBeenCalled()
		await hook.close()
	})
})
