import { jest } from '@jest/globals'
import { Boom } from '@hapi/boom'
import { execFileSync } from 'child_process'
import { EventEmitter } from 'events'
import { promises as fs, readFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { proto } from '../../../WAProto/index.js'
import { makeDexHelpers } from '../../Socket/dex'
import {
	classifyDisconnect,
	createGuard,
	createOfflineDrainWatch,
	createSyncKeyRequester,
	toVoiceNote,
	warmupLimit,
	waveformFromPcm
} from '../../Utils'

const sonata = readFileSync(join(process.cwd(), 'Media', 'sonata.mp3'))
const closeWith = (statusCode: number) => ({ connection: 'close', lastDisconnect: { error: new Boom('x', { statusCode }) } })

describe('DexBaileys v1.8 stability', () => {
	it('asks the phone for a missing sync key once only', async () => {
		const request = jest.fn(async (_ids: string[]) => 'id')
		let time = 0
		const requester = createSyncKeyRequester(request, { now: () => time, retryAfterMs: 1000 })
		expect(await requester.ask([])).toBe('none')
		expect(await requester.ask(['a', 'a', undefined])).toBe('requested')
		expect(request).toHaveBeenCalledWith(['a'])
		expect(await requester.ask(['a'])).toBe('already-asked')
		expect(await requester.ask(['a', 'b'])).toBe('requested')
		expect(request).toHaveBeenLastCalledWith(['b'])
		time = 2000
		expect(await requester.ask(['a'])).toBe('requested')
		expect(request).toHaveBeenCalledTimes(3)
	})

	it('lets a failed key request be tried again', async () => {
		const errors: unknown[] = []
		let fail = true
		const requester = createSyncKeyRequester(
			async () => {
				if (fail) throw new Error('offline')
			},
			{ onError: e => errors.push(e) }
		)
		expect(await requester.ask(['k'])).toBe('failed')
		expect(errors).toHaveLength(1)
		fail = false
		expect(await requester.ask(['k'])).toBe('requested')
	})

	it('the key request is a valid protocol message', () => {
		const keyId = Buffer.from('AAAAAGPU', 'base64')
		const bytes = proto.Message.encode({
			protocolMessage: {
				type: proto.Message.ProtocolMessage.Type.APP_STATE_SYNC_KEY_REQUEST,
				appStateSyncKeyRequest: { keyIds: [{ keyId }] }
			}
		}).finish()
		const back = proto.Message.decode(bytes)
		expect(back.protocolMessage?.type).toBe(7)
		expect(Buffer.from(back.protocolMessage!.appStateSyncKeyRequest!.keyIds![0]!.keyId!).equals(keyId)).toBe(true)
	})

	it('offline drain finishes once: on the server signal or on timeout', () => {
		const timers: { fn: () => void; ms: number; live: boolean }[] = []
		const tools = {
			timeoutMs: 500,
			setTimer: (fn: () => void, ms: number) => {
				const t = { fn, ms, live: true }
				timers.push(t)
				return t
			},
			clearTimer: (t: unknown) => {
				;(t as { live: boolean }).live = false
			}
		}
		const fire = () => timers.filter(t => t.live).forEach(t => ((t.live = false), t.fn()))

		const a: string[] = []
		const watchA = createOfflineDrainWatch(s => a.push(s), tools)
		watchA.touch() // before start: nothing armed
		expect(timers).toHaveLength(0)
		watchA.start()
		watchA.touch()
		expect(timers.filter(t => t.live)).toHaveLength(1)
		expect(watchA.complete()).toBe(true)
		fire()
		expect(watchA.complete()).toBe(false)
		expect(a).toEqual(['complete'])

		const b: string[] = []
		const watchB = createOfflineDrainWatch(s => b.push(s), tools)
		watchB.start()
		fire()
		watchB.complete()
		expect(b).toEqual(['timeout'])

		const c: string[] = []
		const watchC = createOfflineDrainWatch(s => c.push(s), tools)
		watchC.start()
		watchC.stop()
		fire()
		expect(c).toEqual([])
	})
})

describe('DexBaileys v1.8 anti-ban', () => {
	it('explains disconnect codes', () => {
		expect(classifyDisconnect(new Boom('x', { statusCode: 401 }))).toMatchObject({ reason: 'logged-out', action: 'relogin' })
		expect(classifyDisconnect(new Boom('x', { statusCode: 403 }))).toMatchObject({ action: 'stop', risk: 'high' })
		expect(classifyDisconnect(515)).toMatchObject({ action: 'reconnect-now', risk: 'none' })
		expect(classifyDisconnect(new Boom('x', { statusCode: 408 }))).toMatchObject({ action: 'reconnect', risk: 'none' })
		expect(classifyDisconnect(undefined)).toMatchObject({ reason: 'unknown', action: 'reconnect', code: undefined })
		expect(classifyDisconnect(new Boom('x', { statusCode: 999 })).message).toContain('999')
	})

	it('warm-up limit grows from start to max', () => {
		expect(warmupLimit(0)).toBe(20)
		expect(warmupLimit(7)).toBe(1000)
		expect(warmupLimit(100)).toBe(1000)
		const days = [0, 1, 2, 3, 4, 5, 6, 7].map(d => warmupLimit(d))
		for (let i = 1; i < days.length; i++) expect(days[i]!).toBeGreaterThan(days[i - 1]!)
		expect(warmupLimit(-5)).toBe(20)
		expect(warmupLimit(1, { startPerDay: 10, maxPerDay: 10 })).toBe(10)
	})

	const setup = (options: Parameters<typeof createGuard>[2] = {}) => {
		const ev = new EventEmitter()
		const sent: string[] = []
		const clock = { now: Date.UTC(2026, 0, 1, 10) }
		const sleeps: number[] = []
		const sock = {
			sendMessage: jest.fn(async (jid: string) => {
				sent.push(jid)
				return { key: { id: String(sent.length) } } as any
			})
		}
		const guard = createGuard(sock, ev, {
			now: () => clock.now,
			sleep: async ms => {
				sleeps.push(ms)
				clock.now += ms
			},
			random: () => 0,
			firstSeenAt: clock.now,
			...options
		})
		return { ev, sent, clock, sleeps, sock, guard }
	}

	it('keeps a gap, counts the day and enforces the warm-up limit', async () => {
		const { guard, sent, sleeps, clock } = setup({ startPerDay: 3, newChatsPerDay: 0 })
		await guard.send('a@s.whatsapp.net', { text: '1' })
		await guard.send('a@s.whatsapp.net', { text: '2' })
		await guard.send('b@s.whatsapp.net', { text: '3' })
		expect(sent).toHaveLength(3)
		expect(sleeps).toEqual([1500, 1500])
		await expect(guard.send('a@s.whatsapp.net', { text: '4' })).rejects.toMatchObject({ output: { statusCode: 429 } })
		expect(await guard.canSend('a@s.whatsapp.net')).toBe(false)
		const status = await guard.status()
		expect(status).toMatchObject({ sentToday: 3, limitToday: 3, ageDays: 0 })
		// next day: counter resets and the limit has grown
		clock.now += 24 * 60 * 60_000
		expect(await guard.canSend('a@s.whatsapp.net')).toBe(true)
		expect((await guard.status()).limitToday).toBeGreaterThan(3)
	})

	it('caps new chats but lets known chats through', async () => {
		const { guard, sent } = setup({ newChatsPerDay: 2 })
		await guard.markKnown('old@s.whatsapp.net')
		await guard.send('n1@s.whatsapp.net', { text: 'x' })
		await guard.send('n2@s.whatsapp.net', { text: 'x' })
		await expect(guard.send('n3@s.whatsapp.net', { text: 'x' })).rejects.toThrow(/new chats/)
		await guard.send('old@s.whatsapp.net', { text: 'x' })
		await guard.send('n1@s.whatsapp.net', { text: 'again' })
		expect(sent).toEqual(['n1@s.whatsapp.net', 'n2@s.whatsapp.net', 'old@s.whatsapp.net', 'n1@s.whatsapp.net'])
	})

	it('pauses on a danger disconnect and reports the level change', async () => {
		const levels: string[] = []
		const { guard, ev, clock, sent } = setup({ onLevel: s => levels.push(s.level), pauseMs: 60_000 })
		ev.emit('connection.update', closeWith(515))
		expect((await guard.status()).disconnectsLastHour).toBe(0)
		ev.emit('connection.update', closeWith(408))
		expect((await guard.status()).level).toBe('ok')
		ev.emit('connection.update', closeWith(403))
		const status = await guard.status()
		expect(status).toMatchObject({ level: 'danger', paused: true })
		expect(status.lastDisconnect?.reason).toBe('forbidden')
		expect(levels).toEqual(['danger'])
		await expect(guard.send('a@s.whatsapp.net', { text: 'x' })).rejects.toThrow(/paused/)
		clock.now += 61_000
		await guard.send('a@s.whatsapp.net', { text: 'x' })
		expect(sent).toHaveLength(1)
		guard.pause()
		expect(await guard.canSend('a@s.whatsapp.net')).toBe(false)
		guard.resume()
		expect(await guard.canSend('a@s.whatsapp.net')).toBe(true)
	})

	it('counts failed sends and a failing send does not block the next one', async () => {
		const { guard, ev, sock } = setup()
		sock.sendMessage.mockRejectedValueOnce(new Error('boom'))
		await expect(guard.send('a@s.whatsapp.net', { text: 'x' })).rejects.toThrow('boom')
		await guard.send('a@s.whatsapp.net', { text: 'y' })
		ev.emit('messages.update', [{ key: { fromMe: true }, update: { status: 0 } }, { key: { fromMe: false }, update: { status: 0 } }])
		const status = await guard.status()
		expect(status.failedSendsLastHour).toBe(2)
		expect(status.sentToday).toBe(1)
		guard.stop()
		ev.emit('connection.update', closeWith(403))
		expect((await guard.status()).level).not.toBe('danger')
	})

	it('remembers the first day and today in a file', async () => {
		const dir = await fs.mkdtemp(join(tmpdir(), 'dex-guard-'))
		const file = join(dir, 'guard.json')
		const first = setup({ file, firstSeenAt: undefined })
		await first.guard.send('a@s.whatsapp.net', { text: 'x' })
		await first.guard.idle()
		const second = setup({ file, firstSeenAt: undefined })
		second.clock.now = first.clock.now + 3 * 24 * 60 * 60_000
		const later = await second.guard.status()
		expect(later.ageDays).toBeGreaterThanOrEqual(3)
		expect(later.sentToday).toBe(0)
		const sameDay = setup({ file, firstSeenAt: undefined })
		sameDay.clock.now = first.clock.now + 60_000
		expect((await sameDay.guard.status()).sentToday).toBe(1)
		await fs.rm(dir, { recursive: true, force: true })
	})
})

describe('DexBaileys v1.8 voice note', () => {
	it('waveform bars follow the loudness', () => {
		const pcm = Buffer.alloc(64 * 10 * 2)
		for (let i = 0; i < 320; i++) pcm.writeInt16LE(1000, i * 2)
		for (let i = 320; i < 640; i++) pcm.writeInt16LE(-20000, i * 2)
		const bars = waveformFromPcm(pcm)
		expect(bars).toHaveLength(64)
		expect(bars[0]).toBe(5)
		expect(bars[63]).toBe(100)
		expect(Array.from(waveformFromPcm(Buffer.alloc(0)))).toEqual(new Array(64).fill(0))
	})

	it('turns an mp3 into ogg/opus mono with length and waveform', async () => {
		const voice = await toVoiceNote(sonata, { maxSeconds: 5 })
		expect(voice.data.subarray(0, 4).toString()).toBe('OggS')
		expect(voice.data.includes(Buffer.from('OpusHead'))).toBe(true)
		expect(voice.seconds).toBe(5)
		expect(voice.waveform).toHaveLength(64)
		expect(Math.max(...voice.waveform)).toBe(100)
		const dir = await fs.mkdtemp(join(tmpdir(), 'dex-voice-test-'))
		const file = join(dir, 'v.ogg')
		await fs.writeFile(file, voice.data)
		const probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,channels,sample_rate', '-of', 'csv=p=0', file]).toString().trim()
		expect(probe).toBe('opus,48000,1')
		await fs.rm(dir, { recursive: true, force: true })
	}, 60_000)

	it('gives clear errors for junk, empty input and missing ffmpeg', async () => {
		await expect(toVoiceNote(Buffer.alloc(0))).rejects.toMatchObject({ output: { statusCode: 400 } })
		await expect(toVoiceNote(Buffer.from('not audio at all'))).rejects.toMatchObject({ output: { statusCode: 422 } })
		await expect(toVoiceNote(sonata, { ffmpegPath: '/nope/ffmpeg' })).rejects.toMatchObject({ output: { statusCode: 501 } })
	}, 60_000)

	it('sock.sendVoiceNote sends ptt with the right fields', async () => {
		const calls: any[] = []
		const sock: any = {
			ev: new EventEmitter(),
			user: { id: '1@s.whatsapp.net' },
			groupMetadata: async () => ({}),
			sendMessage: async (jid: string, content: any, options: any) => {
				calls.push({ jid, content, options })
				return { key: { id: 'v1' } }
			}
		}
		const helpers = makeDexHelpers(sock, { debug() {}, info() {}, warn() {}, error() {}, trace() {}, child() { return this } } as any)
		await helpers.sendVoiceNote('2@s.whatsapp.net', sonata, { maxSeconds: 3, quoted: { key: { id: 'q' } } as any })
		expect(calls).toHaveLength(1)
		expect(calls[0].content).toMatchObject({ ptt: true, mimetype: 'audio/ogg; codecs=opus', seconds: 3 })
		expect(calls[0].content.audio.subarray(0, 4).toString()).toBe('OggS')
		expect(calls[0].options).toEqual({ quoted: { key: { id: 'q' } } })
		expect(typeof helpers.createGuard).toBe('function')
		expect(helpers.classifyDisconnect(401).reason).toBe('logged-out')
	}, 60_000)
})
