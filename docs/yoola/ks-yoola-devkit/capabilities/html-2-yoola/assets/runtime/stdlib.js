// Platform-neutral codecs needed by the original save modules. No DOM or Node APIs.
export class Utf8Encoder {
  encode(value = "") {
    const result = [];
    for (const char of String(value)) {
      let cp = char.codePointAt(0);
      if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd;
      if (cp < 0x80) result.push(cp);
      else if (cp < 0x800) result.push(0xc0 | (cp >> 6), 0x80 | (cp & 63));
      else if (cp < 0x10000)
        result.push(
          0xe0 | (cp >> 12),
          0x80 | ((cp >> 6) & 63),
          0x80 | (cp & 63),
        );
      else
        result.push(
          0xf0 | (cp >> 18),
          0x80 | ((cp >> 12) & 63),
          0x80 | ((cp >> 6) & 63),
          0x80 | (cp & 63),
        );
    }
    return new Uint8Array(result);
  }
  get encoding() {
    return "utf-8";
  }
}
export class Utf8Decoder {
  constructor(label = "utf-8", options = {}) {
    if (!/^utf-?8$/i.test(label)) throw Error("Only UTF-8 is supported");
    this.fatal = !!options.fatal;
  }
  decode(input = new Uint8Array()) {
    const bytes = ArrayBuffer.isView(input)
        ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
        : new Uint8Array(input),
      chars = [];
    for (let i = 0; i < bytes.length; ) {
      const start = i,
        first = bytes[i++];
      if (first < 128) {
        chars.push(String.fromCharCode(first));
        continue;
      }
      let count =
          first >= 0xf0 && first <= 0xf4
            ? 3
            : first >= 0xe0 && first <= 0xef
              ? 2
              : first >= 0xc2 && first <= 0xdf
                ? 1
                : 0,
        cp = first & (count === 3 ? 7 : count === 2 ? 15 : 31),
        valid = !!count && i + count <= bytes.length;
      for (let j = 0; j < count && valid; j++) {
        const b = bytes[i++];
        if ((b & 0xc0) !== 0x80) valid = false;
        cp = (cp << 6) | (b & 63);
      }
      if (
        cp > 0x10ffff ||
        (cp >= 0xd800 && cp <= 0xdfff) ||
        (count === 2 && cp < 0x800) ||
        (count === 3 && cp < 0x10000)
      )
        valid = false;
      if (!valid) {
        if (this.fatal) throw TypeError("Invalid UTF-8");
        chars.push("\ufffd");
        i = start + 1;
      } else chars.push(String.fromCodePoint(cp));
    }
    return chars.join("");
  }
  get encoding() {
    return "utf-8";
  }
}
const alphabet =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
export function b64encode(binary) {
  let result = "";
  for (let i = 0; i < binary.length; i += 3) {
    const a = binary.charCodeAt(i),
      b = binary.charCodeAt(i + 1),
      c = binary.charCodeAt(i + 2);
    if (a > 255 || b > 255 || c > 255) throw TypeError("Invalid binary string");
    const n = (a << 16) | ((b || 0) << 8) | (c || 0);
    result +=
      alphabet[(n >>> 18) & 63] +
      alphabet[(n >>> 12) & 63] +
      (i + 1 < binary.length ? alphabet[(n >>> 6) & 63] : "=") +
      (i + 2 < binary.length ? alphabet[n & 63] : "=");
  }
  return result;
}
export function b64decode(value) {
  const s = String(value).replace(/\s/g, "");
  if (/[^A-Za-z0-9+/=]/.test(s) || s.length % 4 === 1)
    throw TypeError("Invalid base64");
  let result = "",
    buffer = 0,
    bits = 0;
  for (const ch of s.replace(/=+$/, "")) {
    buffer = (buffer << 6) | alphabet.indexOf(ch);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      result += String.fromCharCode((buffer >> bits) & 255);
    }
  }
  return result;
}
const decode = (s) => decodeURIComponent(s.replace(/\+/g, " "));
export class QueryParams {
  constructor(value = "") {
    this.entriesList = String(value)
      .replace(/^\?/, "")
      .split("&")
      .filter(Boolean)
      .map((pair) => {
        const at = pair.indexOf("=");
        return at < 0
          ? [decode(pair), ""]
          : [decode(pair.slice(0, at)), decode(pair.slice(at + 1))];
      });
  }
  get(key) {
    return this.entriesList.find((p) => p[0] === key)?.[1] ?? null;
  }
  getAll(key) {
    return this.entriesList.filter((p) => p[0] === key).map((p) => p[1]);
  }
  has(key) {
    return this.entriesList.some((p) => p[0] === key);
  }
  set(key, value) {
    this.delete(key);
    this.append(key, value);
  }
  append(key, value) {
    this.entriesList.push([String(key), String(value)]);
  }
  delete(key) {
    this.entriesList = this.entriesList.filter((p) => p[0] !== key);
  }
  toString() {
    return this.entriesList
      .map(([k, v]) => encodeURIComponent(k) + "=" + encodeURIComponent(v))
      .join("&");
  }
  *[Symbol.iterator]() {
    yield* this.entriesList;
  }
}
export class ResourceURL {
  constructor(value, base) {
    value = String(value);
    if (!/^[a-z][\w+.-]*:/i.test(value)) {
      if (!base) throw TypeError("Relative URL requires a base");
      const b = new ResourceURL(base);
      value =
        b.origin +
        (value.startsWith("/") ? "" : b.pathname.replace(/[^/]*$/, "")) +
        value;
    }
    const m = value.match(
      /^([\w+.-]+:)(?:\/\/([^/?#]*))?([^?#]*)(\?[^#]*)?(#.*)?$/,
    );
    if (!m) throw TypeError("Invalid URL");
    this.protocol = m[1];
    this.host = m[2] || "";
    this.hostname = this.host.split(":")[0];
    this.origin = this.protocol + "//" + this.host;
    this.pathname = m[3] || "/";
    this.search = m[4] || "";
    this.hash = m[5] || "";
    this.searchParams = new QueryParams(this.search);
    this.href = this.origin + this.pathname + this.search + this.hash;
  }
  toString() {
    return this.href;
  }
}
