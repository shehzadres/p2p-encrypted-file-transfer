export const MSG_TYPE_CONTROL = 0x00;
export const MSG_TYPE_HEADER = 0x01;
export const MSG_TYPE_CHUNK = 0x02;
export const MSG_TYPE_ACK = 0x03;
export const MSG_TYPE_NACK = 0x04;

export function encodeHeader(header) {
  const buf = new ArrayBuffer(1 + header.byteLength);
  new DataView(buf).setUint8(0, MSG_TYPE_HEADER);
  new Uint8Array(buf, 1).set(header);
  return buf;
}

export function encodeChunk(seq, ciphertext) {
  const buf = new ArrayBuffer(9 + ciphertext.byteLength);
  const view = new DataView(buf);
  view.setUint8(0, MSG_TYPE_CHUNK);
  view.setUint32(1, seq, false);
  view.setUint32(5, ciphertext.byteLength, false);
  new Uint8Array(buf, 9).set(ciphertext);
  return buf;
}

export function encodeAck(seq) {
  const buf = new ArrayBuffer(5);
  const view = new DataView(buf);
  view.setUint8(0, MSG_TYPE_ACK);
  view.setUint32(1, seq, false);
  return buf;
}

export function encodeNack(seq, reason = 1) {
  const buf = new ArrayBuffer(6);
  const view = new DataView(buf);
  view.setUint8(0, MSG_TYPE_NACK);
  view.setUint32(1, seq, false);
  view.setUint8(5, reason);
  return buf;
}

export function encodeControl(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const buf = new ArrayBuffer(1 + bytes.byteLength);
  new DataView(buf).setUint8(0, MSG_TYPE_CONTROL);
  new Uint8Array(buf, 1).set(bytes);
  return buf;
}

export function parseBinaryMessage(raw) {
  let buf;
  if (raw instanceof ArrayBuffer) {
    buf = raw;
  } else if (ArrayBuffer.isView(raw)) {
    buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  } else {
    return null;
  }
  if (buf.byteLength < 1) return null;

  const view = new DataView(buf);
  const type = view.getUint8(0);

  switch (type) {
    case MSG_TYPE_CONTROL: {
      if (buf.byteLength < 2) return null;
      try {
        const json = new TextDecoder().decode(new Uint8Array(buf, 1));
        return { type, data: JSON.parse(json) };
      } catch {
        return null;
      }
    }
    case MSG_TYPE_HEADER:
      return buf.byteLength === 25 ? { type, data: new Uint8Array(buf, 1) } : null;
    case MSG_TYPE_CHUNK: {
      if (buf.byteLength < 26) return null;
      const seq = view.getUint32(1, false);
      const cipherLength = view.getUint32(5, false);
      if (cipherLength < 17 || cipherLength !== buf.byteLength - 9) return null;
      return { type, data: { seq, ciphertext: new Uint8Array(buf, 9, cipherLength) } };
    }
    case MSG_TYPE_ACK:
      return buf.byteLength === 5 ? { type, data: { seq: view.getUint32(1, false) } } : null;
    case MSG_TYPE_NACK:
      return buf.byteLength === 6 ? { type, data: { seq: view.getUint32(1, false), reason: view.getUint8(5) } } : null;
    default:
      return null;
  }
}
