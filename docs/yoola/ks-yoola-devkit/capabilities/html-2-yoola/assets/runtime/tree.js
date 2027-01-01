import { parseDocument } from "htmlparser2";
import * as select from "css-select";

let currentTree;
export const isFocusVisible=el=>!!el&&el===el.tree?.activeElement&&(el.tree.focusVisible!==false||el.name==='textarea'||(el.name==='input'&&!['button','submit','reset','checkbox','radio','range','color','file','image','hidden'].includes(el.type)));
const camel = (s) =>
  s.startsWith("--") ? s : s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const dash = (s) =>
  s.startsWith("--") ? s : s.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
const serialize = (n) =>
  n._kind === "text"
    ? n.data.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    : n._kind === "root"
      ? n._children.map(serialize).join("")
      : "<" +
        n.name +
        Object.entries(n.attribs)
          .map(
            ([k, v]) =>
              " " +
              k +
              '=\"' +
              String(v).replaceAll("&", "&amp;").replaceAll('\"', "&quot;") +
              '\"',
          )
          .join("") +
        ">" +
        n._children.map(serialize).join("") +
        "</" +
        n.name +
        ">";
export const adapter = {
  isTag: (n) => n?.nodeType === 1,
  getName: (n) => n.name,
  getChildren: (n) => n._children ?? [],
  getParent: (n) => n.parent,
  getSiblings: (n) => n.parent?._children ?? [n],
  getAttributeValue: (n, k) => n.attribs[k],
  hasAttrib: (n, k) => k in n.attribs,
  removeSubsets: (nodes) =>
    nodes.filter(
      (n) => !nodes.some((other) => other !== n && other.contains(n)),
    ),
  existsOne: (test, nodes) =>
    nodes.some((n) => test(n) || adapter.existsOne(test, n._children ?? [])),
  getText: (n) => n.text,
  equals: (a, b) => a === b,
};
const options = {
  adapter,
  cacheResults: false,
  pseudos: {
    "focus-visible": isFocusVisible,
    "focus-within": (el) => el.contains(el.tree?.activeElement),
    focus: (el) => el === el.tree?.activeElement,
    modal: (el) => el.modal,
    hover: () => false,
    active: el => el.tree.pressed?.has(el)??false,
  },
};
export class UiEvent {
  constructor(type, fields = {}) {
    Object.assign(
      this,
      {
        type,
        bubbles: true,
        cancelable: true,
        defaultPrevented: false,
        isTrusted: false,
      },
      fields,
    );
  }
  preventDefault() {
    this.defaultPrevented = true;
  }
  stopPropagation() {
    this.stopped = true;
  }
  stopImmediatePropagation() {
    this.stopped = true;
    this.immediate = true;
  }
}
export class UiNode {
  constructor(tree, name, attrs = {}, type = "tag", data = "") {
    this.tree = tree;
    this.name = name;
    this._kind = type;
    this._nodeType = type === 'text' ? 3 : type === 'root' ? 9 : type === 'comment' ? 8 : type === 'directive' ? 10 : 1;
    this._presentationWorld = undefined;
    this._selectorClasses = undefined;
    this.attribs = { ...attrs };
    this.data = data;
    this._children = [];
    this.parent = null;
    this.prev = null;
    this.next = null;
    this.events = {};
    this._scrollTop = 0;
    this._scrollLeft = 0;
    this.box = { x: 0, y: 0, width: 0, height: 0 };
    this.inline = {};
    this._value = attrs.value ?? "";
    this.paint = new Proxy(this.inline, {
      get: (obj, key) =>
        key === "setProperty"
          ? (k, v) => {
              if(obj[camel(k)]===String(v))return;
              obj[camel(k)] = String(v);
              this.inlineDirty(camel(k));
            }
          : key === "removeProperty"
            ? (k) => {
                if(!(camel(k) in obj))return;
                delete obj[camel(k)];
                this.inlineDirty(camel(k));
              }
            : key === "getPropertyValue"
              ? (k) => obj[camel(k)] ?? ""
              : key === "cssText"
                ? Object.entries(obj)
                    .map(([k, v]) => dash(k) + ":" + v)
                    .join(";")
                : (obj[key] ?? ""),
      set: (obj, key, value) => {
        if (key === "cssText") {
          this.setAttribute("style", value);
          return true;
        }
        if(obj[key]===String(value))return true;
        obj[key] = String(value);
        this.inlineDirty(key);
        return true;
      },
    });
    for (const [k, v] of Object.entries(attrs))
      if (k === "style") this.parseInline(v);
    this.dataset = new Proxy(
      {},
      {
        get: (_, key) => this.attribs["data-" + dash(String(key))],
        set: (_, key, value) => {
          this.setAttribute("data-" + dash(String(key)), value);
          return true;
        },
        deleteProperty: (_, key) => {
          this.removeAttribute("data-" + dash(String(key)));
          return true;
        },
        ownKeys: () =>
          Object.keys(this.attribs)
            .filter((k) => k.startsWith("data-"))
            .map((k) => camel(k.slice(5))),
        getOwnPropertyDescriptor: () => ({
          enumerable: true,
          configurable: true,
        }),
      },
    );
    this.tags = {
      add: (...names) => {
        const list = new Set(this.className.split(/\s+/).filter(Boolean));
        names.forEach((n) => list.add(n));
        this.className = [...list].join(" ");
      },
      remove: (...names) => {
        this.className = this.className
          .split(/\s+/)
          .filter((n) => !names.includes(n))
          .join(" ");
      },
      contains: (name) => this.className.split(/\s+/).includes(name),
      toggle: (name, force) => {
        const add = force ?? !this.tags.contains(name);
        this.tags[add ? "add" : "remove"](name);
        return add;
      },
      replace: (a, b) => {
        this.tags.remove(a);
        this.tags.add(b);
      },
    };
  }
  get scrollTop() {
    return this._scrollTop;
  }
  set scrollTop(value) {
    this.setScroll("_scrollTop", value);
  }
  get scrollLeft() {
    return this._scrollLeft;
  }
  set scrollLeft(value) {
    this.setScroll("_scrollLeft", value);
  }
  setScroll(key, value) {
    value = Math.max(0, Number(value) || 0);
    if (this[key] === value) return;
    if(key==='_scrollTop' && ['auto','scroll'].includes(this.computed?.overflowY || this.computed?.overflow))
    {
      this.tree.verticalMoves++;
      this.tree.noteVerticalScroll?.(this);
    }
    this[key] = value;
    this.tree.invalidateScroll();
    if (this.isConnected && !this._scrollQueued) {
      this._scrollQueued = true;
      Promise.resolve().then(() => {
        this._scrollQueued = false;
        if (this.isConnected)
          this.fire(new UiEvent("scroll", { bubbles: false }));
      });
    }
  }
  dirty() {
    if(this.isConnected)this.tree?.invalidate(this);
  }
  inlineDirty(key) {
    if(String(key).startsWith('--'))this.markSkin();
    if(!this.isConnected){this.tree?.host.invalidateStyle?.(this);return;}
    const visual=this.tree?.host.invalidateInline?.(this,key);
    if(!visual)this.tree?.host.invalidateStyle?.(this);
    this.tree?.host.noteMotion?.(this);
    if(visual){if(visual==='paint')this.tree.invalidatePaint();else this.tree.invalidateScroll();return;}
    if(this.tree?.host.moveAbsolute?.(this,key))return;
    if(['opacity','transform','transformOrigin','filter','boxShadow','backgroundColor','pointerEvents','visibility'].includes(key)) {
      this.computed=this.tree.host.styleOf?.(this)??this.computed;
      this.tree.invalidateScroll();
    } else this.tree?.invalidate(this);
  }
  parseInline(text) {
    for (const item of String(text).split(/;(?![^()]*\))/)) {
      const i = item.indexOf(":");
      if (i > 0)
        this.inline[camel(item.slice(0, i).trim())] = item
          .slice(i + 1)
          .trim()
          .replace(/\s*!important$/, "");
    }
  }
  get nodeType() { return this._nodeType; }
  get tagName() {
    return this.name.toUpperCase();
  }
  get nodeName() {
    return this.tagName;
  }
  get type() {
    return (
      this.attribs.type ??
      (this.name === "input" ? "text" : this.name === "button" ? "submit" : "")
    );
  }
  set type(v) {
    this.attribs.type = String(v);
  }
  get attributes() {
    return Object.entries(this.attribs).map(([name, value]) => ({
      name,
      value,
    }));
  }
  get sheet() {
    return { cssRules: [] };
  }
  get id() {
    return this.attribs.id ?? "";
  }
  set id(v) {
    this.setAttribute("id", v);
  }
  get className() {
    return this.attribs.class ?? "";
  }
  set className(v) {
    this.setAttribute("class", v);
  }
  get parentElement() {
    return this.parent?.nodeType === 1 ? this.parent : null;
  }
  get parentNode() {
    return this.parent;
  }
  // Compatibility operations target this Canvas scene object, never a browser node.
  get children() { return this.elementChildren; }
  get style() { return this.paint; }
  set style(v) { this.paint.cssText = v; }
  get textContent() { return this.text; }
  set textContent(v) { this.text = v; }
  querySelector(q) { return this.find(q); }
  querySelectorAll(q) { return this.findAll(q); }
  getBoundingClientRect() { return this.rect(); }
  getClientRects() { return this.rects(); }
  dispatchEvent(e) { return this.fire(e); }
  get elementChildren() {
    return this._children.filter((n) => n.nodeType === 1);
  }
  get childNodes() {
    return this._children;
  }
  get firstChild() {
    return this._children[0] ?? null;
  }
  get lastChild() {
    return this._children.at(-1) ?? null;
  }
  get firstElementChild() {
    return this._children.find((c) => c.nodeType === 1) ?? null;
  }
  get lastElementChild() {
    return this._children.filter((c) => c.nodeType === 1).at(-1) ?? null;
  }
  get nextElementSibling() {
    let p = this.next;
    while (p && p.nodeType !== 1) p = p.next;
    return p;
  }
  get previousElementSibling() {
    let p = this.prev;
    while (p && p.nodeType !== 1) p = p.prev;
    return p;
  }
  get childElementCount() {
    return this._children.filter((c) => c.nodeType === 1).length;
  }
  get ownerDocument() {
    return this.tree;
  }
  get isConnected() {
    let n = this;
    while (n.parent) n = n.parent;
    return n === this.tree?.root;
  }
  markSkin(){for(let p=this;p;p=p.parent)p._skinRevision=(p._skinRevision??0)+1;}
  clearTextCache(){for(let p=this;p;p=p.parent){p._cachedText=undefined;p._skinRevision=(p._skinRevision??0)+1;}}
  get data(){return this._data??'';}
  set data(value){if(this._data===value)return;this._data=value;this.clearTextCache();if(this._kind==='text'&&this.isConnected)this.dirty();}
  get text() {
    if(this._kind==='text')return this.data;
    return this._cachedText??=(this._children.map(c=>c.text).join(''));
  }
  set text(value) {
    value=String(value??'');
    if(this._kind==='text'&&this.data===value)return;
    if(this._kind!=='text'&&((!this._children.length&&!value)||
      (this._children.length===1&&this._children[0]._kind==='text'&&this._children[0].data===value)))return;
    if (this._kind === "text") {
      this.data = value;
    } else this.replaceChildren(this.tree.createText(String(value ?? "")));
  }
  get innerText() {
    return this.text;
  }
  set innerText(v) {
    this.text = v;
  }
  get markup() {
    return this._children.map((c) => serialize(c)).join("");
  }
  set markup(value) {
    this.replaceChildren(
      ...this.tree.parse(
        String(value ?? ""),
        this.name === "svg" || !!this.closest("svg"),
      ),
    );
  }
  get serialized() {
    return serialize(this);
  }
  get value() {
    if(this.name==='option')return this.attribs.value??this.text.replace(/\s+/g,' ').trim();
    if (this.name === "select") {
      const option = this.findAll("option").find((o) => o.selected);
      return (
        option?.value ??
        this.find("option")?.value ??
        this._value ??
        ""
      );
    }
    return this._value;
  }
  set value(v) {
    if(this.name==='option'){this.setAttribute('value',String(v??''));return;}
    this._value = String(v ?? "");
    if (this.name === "select")
      this.findAll("option").forEach(
        (o) => (o.selected = o.value === this._value),
      );
    this.dirty();
  }
  get options() {
    return this.findAll("option");
  }
  get selectedIndex() {
    const i = this.options.findIndex((o) => o.selected);
    return i >= 0 ? i : this.options.length ? 0 : -1;
  }
  set selectedIndex(i) {
    this.options.forEach((o, n) => (o.selected = n === i));
  }
  get disabled() {
    return this.hasAttribute("disabled");
  }
  set disabled(v) {
    v ? this.setAttribute("disabled", "") : this.removeAttribute("disabled");
  }
  get hidden() {
    return this.hasAttribute("hidden");
  }
  set hidden(v) {
    v ? this.setAttribute("hidden", "") : this.removeAttribute("hidden");
  }
  get checked() {
    return this.hasAttribute("checked");
  }
  set checked(v) {
    v ? this.setAttribute("checked", "") : this.removeAttribute("checked");
  }
  get selected() {
    return this.hasAttribute("selected");
  }
  set selected(v) {
    v ? this.setAttribute("selected", "") : this.removeAttribute("selected");
  }
  get open() {
    return this.hasAttribute("open");
  }
  set open(v) {
    v ? this.setAttribute("open", "") : this.removeAttribute("open");
  }
  get inert() {
    return this.hasAttribute("inert");
  }
  set inert(v) {
    v ? this.setAttribute("inert", "") : this.removeAttribute("inert");
  }
  get download() {
    return this.attribs.download ?? "";
  }
  set download(v) {
    this.setAttribute("download", v);
  }
  get src() {
    return this.attribs.src ?? "";
  }
  set src(v) {
    this.setAttribute("src", v);
  }
  get href() {
    return this.attribs.href ?? "";
  }
  set href(v) {
    this.setAttribute("href", v);
  }
  get offsetWidth() {
    const quick=this.tree.host.readOffset?.(this,'width');if(Number.isFinite(quick))return quick;
    this.tree.ensureLayout(quick==='layout');
    return this.box.width;
  }
  get offsetHeight() {
    const quick=this.tree.host.readOffset?.(this,'height');if(Number.isFinite(quick))return quick;
    this.tree.ensureLayout(quick==='layout');
    return this.box.height;
  }
  get clientWidth() {
    const quick=this.tree.host.readOffset?.(this,'width');if(!Number.isFinite(quick))this.tree.ensureLayout(quick==='layout');const b=this.borders??[0,0,0,0];return Math.round(Math.max(0,(Number.isFinite(quick)?quick:this.box.width)-b[1]-b[3]));
  }
  get clientHeight() {
    const quick=this.tree.host.readOffset?.(this,'height');if(!Number.isFinite(quick))this.tree.ensureLayout(quick==='layout');const b=this.borders??[0,0,0,0];return Math.round(Math.max(0,(Number.isFinite(quick)?quick:this.box.height)-b[0]-b[2]));
  }
  get scrollHeight() {
    this.tree.ensureLayout();const b=this.borders??[0,0,0,0];return Math.max(this.clientHeight,Math.round((this.contentHeight??this.box.height)-b[0]-b[2]));
  }
  get scrollWidth() {
    this.tree.ensureLayout();const b=this.borders??[0,0,0,0];return Math.max(this.clientWidth,Math.round((this.contentWidth??this.box.width)-b[1]-b[3]));
  }
  get offsetLeft() {
    this.tree.ensureLayout();
    return this.box.x - (this.parent?.box?.x ?? 0);
  }
  get offsetTop() {
    this.tree.ensureLayout();
    return this.box.y - (this.parent?.box?.y ?? 0);
  }
  get naturalWidth() {
    return this.tree.host.images?.get(this.src)?.width ?? 0;
  }
  get naturalHeight() {
    return this.tree.host.images?.get(this.src)?.height ?? 0;
  }
  setAttribute(name, value) {
    value = String(value ?? "");
    if (this.attribs[name] === value) return;
    const oldValue=this.attribs[name]??null;
    this.attribs[name] = value;
    if (name === "style") {
      for (const key of Object.keys(this.inline)) delete this.inline[key];
      this.parseInline(value);
    }
    if (name === "src" && this.name === "img") {
      const request=this._imageRequest=(this._imageRequest??0)+1;
      if(this.src.trim())this.tree.host
        .image?.(this.src)
        ?.then(() => {
          if(request!==this._imageRequest)return;
          this.fire(new UiEvent("load"));
          if(this.isConnected){if(this.tree.host.intrinsicImageSources?.has(this.src))this.dirty();else this.tree.invalidatePaint();}
        })
        .catch((e) => this.tree.report(e));
    }
    const visualOnly=this.tree.notify?.({
      type: "attributes",
      attributeName: name,
      oldValue,
      target: this,
    });
    if(visualOnly)this.tree.invalidateScroll();
    else this.dirty();
  }
  getAttribute(name) {
    return this.attribs[name] ?? null;
  }
  hasAttribute(name) {
    return name in this.attribs;
  }
  removeAttribute(name) {
    if (!(name in this.attribs)) return;
    const oldValue=this.attribs[name];
    delete this.attribs[name];
    if(name==='src'&&this.name==='img')this._imageRequest=(this._imageRequest??0)+1;
    const visualOnly=this.tree.notify?.({
      type: "attributes",
      attributeName: name,
      oldValue,
      target: this,
    });
    if(visualOnly)this.tree.invalidateScroll();
    else this.dirty();
  }
  toggleAttribute(name, force) {
    const enabled = force ?? !this.hasAttribute(name);
    enabled ? this.setAttribute(name, "") : this.removeAttribute(name);
    return enabled;
  }
  attachNode(node) {
    if (!node) return node;
    node.remove();
    const previous = this._children.at(-1);
    if (previous) previous.next = node;
    node.prev = previous ?? null;
    node.next = null;
    node.parent = this;
    this._children.push(node);
    this.tree.selectorRevision++;
    this.clearTextCache();
    this.tree?.added(node);
    this.dirty();
    return node;
  }
  append(...nodes) {
    nodes.forEach((n) =>
      this.attachNode(typeof n === "string" ? this.tree.createText(n) : n),
    );
  }
  prepend(...nodes) {
    for (const n of nodes.reverse())
      this.insertBefore(
        typeof n === "string" ? this.tree.createText(n) : n,
        this.firstChild,
      );
  }
  before(...nodes) {
    for (const n of nodes)
      this.parent?.insertBefore(
        typeof n === "string" ? this.tree.createText(n) : n,
        this,
      );
  }
  after(...nodes) {
    const next = this.next;
    for (const n of nodes)
      this.parent?.insertBefore(
        typeof n === "string" ? this.tree.createText(n) : n,
        next,
      );
  }
  replaceWith(...nodes) {
    this.before(...nodes);
    this.remove();
  }
  insertBefore(node, before) {
    if (!before) return this.attachNode(node);
    const at = this._children.indexOf(before);
    if (at < 0) throw Error("UI anchor missing");
    node.remove();
    this._children.splice(at, 0, node);
    node.parent = this;
    this.relink();
    this.tree.added(node);
    this.dirty();
    return node;
  }
  replaceChildren(...nodes) {
    const removed = this._children.slice();
    for (const c of this._children) c.parent = null;
    this._children = [];
    this.tree.selectorRevision++;
    if (removed.length)
      this.tree.notify({
        type: "childList",
        target: this,
        addedNodes: [],
        removedNodes: removed,
      });
    nodes.forEach((n) =>
      this.attachNode(typeof n === "string" ? this.tree.createText(n) : n),
    );
    this.dirty();
  }
  replaceChild(next, old) {
    this.insertBefore(next, old);
    old.remove();
    return old;
  }
  detachNode(node) {
    const i = this._children.indexOf(node);
    if (i >= 0) {
      this._children.splice(i, 1);
      node.parent = null;
      node.prev = null;
      node.next = null;
      this.relink();
      this.tree.notify({
        type: "childList",
        target: this,
        addedNodes: [],
        removedNodes: [node],
      });
      this.dirty();
    }
    return node;
  }
  remove() {
    this.parent?.detachNode(this);
  }
  relink() {
    this.tree.selectorRevision++;
    this.clearTextCache();
    this._children.forEach((c, i) => {
      c.prev = this._children[i - 1] ?? null;
      c.next = this._children[i + 1] ?? null;
    });
  }
  cloneNode(deep = false) {
    const n = new UiNode(
      this.tree,
      this.name,
      this.attribs,
      this._kind,
      this.data,
    );
    if (deep) this._children.forEach((c) => n.attachNode(c.cloneNode(true)));
    return n;
  }
  insertMarkup(position, html) {
    const nodes = this.tree.parse(html);
    if (position === "beforeend") this.append(...nodes);
    else if (position === "afterbegin") this.prepend(...nodes);
    else if (position === "beforebegin")
      nodes.forEach((n) => this.parent?.insertBefore(n, this));
    else if (position === "afterend")
      nodes.forEach((n) => this.parent?.insertBefore(n, this.next));
  }
  find(query) {
    return select.selectOne(query, this._children, options);
  }
  findAll(query) {
    return select.selectAll(query, this._children, options);
  }
  matches(query) {
    if(typeof query!=='string')return select.is(this,query,{...options,relativeSelector:false});
    const cache=this.tree.matchPredicates??=new Map();let predicate=cache.get(query);
    if(!predicate){
      predicate=select.compile(query,{...options,relativeSelector:false,cacheResults:false});
      if(cache.size>=256)cache.delete(cache.keys().next().value);
      cache.set(query,predicate);
    }
    return this.nodeType===1&&predicate(this);
  }
  closest(query) {
    let n = this;
    while (n && n.nodeType === 1) {
      if (n.matches(query)) return n;
      n = n.parent;
    }
    return null;
  }
  contains(other) {
    while (other) {
      if (other === this) return true;
      other = other.parent;
    }
    return false;
  }
  addEventListener(type, callback, opts = {}) {
    if (callback == null) return;
    const capture = opts === true || !!opts?.capture;
    const listeners = this.events[type] ??= [];
    if (listeners.some(l => l.callback === callback && l.capture === capture)) return;
    listeners.push({callback, capture, once: !!opts?.once});
  }
  removeEventListener(type, callback, opts = {}) {
    const capture = opts === true || !!opts?.capture;
    this.events[type] = (this.events[type] ?? []).filter(
      (l) => l.callback !== callback || l.capture !== capture,
    );
  }
  fire(event) {
    if (!event.target) event.target = this;
    const path = [];
    let n = this;
    while (n) {
      path.push(n);
      n = n.parent;
    }
    const invoke = (node, capture) => {
      event.currentTarget = node;
      for (const l of [...(node.events[event.type] ?? [])])
        if (l.capture === capture && node.events[event.type]?.includes(l)) {
          // Remove before invocation so a nested dispatch cannot run once twice.
          if (l.once) node.removeEventListener(event.type, l.callback, l.capture);
          try {
            const r = typeof l.callback === 'function'
              ? l.callback.call(node, event)
              : l.callback.handleEvent?.call(l.callback, event);
            if (r?.catch) r.catch((e) => node.tree.report(e));
          } catch (e) {
            node.tree.report(e);
          }
          if (event.immediate) break;
        }
    };
    for (const node of path.slice().reverse()) {
      invoke(node, true);
      if (event.stopped) return !event.defaultPrevented;
    }
    for (const node of path) {
      invoke(node, false);
      if (
        !event.defaultPrevented &&
        node === this &&
        typeof node["on" + event.type] === "function"
      )
        node["on" + event.type](event);
      if (event.stopped || !event.bubbles) break;
    }
    return !event.defaultPrevented;
  }
  defaultAction() {
    if (this.name === "a" && this.href) {
      this.tree.host.openLink?.(this.href, this.attribs.download);
      return;
    }
    const form = this.closest("form");
    if (
      this.name === "button" &&
      this.type === "submit" &&
      form?.getAttribute("method") === "dialog"
    )
      form.closest("dialog")?.close(this.value);
  }
  click(fields = {}) {
    if (this.disabled) return;
    const e = new UiEvent("click", fields);
    if (this.fire(e) && !e.defaultPrevented) {
      if (this.name === "summary") {
        const d = this.closest("details");
        if (d) {
          d.open = !d.open;
          d.fire(new UiEvent("toggle"));
        }
      }
      this.defaultAction();
      if (this.name === "input" && this.attribs.type === "checkbox") {
        this.checked = !this.checked;
        this.fire(new UiEvent("change"));
      }
    }
  }
  focus() {
    if(this.closest('[inert]'))return;
    const before=this.tree.activeElement,visible=isFocusVisible(before);
    this.tree.activeElement = this;
    if(before!==this){if(this.tree.host.focusChanged)this.tree.host.focusChanged(before,this,visible,isFocusVisible(this));else{this.tree.styleRevision++;this.dirty();}}
    this.fire(new UiEvent("focus", { bubbles: false }));
  }
  blur() {
    if (this.tree.activeElement === this) {
      const visible=isFocusVisible(this);
      this.tree.activeElement = null;
      if(this.tree.host.focusChanged)this.tree.host.focusChanged(this,null,visible,false);else{this.tree.styleRevision++;this.dirty();}
    }
    this.fire(new UiEvent("blur", { bubbles: false }));
  }
  select() {}
  setSelectionRange() {}
  setPointerCapture() {
    this.tree.pointerCapture = this;
  }
  releasePointerCapture() {
    if (this.tree.pointerCapture === this) this.tree.pointerCapture = null;
  }
  hasPointerCapture() {
    return this.tree.pointerCapture === this;
  }
  scrollIntoView(options = {}) {
    this.tree.ensureLayout();
    for(let parent=this.parentElement;parent;parent=parent.parentElement){
      const style=parent.computed;
      if(!["auto","scroll","hidden"].includes(style?.overflowY)||parent.scrollHeight<=parent.clientHeight)continue;
      const r=this.rect(),p=parent.rect();
      const px=value=>(String(value).endsWith("%") ? p.height/100 : 1)*(parseFloat(value)||0);
      const top=p.top+px(style.scrollPaddingTop),bottom=p.bottom-px(style.scrollPaddingBottom);
      const align=options.block||"start";
      let delta=align==="center"?(r.top+r.bottom-top-bottom)/2:align==="end"?r.bottom-bottom:r.top-top;
      if(align==="nearest")delta=r.top<top?r.top-top:r.bottom>bottom?r.bottom-bottom:0;
      parent.scrollTop=Math.max(0,Math.min(parent.scrollHeight-parent.clientHeight,parent.scrollTop+delta));
    }
    this.tree.invalidateScroll();
  }
  scrollTo(x, y) {
    this.scrollLeft = typeof x === "object" ? (x.left ?? 0) : x;
    this.scrollTop = typeof x === "object" ? (x.top ?? 0) : (y ?? 0);
    this.fire(new UiEvent("scroll"));
    this.tree.invalidateScroll();
  }
  rect() {
    if(!this.tree.host.prepareRect?.(this))this.tree.ensureLayout();
    const m = this.world ?? [1, 0, 0, 1, this.box.x, this.box.y],
      w = this.box.width,
      h = this.box.height,
      points = [
        [0, 0],
        [w, 0],
        [w, h],
        [0, h],
      ].map(([x, y]) => [
        m[0] * x + m[2] * y + m[4],
        m[1] * x + m[3] * y + m[5],
      ]),
      x = Math.min(...points.map((p) => p[0])),
      y = Math.min(...points.map((p) => p[1])),
      width = Math.max(...points.map((p) => p[0])) - x,
      height = Math.max(...points.map((p) => p[1])) - y;
    return {
      x,
      y,
      width,
      height,
      left: x,
      top: y,
      right: x + width,
      bottom: y + height,
      toJSON() {
        return { x, y, width, height };
      },
    };
  }

  rects() {
    this.tree.ensureLayout();
    return this.box.width && this.box.height ? [this.rect()] : [];
  }
  showModal() {
    this._previousModalFocus=this.tree.activeElement;
    this.open = true;
    this.modal = true;
    this.tree.modals.push(this);
    const focusable=(n,autofocus=false)=>{
      if(n.disabled||(n.name==='input'&&n.type==='hidden'))return false;
      for(let p=n;p;p=p.parentElement)if(p.hasAttribute('inert')||this.tree.host.styleOf?.(p).display==='none')return false;
      const style=this.tree.host.styleOf?.(n);if(style?.visibility==='hidden')return false;
      const tab=n.getAttribute('tabindex');if(tab!==null)return Number.isFinite(+tab)&&(autofocus||+tab>=0);
      return ['button','input','select','textarea','summary'].includes(n.name)||(['a','area'].includes(n.name)&&n.hasAttribute('href'))||n.getAttribute('contenteditable')==='true';
    };
    const nodes=this.querySelectorAll('*'),target=this.hasAttribute('autofocus')?this:nodes.find(n=>n.hasAttribute('autofocus')&&focusable(n,true))??nodes.find(n=>focusable(n))??this;
    target.focus();
  }
  close(value = "") {
    this.open = false;
    this.modal = false;
    this.returnValue = value;
    this.tree.modals = this.tree.modals.filter((n) => n !== this);
    const previous=this._previousModalFocus;this._previousModalFocus=null;
    if(previous?.isConnected)previous.focus();
    else if(this.contains(this.tree.activeElement))this.tree.activeElement?.blur();
    this.fire(new UiEvent("close"));
  }
  getScreenCTM() {
    this.tree.ensureLayout();
    const m = [...(this.world ?? [1, 0, 0, 1, this.box.x, this.box.y])];
    if (this.name === "svg") {
      const vb = (this.attribs.viewBox ?? this.attribs.viewbox ?? "")
          .split(/[\s,]+/)
          .map(Number),
        scale = Math.min(
          this.box.width / (vb[2] || this.box.width),
          this.box.height / (vb[3] || this.box.height),
        );
      m[0] *= scale;
      m[1] *= scale;
      m[2] *= scale;
      m[3] *= scale;
    }
    return {
      a: m[0],
      b: m[1],
      c: m[2],
      d: m[3],
      e: m[4],
      f: m[5],
      inverse() {
        const det = m[0] * m[3] - m[1] * m[2];
        return {
          a: m[3] / det,
          b: -m[1] / det,
          c: -m[2] / det,
          d: m[0] / det,
          e: (m[2] * m[5] - m[3] * m[4]) / det,
          f: (m[1] * m[4] - m[0] * m[5]) / det,
        };
      },
    };
  }
  toDataURL(...args) {
    this.getContext("2d");
    return this.surface.toDataURL(...args);
  }
  toBlob(callback, ...args) {
    this.getContext("2d");
    if (this.surface.toBlob) this.surface.toBlob(callback, ...args);
    else if (this.surface.convertToBlob)
      this.surface
        .convertToBlob({ type: args[0] || "image/png" })
        .then(callback);
    else throw Error("宿主不支持导出图片");
  }
  scrollBy(x, y) {
    const dx = typeof x === "object" ? (x.left ?? 0) : x,
      dy = typeof x === "object" ? (x.top ?? 0) : (y ?? 0);
    this.scrollTo(this.scrollLeft + dx, this.scrollTop + dy);
  }
  getContext(kind, options) {
    if (!this.surface) {
      this.surface = this.tree.host.makeCanvas();
      this.surface.width = this._width ?? (Number(this.attribs.width) || 300);
      this.surface.height =
        this._height ?? (Number(this.attribs.height) || 150);
    }
    const raw = this.surface.getContext(kind, options);
    this._contexts??=new Map();
    const cached=this._contexts.get(kind);
    if(cached?.raw===raw)return cached.proxy;
    const methods=new Map();
    const proxy=new Proxy(raw, {
      get: (obj, key) =>
        key === "canvas"
          ? this
          : typeof obj[key] === "function"
            ? methods.get(key)??(() => {const method=(...args) => {
                const result = obj[key](
                  ...args.map((v) => v?.image ?? v?.surface ?? v),
                );
                if (
                  /^(?:clearRect|fillRect|strokeRect|fill|stroke|fillText|strokeText|drawImage|putImageData|drawArrays|drawElements|clear|blitFramebuffer)$/.test(
                    key,
                  )
                )
                  if(this.isConnected)this.tree.invalidatePaint();
                return result;
              };methods.set(key,method);return method;})()
            : obj[key],
      set: (obj, key, value) => {
        obj[key] = value;
        return true;
      },
    });
    this._contexts.set(kind,{raw,proxy});
    return proxy;
  }
  get width() {
    return (
      this.surface?.width ?? this._width ?? (Number(this.attribs.width) || 300)
    );
  }
  set width(v) {
    this._width = Number(v);
    if (this.surface) this.surface.width = this._width;
    this.dirty();
  }
  get height() {
    return (
      this.surface?.height ??
      this._height ??
      (Number(this.attribs.height) || 150)
    );
  }
  set height(v) {
    this._height = Number(v);
    if (this.surface) this.surface.height = this._height;
    this.dirty();
  }
}
export class UiTree {
  constructor(host) {
    currentTree = this;
    this.host = host;
    this.idCache = new Map();
    this.revision = 0;
    this.verticalMoves = 0;
    this.paintEpoch = 0;
    this.flowRevision = 0;
    this.styleRevision = 0;
    this.selectorRevision = 0;
    this.layoutRevision = -1;
    this.modals = [];
    this.errors = [];
    this.observers = new Set();
    this.resizeObservers = new Set();
    this.root = new UiNode(this, "#root", {}, "root");
    this.activeElement = null;
    this.readyState = "loading";
    this.hidden = false;
    this.visibilityState = "visible";
    this.events = {};
  }
  parse(html, xmlMode = false) {
    const raw = parseDocument(html, { xmlMode });
    const convert = (n) => {
      const el = new UiNode(
        this,
        n.name ?? "#text",
        n.attribs ?? {},
        n.type,
        n.data ?? "",
      );
      for (const c of n.children ?? []) el.attachNode(convert(c));
      return el;
    };
    return raw.children
      .filter((n) => n.type !== "directive" && n.type !== "comment")
      .map(convert);
  }
  load(html) {
    this.root.append(...this.parse(html));
    this.documentElement = this.find("html");
    this.body = this.find("body");
    this.head = this.find("head");
  }
  createElement(name) { return this.createNode(name); }
  createElementNS(ns, name) { return this.createNodeNS(ns, name); }
  createTextNode(value) { return this.createText(value); }
  getElementById(id) { return this.byId(id); }
  querySelector(q) { return this.find(q); }
  querySelectorAll(q) { return this.findAll(q); }
  dispatchEvent(e) { return this.fire(e); }
  createNode(name) {
    return new UiNode(this, String(name).toLowerCase());
  }
  createNodeNS(ns, name) {
    return this.createNode(name);
  }
  createText(text) {
    return new UiNode(this, "#text", {}, "text", String(text));
  }
  byId(id) {
    const key=String(id),cached=this.idCache.get(key);
    if(cached?.isConnected&&cached.id===key)return cached;
    const node=this.find('[id="' + key.replace(/"/g, '\\"') + '"]');
    if(node)this.idCache.set(key,node);else this.idCache.delete(key);
    return node;
  }
  find(query) {
    return this.root.find(query);
  }
  findAll(query) {
    return this.root.findAll(query);
  }
  added(node) {
    if (!node.isConnected) return;
    this.notify({
      type: "childList",
      target: node.parent,
      addedNodes: [node],
      removedNodes: [],
    });
    if (node.name === "style" && node.text) this.host.addStyles?.(node.text);
    if (node.name === "link" && node.href)
      this.host.loadStyles?.(node.href, node);
    if (node.name === "script" && node.src)
      this.host.loadScript?.(node.src, node);
    for (const c of node._children) this.added(c);
  }
  notify(record) {
    if(record.type==='attributes')this.attributeRevision=(this.attributeRevision??0)+1;
    if(record.type==='attributes'&&['class','id'].includes(record.attributeName))this.selectorRevision++;
    if(record.type==='childList'){record.target?.clearTextCache();if(record.target)record.target._skinChildren=(record.target._skinChildren??0)+1;}
    if(record.type==='attributes'){record.target?.markSkin();if(['class','id'].includes(record.attributeName))record.target._skinIdentity=(record.target._skinIdentity??0)+1;}
    if(record.type==='attributes'&&record.attributeName==='id') {
      this.idCache.delete(String(record.oldValue));this.idCache.delete(record.target.id);
    }
    if(record.type==='childList')for(const n of record.addedNodes??[])if(n.id)this.idCache.delete(n.id);
    const mutation=this.host.invalidateMutation?.(record);
    if(!mutation)this.styleRevision++;
    this.host.styleMutation?.(record);
    for (const observer of this.observers) {
      const o = observer.options;
      if (
        !o ||
        !observer.target ||
        !(
          record.target === observer.target ||
          (o.subtree && observer.target.contains(record.target))
        ) ||
        !o[record.type] ||
        (record.type === "attributes" &&
          o.attributeFilter &&
          !o.attributeFilter.includes(record.attributeName))
      )
        continue;
      observer.records.push(record);
      if (!observer.scheduled) {
        observer.scheduled = true;
        Promise.resolve().then(() => {
          observer.scheduled = false;
          const records = observer.takeRecords();
          if (records.length)
            try {
              observer.callback(records, observer);
            } catch (e) {
              this.report(e);
            }
        });
      }
    }
    return mutation==='visual';
  }
  invalidate(node) {
    this.revision++;
    this.flowRevision++;
    if(node){(this.pendingFlowNodes??=new Set()).add(node);for(let p=node;p;p=p.parent)p._flowStamp=this.flowRevision;}
    else {this.pendingGlobalFlow=true;this.globalFlowRevision=(this.globalFlowRevision??0)+1;}
    this.host.invalidate?.();
  }
  invalidateScroll() {
    this.revision++;
    this.host.invalidate?.();
  }
  invalidatePaint() {
    this.host.invalidate?.();
    this.paintEpoch++;
  }
  ensureLayout(force=false) {
    if ((!force&&this.layoutRevision === this.revision) || this.inLayout) return;
    this.inLayout = true;
    try {
      this.host.layout?.(this);
      this.layoutRevision = this.revision;
    } finally {
      this.inLayout = false;
    }
  }
  deliverResizes() {
    for (const observer of this.resizeObservers) {
      const entries = [];
      for (const [target, last] of observer.targets) {
        if (!target.isConnected) continue;
        const p = target.padding ?? [0, 0, 0, 0],
          b = target.borders ?? [0, 0, 0, 0],
          width = Math.max(0, target.box.width - p[1] - p[3] - b[1] - b[3]),
          height = Math.max(0, target.box.height - p[0] - p[2] - b[0] - b[2]);
        if (last?.width === width && last?.height === height) continue;
        observer.targets.set(target, { width, height });
        entries.push({
          target,
          contentRect: {
            x: p[3],
            y: p[0],
            width,
            height,
            top: p[0],
            left: p[3],
            right: p[3] + width,
            bottom: p[0] + height,
          },
        });
      }
      if (entries.length)
        Promise.resolve().then(() => {
          try {
            observer.callback(entries, observer);
          } catch (e) {
            this.report(e);
          }
        });
    }
  }
  report(error) {
    this.errors.push(error.stack ?? String(error));
    console.error("[Canvas UI]", error);
  }
  addEventListener(...args) {
    this.root.addEventListener(...args);
  }
  removeEventListener(...args) {
    this.root.removeEventListener(...args);
  }
  fire(event) {
    return this.root.fire(event);
  }
  elementFromPoint(x, y) {
    this.ensureLayout();
    return this.host.hitTest?.(x, y) ?? this.body;
  }
  execCommand() {
    return false;
  }
}
