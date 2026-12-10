import type { GroupMetadata } from '../Types'
import { WAMessageStatus } from '../Types'

/** why a group status did not go out */
export type GroupStatusBlock = 'not-member' | 'admin-only' | 'community-parent' | 'refused' | 'send-failed'

export type GroupStatusResult = {
	jid: string
	/** group name when it was known */
	subject?: string
	ok: boolean
	/** id of the sent status message */
	id?: string
	reason?: GroupStatusBlock
	/** WhatsApp's error code when it refused the message */
	code?: string
	error?: string
}

export type SendResult = { refused: false } | { refused: true; code: string }

type UpdateEmitter = { on: (event: any, listener: (arg: any) => void) => unknown; off: (event: any, listener: (arg: any) => void) => unknown }

/**
 * After a send, wait a short time for WhatsApp to refuse the message.
 * WhatsApp answers a refused message with an error code; a message that is accepted gets no such answer,
 * so "not refused inside the wait" is the best a client can know.
 */
export const waitForSendResult = (ev: UpdateEmitter, messageId: string, timeoutMs = 4000): Promise<SendResult> =>
	new Promise(resolve => {
		const finish = (result: SendResult) => {
			clearTimeout(timer)
			ev.off('messages.update', onUpdate)
			resolve(result)
		}

		const onUpdate = (updates: { key?: { id?: string | null }; update?: { status?: number | null; messageStubParameters?: string[] | null } }[]) => {
			for (const item of updates || []) {
				if (item?.key?.id !== messageId || item.update?.status !== WAMessageStatus.ERROR) continue
				finish({ refused: true, code: String(item.update.messageStubParameters?.[0] ?? 'unknown') })
				return
			}
		}

		const timer = setTimeout(() => finish({ refused: false }), Math.max(0, timeoutMs))
		ev.on('messages.update', onUpdate)
	})

/**
 * Check from the group's own data whether a status can be posted there.
 * `isMe` says whether a participant is the logged-in account.
 */
export const groupStatusBlock = async (
	metadata: Pick<GroupMetadata, 'participants' | 'announce' | 'isCommunity' | 'isCommunityAnnounce'>,
	isMe: (participant: GroupMetadata['participants'][number]) => boolean | Promise<boolean>
): Promise<GroupStatusBlock | undefined> => {
	let me: GroupMetadata['participants'][number] | undefined
	for (const participant of metadata.participants || []) {
		if (await isMe(participant)) {
			me = participant
			break
		}
	}

	if (!me) return 'not-member'
	// the parent of a community holds no chat of its own
	if (metadata.isCommunity && !metadata.isCommunityAnnounce) return 'community-parent'
	if (metadata.announce && !me.admin) return 'admin-only'
	return undefined
}

const BLOCK_TEXT: Record<GroupStatusBlock, string> = {
	'not-member': 'this account is not a member of the group',
	'admin-only': 'only admins can send in this group and this account is not an admin',
	'community-parent': 'this is the parent of a community, it has no chat to post in',
	refused: 'WhatsApp refused the status',
	'send-failed': 'the status could not be sent'
}

/** one plain sentence for a result, ready to show to the bot owner */
export const describeGroupStatusResult = (result: GroupStatusResult) => {
	const name = result.subject || result.jid
	if (result.ok) return `${name}: sent`
	const why = result.reason ? BLOCK_TEXT[result.reason] : 'failed'
	const extra = result.code ? ` (code ${result.code})` : result.error ? ` (${result.error})` : ''
	return `${name}: ${why}${extra}`
}

// ---------------------------------------------------------------------------
// Channel status: the 24-hour status on a WhatsApp channel
// ---------------------------------------------------------------------------

/** StatusAttribution type for a status that belongs to a channel */
export const NEWSLETTER_STATUS_ATTRIBUTION = 9

const CHANNEL_STATUS_KEYS = ['extendedTextMessage', 'imageMessage', 'videoMessage', 'audioMessage', 'stickerMessage'] as const

export type ChannelStatusKind = 'text' | 'image' | 'video' | 'gif' | 'audio' | 'ptt' | 'sticker'

export type ChannelStatusResult = {
	jid: string
	ok: boolean
	id: string
	kind: ChannelStatusKind
	/** id WhatsApp gave the status, when it sent one */
	serverId?: string
	/** WhatsApp's error code when it refused */
	code?: string
	/** true when WhatsApp did not answer in time: the status may or may not be up */
	timedOut?: boolean
	error?: string
}

/**
 * Mark ready message content as a channel status and say what kind it is.
 * Only text, photo, video, audio / voice note and sticker can be a channel status.
 */
export const buildChannelStatusMessage = (inner: Record<string, any>): { message: Record<string, any>; kind: ChannelStatusKind } => {
	const content: Record<string, any> = { ...inner }
	if (typeof content.conversation === 'string' && !content.extendedTextMessage) {
		content.extendedTextMessage = { text: content.conversation }
		delete content.conversation
	}

	const key = CHANNEL_STATUS_KEYS.find(name => content[name])
	if (!key) throw new Error('a channel status can only be text, a photo, a video, audio or a sticker')
	content[key] = {
		...content[key],
		contextInfo: {
			...(content[key].contextInfo || {}),
			statusAttributions: [{ type: NEWSLETTER_STATUS_ATTRIBUTION }],
			featureEligibilities: { canBeReshared: true }
		}
	}
	const kind: ChannelStatusKind =
		key === 'extendedTextMessage'
			? 'text'
			: key === 'imageMessage'
				? 'image'
				: key === 'videoMessage'
					? content[key].gifPlayback
						? 'gif'
						: 'video'
					: key === 'audioMessage'
						? content[key].ptt
							? 'ptt'
							: 'audio'
						: 'sticker'
	return { message: content, kind }
}

/** The stanza WhatsApp expects for a channel status */
export const buildChannelStatusNode = (jid: string, id: string, kind: ChannelStatusKind, bytes: Uint8Array) => ({
	tag: 'status',
	attrs: { to: jid, id, type: kind === 'text' ? 'text' : 'media' },
	content: [{ tag: 'plaintext', attrs: (kind === 'text' ? {} : { mediatype: kind }) as Record<string, string>, content: bytes }]
})

/** Read WhatsApp's answer to a channel status */
export const readChannelStatusAck = (
	ack: { tag?: string; attrs?: Record<string, string> } | undefined
): Pick<ChannelStatusResult, 'ok' | 'serverId' | 'code' | 'error'> => {
	if (!ack || ack.tag !== 'ack') return { ok: false, error: 'WhatsApp sent an answer that is not an ack' }
	const error = ack.attrs?.error
	if (error !== undefined && error !== null && error !== '') {
		return { ok: false, code: String(error), error: `WhatsApp refused the channel status (code ${error})` }
	}

	return { ok: true, serverId: ack.attrs?.server_id || undefined }
}
