/**
 * Email this board: a Cloudflare Email Worker that hands each mail sent to
 * a Robis board's address to that board, signed. Plain JavaScript with no
 * packages: it reads the raw mail with the small MIME reader below, posts
 * it as JSON to ROBIS_URL with an HMAC-SHA256 signature made with
 * SIGNING_SECRET, and turns the mail away when Robis does. See README.md
 * for the free setup steps.
 *
 * Secrets (Worker settings, Variables and Secrets):
 *   ROBIS_URL       the board's hook address, as Robis shows it
 *   SIGNING_SECRET  the board's signing secret, shown once when it is made
 */

/** Robis reads at most this much JSON a mail. */
const BODY_MAX_BYTES = 10 * 1024 * 1024;
/** Parts of a multipart mail read at most, nested ones included. */
const PARTS_MAX = 100;
/** How deep multiparts nest before the rest is left unread. */
const DEPTH_MAX = 8;

export default {
  async email(message, env) {
    if (!env.ROBIS_URL || !env.SIGNING_SECRET) {
      message.setReject('This address is not set up yet.');
      return;
    }
    if (message.rawSize > BODY_MAX_BYTES) {
      message.setReject('This email is too large. Please send it without large attachments.');
      return;
    }
    const raw = new Uint8Array(await new Response(message.raw).arrayBuffer());
    const payload = await toPayload(message, raw);
    const body = fitted(payload);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = await sign(env.SIGNING_SECRET, `${timestamp}.${body}`);

    let response;
    try {
      response = await fetch(env.ROBIS_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-robis-timestamp': timestamp,
          'x-robis-signature': `sha256=${signature}`,
        },
        body,
      });
    } catch {
      message.setReject('This email could not be delivered just now. Please try again later.');
      return;
    }
    if (response.ok) return;
    if (response.status === 404) message.setReject('This address does not take email.');
    else if (response.status === 429)
      message.setReject('Too much email for now. Please try again later.');
    else if (response.status === 400) message.setReject('This email could not be read.');
    else message.setReject('This email could not be delivered just now. Please try again later.');
  },
};

/* ------------------------------------------------------------------ */
/* What Robis is sent                                                  */
/* ------------------------------------------------------------------ */

async function toPayload(message, raw) {
  const mail = parseEntity(binary(raw));
  const parts = { text: null, html: null, attachments: [] };
  collect(mail, parts, 0, { count: 0 });
  const header = (name) => mail.headers.get(name) ?? null;
  return {
    from: decodeWords(header('from') ?? '') || message.from,
    to: message.to,
    subject: decodeWords(header('subject') ?? ''),
    text: parts.text,
    html: parts.html,
    messageId: header('message-id')?.trim() || `<${await sha256Hex(raw)}@robis-email-worker>`,
    inReplyTo: header('in-reply-to'),
    references: header('references'),
    autoSubmitted: autoSubmitted(message, mail.headers),
    attachments: parts.attachments,
  };
}

/**
 * The Auto-Submitted header (RFC 3834) as sent, or what other auto-reply
 * marks say: a vacation reply's X-Autoreply, a list's Precedence of bulk
 * or junk, or a bounce's empty sender. Robis leaves such mail out.
 */
function autoSubmitted(message, headers) {
  const flag = headers.get('auto-submitted');
  if (flag) return flag.trim();
  if (headers.has('x-autoreply') || headers.has('x-autorespond')) return 'auto-replied';
  const precedence = (headers.get('precedence') ?? '').trim().toLowerCase();
  if (['bulk', 'junk', 'auto_reply'].includes(precedence)) return 'auto-generated';
  if (!message.from || message.from === '<>') return 'auto-generated';
  return null;
}

/** The JSON, with attachments left off (largest first) until it fits, each named in the text. */
function fitted(payload) {
  let body = JSON.stringify(payload);
  const files = [...payload.attachments].sort((a, b) => b.base64.length - a.base64.length);
  const left = [];
  while (new TextEncoder().encode(body).length > BODY_MAX_BYTES && files.length > 0) {
    left.push(files.shift());
    const kept = payload.attachments.filter((file) => !left.includes(file));
    const note = left.map((file) => `[Not attached: ${file.filename ?? 'a file'} (too large)]`);
    body = JSON.stringify({
      ...payload,
      text: [payload.text ?? '', '', ...note].join('\n').trim(),
      attachments: kept,
    });
  }
  return body;
}

async function sign(secret, text) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text));
  return hex(new Uint8Array(mac));
}

async function sha256Hex(bytes) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
}

function hex(bytes) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/* ------------------------------------------------------------------ */
/* A small MIME reader                                                 */
/* ------------------------------------------------------------------ */

/** Bytes as a string of the same length, one character a byte. */
function binary(bytes) {
  let out = '';
  for (let at = 0; at < bytes.length; at += 8192) {
    out += String.fromCharCode.apply(null, bytes.subarray(at, at + 8192));
  }
  return out;
}

/** A string of one character a byte, as the bytes it stands for. */
function bytesOf(text) {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) bytes[i] = text.charCodeAt(i) & 0xff;
  return bytes;
}

/** Text in a charset, or UTF-8 when the charset is not one the runtime knows. */
function decodeCharset(bytes, charset) {
  try {
    return new TextDecoder(charset || 'utf-8').decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

/** One entity: its headers (names in lower case, folded lines joined) and its body. */
function parseEntity(text) {
  const split = text.search(/\r?\n\r?\n/);
  const head = split === -1 ? text : text.slice(0, split);
  const body = split === -1 ? '' : text.slice(split).replace(/^\r?\n\r?\n/, '');
  const headers = new Map();
  for (const line of head.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    // Headers written in raw UTF-8 rather than encoded words are common.
    const value = decodeCharset(bytesOf(line.slice(colon + 1).trim()), 'utf-8');
    if (!headers.has(name)) headers.set(name, value);
  }
  return { headers, body };
}

/** A header's main value and its parameters: `text/plain; charset=utf-8`. */
function parseParams(value) {
  const [main, ...rest] = (value ?? '').split(';');
  const params = {};
  for (const part of rest) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const name = part.slice(0, eq).trim().toLowerCase().replace(/\*$/, '');
    let param = part
      .slice(eq + 1)
      .trim()
      .replace(/^"|"$/g, '');
    // RFC 2231: charset''percent-encoded
    const extended = /^([^']*)'[^']*'(.*)$/.exec(param);
    if (extended) {
      try {
        param = decodeCharset(bytesOf(percentDecoded(extended[2])), extended[1]);
      } catch {
        param = extended[2];
      }
    }
    params[name] = param;
  }
  return { value: main.trim().toLowerCase(), params };
}

/** `%E2%82%AC` as a string of one character a byte. */
function percentDecoded(text) {
  return text.replace(/%([0-9a-f]{2})/gi, (_, code) =>
    String.fromCharCode(Number.parseInt(code, 16)),
  );
}

/** `=?utf-8?B?...?=` and `=?utf-8?Q?...?=` words as the text they stand for. */
function decodeWords(text) {
  return text
    .replace(/\?=\s+=\?/g, '?==?')
    .replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi, (whole, charset, kind, data) => {
      try {
        const bytes =
          kind.toLowerCase() === 'b'
            ? bytesOf(atob(data))
            : bytesOf(quotedPrintable(data.replace(/_/g, ' ')));
        return decodeCharset(bytes, charset.split('*')[0]);
      } catch {
        return whole;
      }
    })
    .trim();
}

/** Quoted-printable as a string of one character a byte. */
function quotedPrintable(text) {
  return text
    .replace(/=\r?\n/g, '')
    .replace(/=([0-9a-f]{2})/gi, (_, code) => String.fromCharCode(Number.parseInt(code, 16)));
}

/** A part's body as a string of one character a byte, its transfer encoding undone. */
function decodedBody(entity) {
  const encoding = (entity.headers.get('content-transfer-encoding') ?? '').trim().toLowerCase();
  if (encoding === 'base64') {
    try {
      return atob(entity.body.replace(/[^A-Za-z0-9+/=]/g, ''));
    } catch {
      return '';
    }
  }
  if (encoding === 'quoted-printable') return quotedPrintable(entity.body);
  return entity.body;
}

/** The parts of a multipart body, by its boundary. */
function subparts(body, boundary) {
  const marker = `--${boundary}`;
  const pieces = body.split(marker);
  const parts = [];
  for (const piece of pieces.slice(1)) {
    if (piece.startsWith('--')) break;
    parts.push(piece.replace(/^[ \t]*\r?\n/, '').replace(/\r?\n$/, ''));
  }
  return parts;
}

/** The first plain text and HTML that are not attachments, and every file attached. */
function collect(entity, out, depth, seen) {
  seen.count += 1;
  if (seen.count > PARTS_MAX || depth > DEPTH_MAX) return;
  const type = parseParams(entity.headers.get('content-type') ?? 'text/plain');
  if (type.value.startsWith('multipart/') && type.params.boundary) {
    for (const part of subparts(entity.body, type.params.boundary)) {
      collect(parseEntity(part), out, depth + 1, seen);
    }
    return;
  }
  const disposition = parseParams(entity.headers.get('content-disposition') ?? '');
  const filename = disposition.params.filename ?? type.params.name ?? null;
  // A picture or document sent inline, with no name, is a file too.
  const isFile =
    disposition.value === 'attachment' || filename !== null || !type.value.startsWith('text/');
  if (isFile) out.attachments.push(fileOf(entity, type.value, filename));
  else readText(entity, type, out);
}

/** The first plain text and the first HTML, each in its own charset. */
function readText(entity, type, out) {
  const field = type.value === 'text/plain' ? 'text' : type.value === 'text/html' ? 'html' : null;
  if (field === null || out[field] !== null) return;
  out[field] = decodeCharset(bytesOf(decodedBody(entity)), type.params.charset);
}

/** A file, in base64 as Robis takes it. */
function fileOf(entity, contentType, filename) {
  const encoding = (entity.headers.get('content-transfer-encoding') ?? '').trim().toLowerCase();
  return {
    filename: filename ? decodeWords(filename) : null,
    contentType: contentType || 'application/octet-stream',
    // Already base64: passed on as it is, without decoding and encoding again.
    base64:
      encoding === 'base64'
        ? entity.body.replace(/[^A-Za-z0-9+/=]/g, '')
        : btoa(decodedBody(entity)),
  };
}
