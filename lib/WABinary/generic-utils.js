/*! DexBaileys v1.15.0 — DEX SHYAM TECH | Shyam Chaudhari | Official library: https://github.com/Dexsam07/DexBaileys */
import { Boom } from '@hapi/boom';
import { randomBytes } from 'crypto';
import { proto } from '../../WAProto/index.js';
import {} from './types.js';
// some extra useful utilities
const indexCache = new WeakMap();
export const getBinaryNodeChildren = (node, childTag) => {
    if (!node || !Array.isArray(node.content))
        return [];
    let index = indexCache.get(node);
    // Build the index once per node
    if (!index) {
        index = new Map();
        for (const child of node.content) {
            let arr = index.get(child.tag);
            if (!arr)
                index.set(child.tag, (arr = []));
            arr.push(child);
        }
        indexCache.set(node, index);
    }
    // Return first matching child
    return index.get(childTag) || [];
};
export const getBinaryNodeChild = (node, childTag) => {
    return getBinaryNodeChildren(node, childTag)[0];
};
export const getAllBinaryNodeChildren = ({ content }) => {
    if (Array.isArray(content)) {
        return content;
    }
    return [];
};
export const getBinaryNodeChildBuffer = (node, childTag) => {
    const child = getBinaryNodeChild(node, childTag)?.content;
    if (Buffer.isBuffer(child) || child instanceof Uint8Array) {
        return child;
    }
};
export const getBinaryNodeChildString = (node, childTag) => {
    const child = getBinaryNodeChild(node, childTag)?.content;
    if (Buffer.isBuffer(child) || child instanceof Uint8Array) {
        return Buffer.from(child).toString('utf-8');
    }
    else if (typeof child === 'string') {
        return child;
    }
};
export const getBinaryNodeChildUInt = (node, childTag, length) => {
    const buff = getBinaryNodeChildBuffer(node, childTag);
    if (buff) {
        return bufferToUInt(buff, length);
    }
};
export const assertNodeErrorFree = (node) => {
    const errNode = getBinaryNodeChild(node, 'error');
    if (errNode) {
        throw new Boom(errNode.attrs.text || 'Unknown error', { data: +errNode.attrs.code });
    }
};
export const reduceBinaryNodeToDictionary = (node, tag) => {
    const nodes = getBinaryNodeChildren(node, tag);
    const dict = nodes.reduce((dict, { attrs }) => {
        if (typeof attrs.name === 'string') {
            dict[attrs.name] = attrs.value || attrs.config_value;
        }
        else {
            dict[attrs.config_code] = attrs.value || attrs.config_value;
        }
        return dict;
    }, {});
    return dict;
};
export const getBinaryNodeMessages = ({ content }) => {
    const msgs = [];
    if (Array.isArray(content)) {
        for (const item of content) {
            if (item.tag === 'message') {
                msgs.push(proto.WebMessageInfo.decode(item.content).toJSON());
            }
        }
    }
    return msgs;
};
function bufferToUInt(e, t) {
    let a = 0;
    for (let i = 0; i < t; i++) {
        a = 256 * a + e[i];
    }
    return a;
}
const tabs = (n) => '\t'.repeat(n);
export function binaryNodeToString(node, i = 0) {
    if (!node) {
        return node;
    }
    if (typeof node === 'string') {
        return tabs(i) + node;
    }
    if (node instanceof Uint8Array) {
        return tabs(i) + Buffer.from(node).toString('hex');
    }
    if (Array.isArray(node)) {
        return node.map(x => tabs(i + 1) + binaryNodeToString(x, i + 1)).join('\n');
    }
    const children = binaryNodeToString(node.content, i + 1);
    const tag = `<${node.tag} ${Object.entries(node.attrs || {})
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => `${k}='${v}'`)
        .join(' ')}`;
    const content = children ? `>\n${children}\n${tabs(i)}</${node.tag}>` : '/>';
    return tag + content;
}
const SPECIAL_FLOW_NAMES = new Set([
    'mpm',
    'cta_catalog',
    'send_location',
    'call_permission_request',
    'wa_payment_transaction_details',
    'automated_greeting_message_view_catalog',
    'form_message',
    'payment_key_info'
]);
/**
 * The `biz` child node WhatsApp expects on a message stanza that carries
 * buttons, a list or native flow buttons. Without it the receiving client
 * drops the interactive part of the message.
 */
export const getBizBinaryNode = (message) => {
    const flowMessage = message.interactiveMessage?.nativeFlowMessage;
    const firstButtonName = flowMessage?.buttons?.[0]?.name || undefined;
    const qualityControl = {
        tag: 'quality_control',
        attrs: { decision_id: randomBytes(20).toString('hex'), source_type: 'third_party' },
        content: [{ tag: 'decision_source', attrs: { value: 'df' } }]
    };
    const attrs = {
        actual_actors: '2',
        host_storage: '2',
        privacy_mode_ts: `${Math.floor(Date.now() / 1000)}`
    };
    if (firstButtonName === 'review_and_pay' || firstButtonName === 'payment_info') {
        attrs.native_flow_name = firstButtonName === 'review_and_pay' ? 'order_details' : firstButtonName;
        return { tag: 'biz', attrs, content: [qualityControl] };
    }
    if (firstButtonName && SPECIAL_FLOW_NAMES.has(firstButtonName)) {
        const flowAttrs = firstButtonName === 'form_message' || firstButtonName === 'payment_key_info'
            ? { name: firstButtonName }
            : { v: '2', name: firstButtonName };
        return {
            tag: 'biz',
            attrs,
            content: [
                {
                    tag: 'interactive',
                    attrs: { type: 'native_flow', v: '1' },
                    content: [{ tag: 'native_flow', attrs: flowAttrs }]
                },
                qualityControl
            ]
        };
    }
    if (message.listMessage) {
        return { tag: 'biz', attrs, content: [{ tag: 'list', attrs: { v: '2', type: 'product_list' } }, qualityControl] };
    }
    if (message.interactiveMessage || message.buttonsMessage || message.templateMessage) {
        return {
            tag: 'biz',
            attrs,
            content: [
                {
                    tag: 'interactive',
                    attrs: { type: 'native_flow', v: '1' },
                    content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }]
                },
                qualityControl
            ]
        };
    }
    return { tag: 'biz', attrs, content: [qualityControl] };
};
/**
 * Repair the `biz` node a caller supplied through `additionalNodes` so an
 * interactive message always carries the shape current WhatsApp clients
 * render and make tappable: `interactive[type=native_flow v=1]` wrapping
 * `native_flow[v=9 name=mixed]` (special flows keep their own name).
 * Older button helper packages attach their own `biz` node; when its
 * `native_flow` version/name is missing or stale the phone shows the
 * buttons but taps do nothing, and the auto-added node used to be skipped
 * just because a `biz` node was already present. Extra children the caller
 * added (for example a `bot` node) are preserved.
 */
export const normalizeBizBinaryNode = (message, additionalNodes) => {
    const nodes = additionalNodes ? [...additionalNodes] : [];
    const isInteractive = !!(message.buttonsMessage ||
        message.listMessage ||
        message.templateMessage ||
        message.interactiveMessage?.nativeFlowMessage ||
        message.interactiveMessage?.carouselMessage);
    if (!isInteractive) {
        return nodes;
    }
    const expected = getBizBinaryNode(message);
    const index = nodes.findIndex(node => node.tag === 'biz');
    if (index === -1) {
        nodes.push(expected);
        return nodes;
    }
    const supplied = nodes[index];
    const suppliedChildren = Array.isArray(supplied.content) ? supplied.content : [];
    const expectedChildren = Array.isArray(expected.content) ? expected.content : [];
    const repairedChildren = [];
    for (const child of expectedChildren) {
        const existing = suppliedChildren.find(c => c.tag === child.tag);
        if (!existing) {
            repairedChildren.push(child);
        }
        else if (child.tag === 'interactive') {
            repairedChildren.push({
                ...existing,
                attrs: { ...existing.attrs, ...child.attrs },
                content: Array.isArray(child.content) ? child.content : existing.content
            });
        }
        else {
            repairedChildren.push(existing);
        }
    }
    for (const child of suppliedChildren) {
        if (!expectedChildren.some(c => c.tag === child.tag)) {
            repairedChildren.push(child);
        }
    }
    nodes[index] = {
        ...supplied,
        attrs: { ...expected.attrs, ...supplied.attrs, ...(expected.attrs.native_flow_name ? { native_flow_name: expected.attrs.native_flow_name } : {}) },
        content: repairedChildren
    };
    return nodes;
};
