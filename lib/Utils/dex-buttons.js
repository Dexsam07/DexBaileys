/*! DexBaileys v1.15.0 — DEX SHYAM TECH | Shyam Chaudhari | Official library: https://github.com/Dexsam07/DexBaileys */
import { validateLimitedTimeOffer } from './interactive.js';
import { normalizeMessageContent } from './messages.js';
import { waitForReply } from './dex-smart.js';
const isRaw = (b) => !!b && typeof b === 'object' && typeof b.name === 'string' && typeof b.buttonParamsJson === 'string';
const parse = (json) => {
    if (typeof json !== 'string')
        return json && typeof json === 'object' ? json : {};
    try {
        return JSON.parse(json) || {};
    }
    catch {
        return {};
    }
};
/** turn one button of any accepted shape into a DexBaileys nativeFlow button; undefined when it is not usable */
export const toNativeFlowButton = (button) => {
    if (typeof button === 'string')
        return button.trim() ? { id: button, text: button } : undefined;
    if (!button || typeof button !== 'object')
        return undefined;
    if (isRaw(button))
        return { name: button.name, buttonParamsJson: button.buttonParamsJson };
    const b = button;
    const text = b.text || b.buttonText || b.displayText || b.display_text || '';
    const icon = typeof b.icon === 'string' ? b.icon : undefined;
    if (Array.isArray(b.sections))
        return { text, sections: b.sections, icon };
    if (b.copy !== null && b.copy !== undefined)
        return { text, copy: String(b.copy), icon };
    if (b.url !== null && b.url !== undefined)
        return { text, url: String(b.url), useWebview: b.useWebview, icon };
    if (b.call !== null && b.call !== undefined)
        return { text, call: String(b.call), icon };
    const id = b.id ?? b.buttonId;
    if (id !== null && id !== undefined)
        return { text: text || String(id), id: String(id), icon };
    return undefined;
};
/** normalize a list of buttons, dropping the unusable ones */
export const toNativeFlowButtons = (buttons) => {
    const list = buttons === undefined || buttons === null ? [] : Array.isArray(buttons) ? buttons : [buttons];
    return list.map(toNativeFlowButton).filter((b) => !!b);
};
/** the label a button shows */
export const buttonLabel = (button) => {
    const b = toNativeFlowButton(button);
    if (!b)
        return '';
    if (isRaw(b)) {
        const p = parse(b.buttonParamsJson);
        return p.display_text || p.text || p.title || '';
    }
    return b.text || '';
};
/** every pickable thing in a button list, in order: reply buttons, list rows and action buttons (the offer card, when given, comes last) */
export const listButtonChoices = (buttons, limitedTimeOffer) => {
    const out = [];
    const add = (c) => out.push({ number: out.length + 1, ...c });
    const addRows = (sections) => {
        for (const section of sections || []) {
            for (const row of section?.rows || []) {
                const id = row?.id ?? row?.rowId ?? row?.title;
                if (id !== undefined)
                    add({ label: row.title || String(id), id: String(id), kind: 'row' });
            }
        }
    };
    for (const button of toNativeFlowButtons(buttons)) {
        const b = button;
        if (isRaw(b)) {
            const p = parse(b.buttonParamsJson);
            const label = p.display_text || p.title || '';
            if (b.name === 'quick_reply')
                add({ label, id: String(p.id ?? label), kind: 'reply' });
            else if (b.name === 'single_select')
                addRows(p.sections);
            else if (b.name === 'cta_url')
                add({ label, kind: 'url', value: p.url });
            else if (b.name === 'cta_copy')
                add({ label, kind: 'copy', value: p.copy_code });
            else if (b.name === 'cta_call')
                add({ label, kind: 'call', value: p.phone_number });
            else
                add({ label, kind: 'other' });
        }
        else if ('sections' in b)
            addRows(b.sections);
        else if ('copy' in b)
            add({ label: b.text || 'Copy', kind: 'copy', value: b.copy });
        else if ('url' in b)
            add({ label: b.text || 'Open', kind: 'url', value: b.url });
        else if ('call' in b)
            add({ label: b.text || 'Call', kind: 'call', value: b.call });
        else
            add({ label: b.text || b.id, id: b.id, kind: 'reply' });
    }
    if (limitedTimeOffer) {
        const offer = validateLimitedTimeOffer(limitedTimeOffer);
        if (offer.copyCode)
            add({ label: offer.text, kind: 'copy', value: offer.copyCode });
        else
            add({ label: offer.text, kind: 'url', value: offer.url });
    }
    return out;
};
const pickButtons = (content) => content.interactiveButtons ?? content.buttons ?? content.nativeFlow;
/** the numbered text menu used when buttons cannot be shown; links, codes and numbers are written out so nothing is lost */
export const buttonsFallbackText = (content, buttons = pickButtons(content)) => {
    const body = [content.title, content.caption ?? content.text].filter(Boolean).join('\n\n');
    const choices = listButtonChoices(buttons, content.limitedTimeOffer);
    const lines = choices.map(c => `${c.number}. ${c.label}${c.value ? `: ${c.value}` : ''}`);
    const hint = choices.some(c => c.id !== undefined) ? '_Number bhej kar chuno / reply with the number_' : '';
    return [body, lines.join('\n'), hint, content.footer].filter(Boolean).join('\n\n');
};
const MEDIA = ['image', 'video', 'document'];
const baseContent = (content) => {
    const out = {};
    const kind = MEDIA.find(k => content[k] !== undefined && content[k] !== null);
    const body = content.caption ?? content.text ?? '';
    if (kind) {
        const media = content[kind];
        out[kind] = typeof media === 'string' ? { url: media } : media?.buffer && Buffer.isBuffer(media.buffer) ? media.buffer : media;
        if (content.mimetype)
            out.mimetype = content.mimetype;
        if (content.fileName)
            out.fileName = content.fileName;
        out.caption = body;
    }
    else {
        out.text = body;
    }
    if (content.mentions?.length)
        out.mentions = content.mentions;
    if (content.contextInfo)
        out.contextInfo = content.contextInfo;
    return { out, kind };
};
/** build the message content `sendMessage` takes for a button message (an invalid offer throws Boom 400) */
export const buildButtonsContent = (content) => {
    const offer = content.limitedTimeOffer ? validateLimitedTimeOffer(content.limitedTimeOffer) : undefined;
    const rows = toNativeFlowButtons(pickButtons(content));
    const { out, kind } = baseContent(content);
    if (!rows.length && !offer) {
        if (content.title) {
            const key = kind ? 'caption' : 'text';
            out[key] = [content.title, out[key]].filter(Boolean).join('\n\n');
        }
        return out;
    }
    out.nativeFlow = rows;
    if (offer)
        out.limitedTimeOffer = offer;
    if (content.title)
        out.title = content.title;
    if (content.subtitle)
        out.subtitle = content.subtitle;
    if (content.footer)
        out.footer = content.footer;
    return out;
};
/**
 * Send a message with buttons in one call. Any button shape works.
 * When the button message cannot be sent, a numbered text menu goes out instead (unless `fallback: 'none'`).
 */
export const sendButtons = async (sock, jid, content, options) => {
    const buttons = pickButtons(content);
    const choices = listButtonChoices(buttons, content.limitedTimeOffer);
    const built = buildButtonsContent(content);
    if (!built.nativeFlow) {
        return { message: await sock.sendMessage(jid, built, options), sentAs: 'plain', choices };
    }
    try {
        return { message: await sock.sendMessage(jid, built, options), sentAs: 'buttons', choices };
    }
    catch (error) {
        if (content.fallback === 'none')
            throw error;
        const text = { text: buttonsFallbackText(content, buttons) };
        if (content.mentions?.length)
            text.mentions = content.mentions;
        return { message: await sock.sendMessage(jid, text, options), sentAs: 'text', choices, error };
    }
};
/** the id of the button or list row a user tapped; undefined when the message is not a button reply */
export const getButtonReplyId = (message) => {
    const raw = message && 'message' in message ? message.message : message;
    const content = normalizeMessageContent(raw);
    if (!content)
        return undefined;
    const flow = content.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson;
    if (flow) {
        const p = parse(flow);
        const id = p.id ?? p.selectedId ?? p.selected_id ?? p.selectedRowId;
        if (id !== undefined && id !== null && id !== '')
            return String(id);
    }
    return (content.buttonsResponseMessage?.selectedButtonId ||
        content.templateButtonReplyMessage?.selectedId ||
        content.listResponseMessage?.singleSelectReply?.selectedRowId ||
        undefined);
};
/** match what a user sent (a tap, a number from the text menu, or the label typed out) to one of the choices */
export const resolveButtonChoice = (choices, message, text) => {
    const pickable = choices.filter(c => c.id !== undefined);
    const tapped = getButtonReplyId(message);
    if (tapped !== undefined)
        return pickable.find(c => c.id === tapped);
    const typed = (text || '').trim();
    if (!typed)
        return undefined;
    if (/^\d{1,3}$/.test(typed)) {
        const byNumber = choices.find(c => c.number === Number(typed));
        if (byNumber)
            return byNumber.id !== undefined ? byNumber : undefined;
    }
    const lower = typed.toLowerCase();
    return pickable.find(c => c.id === typed) || pickable.find(c => c.label.trim().toLowerCase() === lower);
};
/**
 * Send buttons and wait for the pick. Works whether the user taps a button,
 * sends the number from the text menu, or types the label. undefined when the time is up.
 */
export const chooseWithButtons = async (sock, jid, content, options = {}) => {
    const { sendOptions, filter, ...wait } = options;
    const sent = await sendButtons(sock, jid, content, sendOptions);
    const reply = await waitForReply(sock.ev, jid, {
        ...wait,
        filter: (message, text) => !!resolveButtonChoice(sent.choices, message, text) && (!filter || filter(message, text))
    });
    if (!reply)
        return undefined;
    const choice = resolveButtonChoice(sent.choices, reply.message, reply.text);
    return choice ? { ...choice, reply, sentAs: sent.sentAs } : undefined;
};
