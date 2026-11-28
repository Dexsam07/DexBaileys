import { Boom } from '@hapi/boom'
import { spawn } from 'child_process'
import { promises as fs } from 'fs'
import { tmpdir } from 'os'
import { dirname, join } from 'path'
import type { AnyMessageContent, MiscMessageGenerationOptions, WAMessage } from '../Types'

/* ------------------------------------------------------------------ */
/* 1. stability: missing app state sync key                            */
/* ------------------------------------------------------------------ */

export type SyncKeyRequestResult = 'none' | 'already-asked' | 'requested' | 'failed'

/**
 * Asks the phone for app state sync keys this device does not have.
 * Every key id is asked for once only, unless `retryAfterMs` has passed.
 */
export const createSyncKeyRequester = (
	request: (keyIds: string[]) => Promise<unknown>,
	options: { retryAfterMs?: number; now?: () => number; onError?: (error: unknown) => void } = {}
) => {
	const retryAfterMs = options.retryAfterMs ?? 10 * 60_000
	const now = options.now ?? Date.now
	const asked = new Map<string, number>()

	const ask = async (keyIds: (string | undefined | null)[]): Promise<SyncKeyRequestResult> => {
		const ids = [...new Set(keyIds.filter((id): id is string => typeof id === 'string' && id.length > 0))]
		if (!ids.length) return 'none'
		const fresh = ids.filter(id => {
			const at = asked.get(id)
			return at === undefined || now() - at >= retryAfterMs
		})
		if (!fresh.length) return 'already-asked'
		// mark before sending so two parked collections do not both ask
		for (const id of fresh) asked.set(id, now())
		try {
			await request(fresh)
			return 'requested'
		} catch (error) {
			for (const id of fresh) asked.delete(id)
			options.onError?.(error)
			return 'failed'
		}
	}

	return { ask, asked: () => [...asked.keys()], reset: () => asked.clear() }
}

/* ------------------------------------------------------------------ */
/* 2. stability: offline drain watchdog                                */
/* ------------------------------------------------------------------ */

export type OfflineDrainStatus = 'complete' | 'timeout'

/**
 * After login the server replays what was missed while offline and then says "done".
 * If that "done" never arrives the socket would wait forever with its events held back.
 * This watch calls `onDone` exactly once: with 'complete' when the server finishes,
 * or with 'timeout' when nothing arrived for `timeoutMs`.
 */
export const createOfflineDrainWatch = (
	onDone: (status: OfflineDrainStatus) => void,
	options: {
		timeoutMs?: number
		setTimer?: (fn: () => void, ms: number) => unknown
		clearTimer?: (id: unknown) => void
	} = {}
) => {
	const timeoutMs = options.timeoutMs ?? 60_000
	const setTimer =
		options.setTimer ??
		((fn: () => void, ms: number) => {
			const timer = setTimeout(fn, ms)
			timer.unref?.()
			return timer
		})
	const clearTimer = options.clearTimer ?? ((id: unknown) => clearTimeout(id as NodeJS.Timeout))
	let timer: unknown
	let finished = false
	let started = false

	const clear = () => {
		if (timer !== undefined) {
			clearTimer(timer)
			timer = undefined
		}
	}

	const finish = (status: OfflineDrainStatus) => {
		if (finished) return false
		finished = true
		clear()
		onDone(status)
		return true
	}

	const arm = () => {
		clear()
		if (timeoutMs > 0) timer = setTimer(() => finish('timeout'), timeoutMs)
	}

	return {
		/** call once logged in */
		start: () => {
			if (finished || started) return
			started = true
			arm()
		},
		/** call for every offline stanza received, pushes the deadline forward */
		touch: () => {
			if (started && !finished) arm()
		},
		/** call when the server says the offline replay is over */
		complete: () => finish('complete'),
		stop: () => {
			finished = true
			clear()
		},
		isFinished: () => finished
	}
}

/* ------------------------------------------------------------------ */
/* 3. anti-ban: why did it disconnect                                  */
/* ------------------------------------------------------------------ */

export type DisconnectAction = 'reconnect' | 'reconnect-now' | 'wait' | 'relogin' | 'stop'
export type DisconnectRisk = 'none' | 'low' | 'high'

export type DisconnectInfo = {
	code?: number
	reason: string
	action: DisconnectAction
	risk: DisconnectRisk
	/** a plain sentence fit for a log or an owner message */
	message: string
}

const DISCONNECT_TABLE: Record<number, Omit<DisconnectInfo, 'code'>> = {
	401: { reason: 'logged-out', action: 'relogin', risk: 'low', message: 'The phone logged this device out. Link it again.' },
	403: { reason: 'forbidden', action: 'stop', risk: 'high', message: 'WhatsApp refused this account. It may be banned or restricted. Do not keep reconnecting.' },
	405: { reason: 'old-version', action: 'reconnect', risk: 'none', message: 'WhatsApp rejected the web version. Reconnect to pick up the current one.' },
	408: { reason: 'timed-out', action: 'reconnect', risk: 'none', message: 'The connection timed out. Reconnecting is safe.' },
	411: { reason: 'multidevice-mismatch', action: 'relogin', risk: 'none', message: 'Multi-device mismatch. Link the device again.' },
	428: { reason: 'connection-closed', action: 'reconnect', risk: 'none', message: 'The connection closed. Reconnecting is safe.' },
	429: { reason: 'rate-limited', action: 'wait', risk: 'high', message: 'WhatsApp is rate limiting this account. Slow down and wait before reconnecting.' },
	440: { reason: 'replaced', action: 'stop', risk: 'low', message: 'Another session of the same login took over. Run only one copy of the bot.' },
	463: { reason: 'reachout-limited', action: 'wait', risk: 'high', message: 'WhatsApp is limiting messages to new chats from this account. Stop messaging strangers for a while.' },
	500: { reason: 'bad-session', action: 'relogin', risk: 'low', message: 'The saved session is damaged. Delete it and link again.' },
	503: { reason: 'service-unavailable', action: 'wait', risk: 'none', message: 'WhatsApp is unavailable right now. Wait and reconnect.' },
	515: { reason: 'restart-required', action: 'reconnect-now', risk: 'none', message: 'WhatsApp asked for a restart, normal right after linking.' }
}

/** Read a `connection.update` close error (or a status code) and say what it means and what to do */
export const classifyDisconnect = (error: unknown): DisconnectInfo => {
	const raw =
		typeof error === 'number'
			? error
			: (error as { output?: { statusCode?: unknown } })?.output?.statusCode ??
				(error as { statusCode?: unknown })?.statusCode
	const code = typeof raw === 'number' && Number.isFinite(raw) ? raw : undefined
	const known = code !== undefined ? DISCONNECT_TABLE[code] : undefined
	if (known) return { code, ...known }
	return {
		code,
		reason: 'unknown',
		action: 'reconnect',
		risk: 'low',
		message: code === undefined ? 'The connection closed without a reason.' : `The connection closed with code ${code}.`
	}
}

/* ------------------------------------------------------------------ */
/* 4. anti-ban: warm-up limit                                          */
/* ------------------------------------------------------------------ */

export type WarmupOptions = {
	/** messages allowed on the first day, default 20 */
	startPerDay?: number
	/** limit once warm-up is over, default 1000 */
	maxPerDay?: number
	/** days the warm-up lasts, default 7 */
	days?: number
}

/** Daily message limit for a number that is `ageDays` days old (0 = first day). Grows evenly up to `maxPerDay`. */
export const warmupLimit = (ageDays: number, options: WarmupOptions = {}) => {
	const start = Math.max(1, Math.floor(options.startPerDay ?? 20))
	const max = Math.max(start, Math.floor(options.maxPerDay ?? 1000))
	const days = Math.max(1, Math.floor(options.days ?? 7))
	const day = Math.max(0, Math.floor(Number.isFinite(ageDays) ? ageDays : 0))
	if (day >= days) return max
	// geometric growth: day 0 = start, day `days` = max
	return Math.min(max, Math.round(start * Math.pow(max / start, day / days)))
}

/* ------------------------------------------------------------------ */
/* 5. anti-ban: the guard                                              */
/* ------------------------------------------------------------------ */

export type GuardLevel = 'ok' | 'careful' | 'danger'

export type GuardStatus = {
	level: GuardLevel
	/** 0 to 100 */
	risk: number
	reasons: string[]
	paused: boolean
	pausedUntil?: number
	ageDays: number
	sentToday: number
	limitToday: number
	newChatsToday: number
	newChatLimit: number
	disconnectsLastHour: number
	failedSendsLastHour: number
	lastDisconnect?: DisconnectInfo
}

export type GuardOptions = WarmupOptions & {
	/** when this number was first linked (ms). Without it, or a `file`, the guard counts from its first run */
	firstSeenAt?: number
	/** JSON file that remembers the first-linked day and today's counters across restarts */
	file?: string
	/** how many chats never messaged before may be opened per day, default 15 */
	newChatsPerDay?: number
	/** gap between two sends in ms, default 1500 */
	minDelayMs?: number
	/** extra random gap in ms, default 1500 */
	jitterMs?: number
	/** how long sending stays paused after a danger signal, default 30 minutes */
	pauseMs?: number
	/** called when the level changes */
	onLevel?: (status: GuardStatus) => void
	now?: () => number
	sleep?: (ms: number) => Promise<void>
	random?: () => number
}

type GuardEvents = {
	on: (event: any, listener: (arg: any) => void) => void
	off: (event: any, listener: (arg: any) => void) => void
}

type GuardSender = {
	sendMessage: (
		jid: string,
		content: AnyMessageContent,
		options?: MiscMessageGenerationOptions
	) => Promise<WAMessage | undefined>
}

type GuardState = { firstSeenAt: number; day: string; sent: number; chats: string[]; known: string[] }

const HOUR = 60 * 60_000
const DAY = 24 * HOUR
const MAX_KNOWN_CHATS = 5000

const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10)

/**
 * A sending guard for bot numbers: warm-up limit for a new number, a cap on new chats per day,
 * human-like gaps, and an automatic pause when WhatsApp shows a warning sign.
 * It lowers the risk of a ban. It cannot promise that a number will not be banned.
 */
export const createGuard = (sock: GuardSender, ev: GuardEvents, options: GuardOptions = {}) => {
	const now = options.now ?? Date.now
	const sleep = options.sleep ?? ((ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)))
	const random = options.random ?? Math.random
	const minDelayMs = options.minDelayMs ?? 1500
	const jitterMs = options.jitterMs ?? 1500
	const pauseMs = options.pauseMs ?? 30 * 60_000
	const newChatLimit = Math.max(0, Math.floor(options.newChatsPerDay ?? 15))

	const state: GuardState = { firstSeenAt: options.firstSeenAt ?? now(), day: dayKey(now()), sent: 0, chats: [], known: [] }
	let loaded = !options.file
	let loading: Promise<void> | undefined
	let saving: Promise<void> = Promise.resolve()
	let disconnects: number[] = []
	let failures: number[] = []
	let lastDisconnect: DisconnectInfo | undefined
	let pausedUntil = 0
	let manualPause = false
	let lastSend = -Infinity
	let chain: Promise<unknown> = Promise.resolve()
	let lastLevel: GuardLevel = 'ok'
	let stopped = false

	const load = async () => {
		if (loaded) return
		loading ??= (async () => {
			try {
				const saved = JSON.parse(await fs.readFile(options.file!, 'utf8')) as Partial<GuardState>
				if (typeof saved.firstSeenAt === 'number' && options.firstSeenAt === undefined) state.firstSeenAt = saved.firstSeenAt
				if (Array.isArray(saved.known)) state.known = saved.known.filter(j => typeof j === 'string')
				if (saved.day === state.day) {
					state.sent = typeof saved.sent === 'number' ? saved.sent : 0
					state.chats = Array.isArray(saved.chats) ? saved.chats.filter(j => typeof j === 'string') : []
				}
			} catch {
				// no file yet, or unreadable: start fresh
			}

			loaded = true
		})()
		await loading
	}

	const save = () => {
		if (!options.file) return saving
		const file = options.file
		saving = saving
			.then(async () => {
				await fs.mkdir(dirname(file), { recursive: true })
				const tmp = `${file}.tmp-${process.pid}`
				await fs.writeFile(tmp, JSON.stringify(state))
				await fs.rename(tmp, file)
			})
			.catch(() => {})
		return saving
	}

	const rollDay = () => {
		const today = dayKey(now())
		if (today !== state.day) {
			state.day = today
			state.sent = 0
			state.chats = []
		}
	}

	const prune = () => {
		const cutoff = now() - HOUR
		disconnects = disconnects.filter(at => at > cutoff)
		failures = failures.filter(at => at > cutoff)
	}

	const status = (): GuardStatus => {
		rollDay()
		prune()
		const ageDays = Math.max(0, Math.floor((now() - state.firstSeenAt) / DAY))
		const limitToday = warmupLimit(ageDays, options)
		const reasons: string[] = []
		let risk = 0

		if (lastDisconnect?.risk === 'high' && now() - (disconnects[disconnects.length - 1] ?? 0) < 6 * HOUR) {
			risk += 70
			reasons.push(lastDisconnect.message)
		}

		if (disconnects.length >= 5) {
			risk += 25
			reasons.push(`${disconnects.length} disconnects in the last hour`)
		} else if (disconnects.length >= 3) {
			risk += 10
			reasons.push(`${disconnects.length} disconnects in the last hour`)
		}

		if (failures.length >= 5) {
			risk += 30
			reasons.push(`${failures.length} messages failed in the last hour`)
		} else if (failures.length >= 2) {
			risk += 10
			reasons.push(`${failures.length} messages failed in the last hour`)
		}

		if (state.sent >= limitToday) {
			risk += 20
			reasons.push(`today's limit of ${limitToday} messages is used up`)
		} else if (state.sent >= limitToday * 0.8) {
			risk += 10
			reasons.push(`close to today's limit of ${limitToday} messages`)
		}

		if (newChatLimit > 0 && state.chats.length >= newChatLimit) {
			risk += 10
			reasons.push(`today's limit of ${newChatLimit} new chats is used up`)
		}

		risk = Math.min(100, risk)
		const paused = manualPause || now() < pausedUntil
		return {
			level: risk >= 60 ? 'danger' : risk >= 25 ? 'careful' : 'ok',
			risk,
			reasons,
			paused,
			pausedUntil: now() < pausedUntil ? pausedUntil : undefined,
			ageDays,
			sentToday: state.sent,
			limitToday,
			newChatsToday: state.chats.length,
			newChatLimit,
			disconnectsLastHour: disconnects.length,
			failedSendsLastHour: failures.length,
			lastDisconnect
		}
	}

	const announce = () => {
		const current = status()
		if (current.level !== lastLevel) {
			lastLevel = current.level
			try {
				options.onLevel?.(current)
			} catch {
				// a listener must never break sending
			}
		}

		return current
	}

	const onConnection = (update: { connection?: string; lastDisconnect?: { error?: unknown } }) => {
		if (update?.connection !== 'close') return
		const info = classifyDisconnect(update.lastDisconnect?.error)
		// a restart right after linking is not a warning sign
		if (info.action === 'reconnect-now') return
		lastDisconnect = info
		disconnects.push(now())
		if (info.risk === 'high') pausedUntil = Math.max(pausedUntil, now() + pauseMs)
		announce()
	}

	const onUpdate = (updates: { key?: { fromMe?: boolean | null }; update?: { status?: number | null } }[]) => {
		let failed = false
		for (const item of updates || []) {
			// WAMessageStatus.ERROR = 0
			if (item?.key?.fromMe && item.update?.status === 0) {
				failures.push(now())
				failed = true
			}
		}

		if (failed) {
			prune()
			if (failures.length >= 5) pausedUntil = Math.max(pausedUntil, now() + pauseMs)
			announce()
		}
	}

	ev.on('connection.update', onConnection)
	ev.on('messages.update', onUpdate)

	/** why a message to `jid` may not go out right now, or undefined when it may */
	const blockedReason = (jid: string): string | undefined => {
		const current = status()
		if (manualPause) return 'sending is paused'
		if (current.paused) return 'sending is paused after a warning sign from WhatsApp'
		if (current.sentToday >= current.limitToday) return `today's limit of ${current.limitToday} messages is used up`
		if (
			newChatLimit > 0 &&
			!state.known.includes(jid) &&
			!state.chats.includes(jid) &&
			state.chats.length >= newChatLimit
		) {
			return `today's limit of ${newChatLimit} new chats is used up`
		}

		return undefined
	}

	const record = (jid: string) => {
		rollDay()
		state.sent++
		if (!state.known.includes(jid)) {
			if (!state.chats.includes(jid)) state.chats.push(jid)
			state.known.push(jid)
			if (state.known.length > MAX_KNOWN_CHATS) state.known.splice(0, state.known.length - MAX_KNOWN_CHATS)
		}
	}

	const send = <T = WAMessage | undefined>(
		jid: string,
		content: AnyMessageContent,
		sendOptions?: MiscMessageGenerationOptions
	): Promise<T> => {
		const run = async () => {
			if (stopped) throw new Boom('the guard was stopped', { statusCode: 499 })
			await load()
			const reason = blockedReason(jid)
			if (reason) throw new Boom(`guard: ${reason}`, { statusCode: 429, data: { guard: true, status: status() } })
			const wait = lastSend + minDelayMs + Math.floor(random() * Math.max(0, jitterMs)) - now()
			if (wait > 0) await sleep(wait)
			lastSend = now()
			try {
				const sent = await sock.sendMessage(jid, content, sendOptions)
				record(jid)
				void save()
				return sent as T
			} catch (error) {
				failures.push(now())
				throw error
			} finally {
				announce()
			}
		}

		const result = chain.then(run, run)
		chain = result.catch(() => {})
		return result
	}

	return {
		/** send through the guard: waits its turn, refuses with a 429 error when a limit or pause applies */
		send,
		/** would a message to this chat go out right now */
		canSend: async (jid: string) => {
			await load()
			return blockedReason(jid) === undefined
		},
		status: async () => {
			await load()
			return status()
		},
		/** mark chats as already known (for example everyone who wrote to the bot first) so they do not count as new */
		markKnown: async (...jids: string[]) => {
			await load()
			for (const jid of jids) {
				if (jid && !state.known.includes(jid)) state.known.push(jid)
			}

			void save()
		},
		pause: (ms?: number) => {
			if (ms && ms > 0) pausedUntil = Math.max(pausedUntil, now() + ms)
			else manualPause = true
		},
		resume: () => {
			manualPause = false
			pausedUntil = 0
		},
		idle: async () => {
			await chain
			await saving
		},
		stop: () => {
			stopped = true
			ev.off('connection.update', onConnection)
			ev.off('messages.update', onUpdate)
		}
	}
}

/* ------------------------------------------------------------------ */
/* 6. any audio -> a real voice note                                   */
/* ------------------------------------------------------------------ */

export type VoiceNoteOptions = {
	ffmpegPath?: string
	/** opus bitrate, default '32k' */
	bitrate?: string
	/** cut the audio after this many seconds */
	maxSeconds?: number
}

export type VoiceNote = {
	/** ogg/opus, mono, 48 kHz: what WhatsApp records itself */
	data: Buffer
	seconds: number
	/** 64 bars, each 0 to 100 */
	waveform: Uint8Array
	mimetype: 'audio/ogg; codecs=opus'
}

const WAVEFORM_BARS = 64
const PCM_RATE = 8000

const runAudioFfmpeg = (binary: string, args: string[]) =>
	new Promise<void>((resolve, reject) => {
		const child = spawn(binary, args, { stdio: ['ignore', 'ignore', 'pipe'] })
		let stderr = ''
		child.stderr.on('data', chunk => {
			stderr = (stderr + chunk).slice(-600)
		})
		child.on('error', () => reject(new Boom('ffmpeg is needed to make a voice note', { statusCode: 501 })))
		child.on('close', code =>
			code === 0
				? resolve()
				: reject(new Boom(`ffmpeg could not read this audio: ${stderr.trim()}`, { statusCode: 422 }))
		)
	})

/** 64 loudness bars (0 to 100) from signed 16-bit mono PCM */
export const waveformFromPcm = (pcm: Buffer, bars = WAVEFORM_BARS) => {
	const samples = Math.floor(pcm.length / 2)
	const out = new Uint8Array(bars)
	if (!samples) return out
	const block = Math.max(1, Math.floor(samples / bars))
	const levels: number[] = []
	for (let bar = 0; bar < bars; bar++) {
		const from = bar * block
		let sum = 0
		let count = 0
		for (let i = from; i < from + block && i < samples; i++) {
			sum += Math.abs(pcm.readInt16LE(i * 2))
			count++
		}

		levels.push(count ? sum / count : 0)
	}

	const peak = Math.max(...levels)
	if (peak <= 0) return out
	for (let bar = 0; bar < bars; bar++) out[bar] = Math.min(100, Math.floor((levels[bar]! / peak) * 100))
	return out
}

/**
 * Turn any audio (mp3, m4a, wav, a video's sound...) into a real WhatsApp voice note:
 * ogg/opus mono with its length and waveform, ready to send with `ptt: true`.
 */
export const toVoiceNote = async (input: Buffer, options: VoiceNoteOptions = {}): Promise<VoiceNote> => {
	if (!Buffer.isBuffer(input) || !input.length) {
		throw new Boom('a voice note needs audio data', { statusCode: 400 })
	}

	const binary = options.ffmpegPath ?? 'ffmpeg'
	const dir = await fs.mkdtemp(join(tmpdir(), 'dex-voice-'))
	try {
		const source = join(dir, 'in')
		const ogg = join(dir, 'out.ogg')
		const pcm = join(dir, 'out.pcm')
		await fs.writeFile(source, input)
		const limit = options.maxSeconds && options.maxSeconds > 0 ? ['-t', String(options.maxSeconds)] : []
		await runAudioFfmpeg(binary, [
			'-y', ...limit, '-i', source, '-vn', '-map_metadata', '-1',
			'-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', options.bitrate ?? '32k',
			'-application', 'voip', '-f', 'ogg', ogg
		])
		await runAudioFfmpeg(binary, [
			'-y', ...limit, '-i', source, '-vn', '-ac', '1', '-ar', String(PCM_RATE), '-f', 's16le', pcm
		])
		const [data, raw] = await Promise.all([fs.readFile(ogg), fs.readFile(pcm)])
		if (!data.length || raw.length < 2) {
			throw new Boom('this file has no sound in it', { statusCode: 422 })
		}

		return {
			data,
			seconds: Math.max(1, Math.round(raw.length / 2 / PCM_RATE)),
			waveform: waveformFromPcm(raw),
			mimetype: 'audio/ogg; codecs=opus'
		}
	} finally {
		await fs.rm(dir, { recursive: true, force: true }).catch(() => {})
	}
}
