import type { proto } from '../../WAProto/index.js'
import type { AnyMessageContent, MiscMessageGenerationOptions, NativeFlowButton, WAMessage } from '../Types'
import { normalizeMessageContent } from './messages'
import { type ReplyResult, waitForReply, type WaitForReplyOptions } from './dex-smart'

/* ------------------------------------------------------------------ */
/* DexBaileys v1.10 - easy buttons                                      */
/* One call for every button kind, with a numbered text menu when     */
/* WhatsApp does not show the buttons.                                 */
/* ------------------------------------------------------------------ */

/** a button in any of the common shapes: a plain string, `{ id, text }`, `{ url }`, `{ copy }`, `{ call }`, `{ sections }` or a raw `{ name, buttonParamsJson }` */
export type EasyButton = string | NativeFlowButton | { buttonText?: string; [key: string]: any }

export type EasyButtonsContent = {
	text?: string
	caption?: string
	title?: string
	subtitle?: string
	footer?: string
	image?: any
	video?: any
	document?: any
	mimetype?: string
	fileName?: string
	mentions?: string[]
	contextInfo?: proto.IContextInfo
	/** the buttons; `interactiveButtons` and `nativeFlow` are accepted as other names for the same list */
	buttons?: EasyButton[] | EasyButton
	interactiveButtons?: EasyButton[] | EasyButton
	nativeFlow?: EasyButton[] | EasyButton
	/** what to do when the button message cannot be sent. Default 'text': a numbered text menu */
	fallback?: 'text' | 'none'
}

type Sender = {
	sendMessage: (jid: string, content: AnyMessageContent, options?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>
}

const isRaw = (b: any) => !!b && typeof b === 'object' && typeof b.name === 'string' && typeof b.buttonParamsJson === 'string'

const parse = (json: unknown): any => {
	if (typeof json !== 'string') return json && typeof json === 'object' ? json : {}
	try {
		return JSON.parse(json) || {}
	} catch {
		return {}
	}
}

/** turn one button of any accepted shape into a DexBaileys nativeFlow button; undefined when it is not usable */
export const toNativeFlowButton = (button: EasyButton): NativeFlowButton | undefined => {
	if (typeof button === 'string') return button.trim() ? { id: button, text: button } : undefined
	if (!button || typeof button !== 'object') return undefined
	if (isRaw(button)) return { name: (button as any).name, buttonParamsJson: (button as any).buttonParamsJson }
	const b = button as any
	const text: string = b.text || b.buttonText || b.displayText || b.display_text || ''
	const icon = typeof b.icon === 'string' ? b.icon : undefined
	if (Array.isArray(b.sections)) return { text, sections: b.sections, icon }
	if (b.copy !== null && b.copy !== undefined) return { text, copy: String(b.copy), icon }
	if (b.url !== null && b.url !== undefined) return { text, url: String(b.url), useWebview: b.useWebview, icon }
	if (b.call !== null && b.call !== undefined) return { text, call: String(b.call), icon }
	const id = b.id ?? b.buttonId
	if (id !== null && id !== undefined) return { text: text || String(id), id: String(id), icon }
	return undefined
}

/** normalize a list of buttons, dropping the unusable ones */
export const toNativeFlowButtons = (buttons: EasyButton[] | EasyButton | undefined): NativeFlowButton[] => {
	const list = buttons === undefined || buttons === null ? [] : Array.isArray(buttons) ? buttons : [buttons]
	return list.map(toNativeFlowButton).filter((b): b is NativeFlowButton => !!b)
}

/** the label a button shows */
export const buttonLabel = (button: EasyButton): string => {
	const b: any = toNativeFlowButton(button)
	if (!b) return ''
	if (isRaw(b)) {
		const p = parse(b.buttonParamsJson)
		return p.display_text || p.text || p.title || ''
	}

	return b.text || ''
}

export type ButtonChoice = {
	/** 1-based number in the text menu */
	number: number
	label: string
	/** what the bot receives when it is picked (button id / row id); undefined for link, copy and call buttons */
	id?: string
	kind: 'reply' | 'row' | 'url' | 'copy' | 'call' | 'other'
	/** link, code or phone number of an action button */
	value?: string
}

/** every pickable thing in a button list, in order: reply buttons, list rows and action buttons */
export const listButtonChoices = (buttons: EasyButton[] | EasyButton | undefined): ButtonChoice[] => {
	const out: ButtonChoice[] = []
	const add = (c: Omit<ButtonChoice, 'number'>) => out.push({ number: out.length + 1, ...c })
	const addRows = (sections: any[]) => {
		for (const section of sections || []) {
			for (const row of section?.rows || []) {
				const id = row?.id ?? row?.rowId ?? row?.title
				if (id !== undefined) add({ label: row.title || String(id), id: String(id), kind: 'row' })
			}
		}
	}

	for (const button of toNativeFlowButtons(buttons)) {
		const b: any = button
		if (isRaw(b)) {
			const p = parse(b.buttonParamsJson)
			const label = p.display_text || p.title || ''
			if (b.name === 'quick_reply') add({ label, id: String(p.id ?? label), kind: 'reply' })
			else if (b.name === 'single_select') addRows(p.sections)
			else if (b.name === 'cta_url') add({ label, kind: 'url', value: p.url })
			else if (b.name === 'cta_copy') add({ label, kind: 'copy', value: p.copy_code })
			else if (b.name === 'cta_call') add({ label, kind: 'call', value: p.phone_number })
			else add({ label, kind: 'other' })
		} else if ('sections' in b) addRows(b.sections)
		else if ('copy' in b) add({ label: b.text || 'Copy', kind: 'copy', value: b.copy })
		else if ('url' in b) add({ label: b.text || 'Open', kind: 'url', value: b.url })
		else if ('call' in b) add({ label: b.text || 'Call', kind: 'call', value: b.call })
		else add({ label: b.text || b.id, id: b.id, kind: 'reply' })
	}

	return out
}

const pickButtons = (content: EasyButtonsContent) => content.interactiveButtons ?? content.buttons ?? content.nativeFlow

/** the numbered text menu used when buttons cannot be shown; links, codes and numbers are written out so nothing is lost */
export const buttonsFallbackText = (content: EasyButtonsContent, buttons: EasyButton[] | EasyButton | undefined = pickButtons(content)): string => {
	const body = [content.title, content.caption ?? content.text].filter(Boolean).join('\n\n')
	const choices = listButtonChoices(buttons)
	const lines = choices.map(c => `${c.number}. ${c.label}${c.value ? `: ${c.value}` : ''}`)
	const hint = choices.some(c => c.id !== undefined) ? '_Number bhej kar chuno / reply with the number_' : ''
	return [body, lines.join('\n'), hint, content.footer].filter(Boolean).join('\n\n')
}

const MEDIA = ['image', 'video', 'document'] as const

const baseContent = (content: EasyButtonsContent) => {
	const out: any = {}
	const kind = MEDIA.find(k => content[k] !== undefined && content[k] !== null)
	const body = content.caption ?? content.text ?? ''
	if (kind) {
		const media = content[kind]
		out[kind] = typeof media === 'string' ? { url: media } : media?.buffer && Buffer.isBuffer(media.buffer) ? media.buffer : media
		if (content.mimetype) out.mimetype = content.mimetype
		if (content.fileName) out.fileName = content.fileName
		out.caption = body
	} else {
		out.text = body
	}

	if (content.mentions?.length) out.mentions = content.mentions
	if (content.contextInfo) out.contextInfo = content.contextInfo
	return { out, kind }
}

/** build the message content `sendMessage` takes for a button message */
export const buildButtonsContent = (content: EasyButtonsContent): AnyMessageContent => {
	const rows = toNativeFlowButtons(pickButtons(content))
	const { out, kind } = baseContent(content)
	if (!rows.length) {
		if (content.title) {
			const key = kind ? 'caption' : 'text'
			out[key] = [content.title, out[key]].filter(Boolean).join('\n\n')
		}

		return out
	}

	out.nativeFlow = rows
	if (content.title) out.title = content.title
	if (content.subtitle) out.subtitle = content.subtitle
	if (content.footer) out.footer = content.footer
	return out
}

export type SendButtonsResult = {
	message: WAMessage | undefined
	/** 'buttons' when the button message went out, 'text' when the numbered menu was sent instead, 'plain' when there were no buttons */
	sentAs: 'buttons' | 'text' | 'plain'
	choices: ButtonChoice[]
	/** why the buttons could not be sent, when sentAs is 'text' */
	error?: unknown
}

/**
 * Send a message with buttons in one call. Any button shape works.
 * When the button message cannot be sent, a numbered text menu goes out instead (unless `fallback: 'none'`).
 */
export const sendButtons = async (
	sock: Sender,
	jid: string,
	content: EasyButtonsContent,
	options?: MiscMessageGenerationOptions
): Promise<SendButtonsResult> => {
	const buttons = pickButtons(content)
	const choices = listButtonChoices(buttons)
	const built = buildButtonsContent(content)
	if (!(built as any).nativeFlow) {
		return { message: await sock.sendMessage(jid, built, options), sentAs: 'plain', choices }
	}

	try {
		return { message: await sock.sendMessage(jid, built, options), sentAs: 'buttons', choices }
	} catch (error) {
		if (content.fallback === 'none') throw error
		const text: any = { text: buttonsFallbackText(content, buttons) }
		if (content.mentions?.length) text.mentions = content.mentions
		return { message: await sock.sendMessage(jid, text, options), sentAs: 'text', choices, error }
	}
}

/** the id of the button or list row a user tapped; undefined when the message is not a button reply */
export const getButtonReplyId = (message: WAMessage | proto.IMessage | null | undefined): string | undefined => {
	const raw: any = message && 'message' in (message as any) ? (message as WAMessage).message : message
	const content = normalizeMessageContent(raw)
	if (!content) return undefined
	const flow = content.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson
	if (flow) {
		const p = parse(flow)
		const id = p.id ?? p.selectedId ?? p.selected_id ?? p.selectedRowId
		if (id !== undefined && id !== null && id !== '') return String(id)
	}

	return (
		content.buttonsResponseMessage?.selectedButtonId ||
		content.templateButtonReplyMessage?.selectedId ||
		content.listResponseMessage?.singleSelectReply?.selectedRowId ||
		undefined
	)
}

/** match what a user sent (a tap, a number from the text menu, or the label typed out) to one of the choices */
export const resolveButtonChoice = (choices: ButtonChoice[], message: WAMessage | undefined, text: string): ButtonChoice | undefined => {
	const pickable = choices.filter(c => c.id !== undefined)
	const tapped = getButtonReplyId(message)
	if (tapped !== undefined) return pickable.find(c => c.id === tapped)
	const typed = (text || '').trim()
	if (!typed) return undefined
	if (/^\d{1,3}$/.test(typed)) {
		const byNumber = choices.find(c => c.number === Number(typed))
		if (byNumber) return byNumber.id !== undefined ? byNumber : undefined
	}

	const lower = typed.toLowerCase()
	return pickable.find(c => c.id === typed) || pickable.find(c => c.label.trim().toLowerCase() === lower)
}

export type ChooseResult = ButtonChoice & { reply: ReplyResult; sentAs: SendButtonsResult['sentAs'] }

type Listener = { on: (event: any, listener: (arg: any) => void) => any; off: (event: any, listener: (arg: any) => void) => any }

/**
 * Send buttons and wait for the pick. Works whether the user taps a button,
 * sends the number from the text menu, or types the label. undefined when the time is up.
 */
export const chooseWithButtons = async (
	sock: Sender & { ev: Listener },
	jid: string,
	content: EasyButtonsContent,
	options: WaitForReplyOptions & { sendOptions?: MiscMessageGenerationOptions } = {}
): Promise<ChooseResult | undefined> => {
	const { sendOptions, filter, ...wait } = options
	const sent = await sendButtons(sock, jid, content, sendOptions)
	const reply = await waitForReply(sock.ev, jid, {
		...wait,
		filter: (message, text) => !!resolveButtonChoice(sent.choices, message, text) && (!filter || filter(message, text))
	})
	if (!reply) return undefined
	const choice = resolveButtonChoice(sent.choices, reply.message, reply.text)
	return choice ? { ...choice, reply, sentAs: sent.sentAs } : undefined
}
