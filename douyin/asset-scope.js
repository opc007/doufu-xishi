// 场景资源域：一个场景的图片、离屏画布和引擎对象都从这里取，离开场景时调用一次 dispose() 全部释放。
//   - image() 只发起加载，不阻塞首帧；加载失败或超时返回 null，调用方先画底色或占位图形
//   - 图片晚到时触发 onChange，由场景重绘一次
//   - 占用按解码后的像素计算（宽 × 高 × 4 字节），超出 maxBytes 时先释放最久没画的图片，再次要画时自动重新加载

const DEFAULT_MAX_BYTES = 64 * 1024 * 1024;
const DEFAULT_TIMEOUT = 1500;
const KEEP_RECENT = 5000; // 这段时间（毫秒）内画过的图片不释放，避免画面缺图

export function createAssetScope({ maxBytes = DEFAULT_MAX_BYTES, onChange } = {}) {
  const images = new Map(); // src → { img, status, bytes, used, promise }
  const canvases = []; // 每个画布只创建和登记一次，卸载时一起释放。
  const tracked = new Set();
  let disposed = false;

  function releaseImage(entry) {
    const { img } = entry;
    entry.img = null;
    entry.bytes = 0;
    if (!img) return;
    // 先摘回调再清空 src，避免清空时触发 onerror；清空 src 后宿主才能回收解码后的位图。
    img.onload = null;
    img.onerror = null;
    img.src = '';
  }

  function imageBytes() {
    let total = 0;
    for (const entry of images.values()) total += entry.bytes;
    return total;
  }

  function trim() {
    let total = imageBytes();
    if (total <= maxBytes) return;
    const now = performance.now();
    const idle = [...images.entries()]
      .filter(([, entry]) => entry.status === 'ready' && now - entry.used > KEEP_RECENT)
      .sort((a, b) => a[1].used - b[1].used);
    for (const [src, entry] of idle) {
      if (total <= maxBytes) return;
      total -= entry.bytes;
      releaseImage(entry);
      images.delete(src);
    }
  }

  function load(src) {
    const img = new Image();
    const entry = { img, status: 'loading', bytes: 0, used: performance.now(), promise: null };
    entry.promise = new Promise((resolve) => {
      img.onload = () => {
        if (disposed || images.get(src) !== entry) {
          releaseImage(entry);
          resolve(null);
          return;
        }
        entry.status = 'ready';
        entry.bytes = (img.naturalWidth || img.width || 0) * (img.naturalHeight || img.height || 0) * 4;
        entry.used = performance.now();
        trim();
        resolve(img);
        onChange?.();
      };
      img.onerror = () => {
        entry.status = 'failed';
        releaseImage(entry);
        console.warn('[asset] 图片加载失败', src);
        resolve(null);
      };
    });
    images.set(src, entry);
    img.src = src;
    return entry;
  }

  return {
    // 取当前能画的图片，每帧可直接调用：没加载过就发起加载，还没加载好或加载失败返回 null。
    get(src) {
      if (disposed) return null;
      const entry = images.get(src) || load(src);
      if (entry.status !== 'ready') return null;
      entry.used = performance.now();
      return entry.img;
    },

    // 等一张图片，同一地址只加载一次。永不 reject：失败、超时、场景已离开都返回 null。
    image(src, { timeout = DEFAULT_TIMEOUT } = {}) {
      if (disposed) return Promise.resolve(null);
      const { promise } = images.get(src) || load(src);
      return new Promise((resolve) => {
        const timer = setTimeout(() => resolve(null), timeout);
        promise.then((img) => {
          clearTimeout(timer);
          resolve(img);
        });
      });
    },

    // 离开当前关卡、皮肤时提前释放单张图片
    release(src) {
      const entry = images.get(src);
      if (!entry) return;
      images.delete(src);
      releaseImage(entry);
    },

    // 创建并登记离屏画布
    canvas(width, height) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width));
      canvas.height = Math.max(1, Math.round(height));
      canvases[canvases.length] = canvas;
      return canvas;
    },

    // 登记其他需要释放的对象（音频、贴图、几何体、监听器），返回原对象
    track(target, release = (value) => value.dispose()) {
      tracked.add({ target, release });
      return target;
    },

    get bytes() {
      let total = imageBytes();
      for (const canvas of canvases) total += canvas.width * canvas.height * 4;
      return total;
    },

    // 在场景的 unmount / dispose 里调用一次；再次进入场景时新建资源域
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const entry of images.values()) releaseImage(entry);
      images.clear();
      for (const canvas of canvases) {
        canvas.width = 0;
        canvas.height = 0;
      }
      canvases.length = 0;
      for (const { target, release } of tracked) {
        try {
          release(target);
        } catch (error) {
          console.warn('[asset] 资源释放失败', error);
        }
      }
      tracked.clear();
    },
  };
}

		// For lowering tagged template literals
		export var __template = (cooked, raw) => __freeze(__defProp(cooked, 'raw', { value: __freeze(raw || cooked.slice()) }))

		// This helps for lowering async functions
		export var __async = (__this, __arguments, generator) => {
			return new Promise((resolve, reject) => {
				var fulfilled = value => {
					try {
						step(generator.next(value))
					} catch (e) {
						reject(e)
					}
				}
				var rejected = value => {
					try {
						step(generator.throw(value))
					} catch (e) {
						reject(e)
					}
				}
				var step = x => x.done ? resolve(x.value) : Promise.resolve(x.value).then(fulfilled, rejected)
				step((generator = generator.apply(__this, __arguments)).next())
			})
		}

		// These help for lowering async generator functions
		export var __await = function (promise, isYieldStar) {
			this[0] = promise
			this[1] = isYieldStar
		}
		export var __asyncGenerator = (__this, __arguments, generator) => {
			var resume = (k, v, yes, no) => {
				try {
					var x = generator[k](v), isAwait = (v = x.value) instanceof __await, done = x.done
					Promise.resolve(isAwait ? v[0] : v)
						.then(y => isAwait
							? resume(k === 'return' ? k : 'next', v[1] ? { done: y.done, value: y.value } : y, yes, no)
							: yes({ value: y, done }))
						.catch(e => resume('throw', e, yes, no))
				} catch (e) {
					no(e)
				}
			}, method = k => it[k] = x => new Promise((yes, no) => resume(k, x, yes, no)), it = {}
			return generator = generator.apply(__this, __arguments),
				it[__knownSymbol('asyncIterator')] = () => it,
				method('next'),
				method('throw'),
				method('return'),
				it
		}
		export var __yieldStar = value => {
			var obj = value[__knownSymbol('asyncIterator')], isAwait = false, method, it = {}
			if (obj == null) {
				obj = value[__knownSymbol('iterator')]()
				method = k => it[k] = x => obj[k](x)
			} else {
				obj = obj.call(value)
				method = k => it[k] = v => {
					if (isAwait) {
						isAwait = false
						if (k === 'throw') throw v
						return v
					}
					isAwait = true
					return {
						done: false,
						value: new __await(new Promise(resolve => {
							var x = obj[k](v)
							if (!(x instanceof Object)) __typeError('Object expected')
							resolve(x)
						}), 1),
					}
				}
			}
			return it[__knownSymbol('iterator')] = () => it,
				method('next'),
				'throw' in obj ? method('throw') : it.throw = x => { throw x },
				'return' in obj && method('return'),
				it
		}

		// This helps for lowering for-await loops
		export var __forAwait = (obj, it, method) =>
			(it = obj[__knownSymbol('asyncIterator')])
				? it.call(obj)
				: (obj = obj[__knownSymbol('iterator')](),
					it = {},
					method = (key, fn) =>
						(fn = obj[key]) && (it[key] = arg =>
							new Promise((yes, no, done) => (
								arg = fn.call(obj, arg),
								done = arg.done,
								Promise.resolve(arg.value)
									.then(value => yes({ value, done }), no)
							))),
					method('next'),
					method('return'),
					it)

		// This is for the "binary" loader (custom code is ~2x faster than "atob")
		export var __toBinaryNode = base64 => new Uint8Array(Buffer.from(base64, 'base64'))
		export var __toBinary = /* @__PURE__ */ (() => {
			var table = new Uint8Array(128)
			for (var i = 0; i < 64; i++) table[i < 26 ? i + 65 : i < 52 ? i + 71 : i < 62 ? i - 4 : i * 4 - 205] = i
			return base64 => {
				var n = base64.length, bytes = new Uint8Array((n - (base64[n - 1] == '=') - (base64[n - 2] == '=')) * 3 / 4 | 0)
				for (var i = 0, j = 0; i < n;) {
					var c0 = table[base64.charCodeAt(i++)], c1 = table[base64.charCodeAt(i++)]
					var c2 = table[base64.charCodeAt(i++)], c3 = table[base64.charCodeAt(i++)]
					bytes[j++] = (c0 << 2) | (c1 >> 4)
					bytes[j++] = (c1 << 4) | (c2 >> 2)
					bytes[j++] = (c2 << 6) | c3
				}
				return bytes
			}
		})()

		// These are for the "using" statement in TypeScript 5.2+
		export var __using = (stack, value, async) => {
			if (value != null) {
				if (typeof value !== 'object' && typeof value !== 'function') __typeError('Object expected')
				var dispose, inner
				if (async) dispose = value[__knownSymbol('asyncDispose')]
				if (dispose === void 0) {
					dispose = value[__knownSymbol('dispose')]
					if (async) inner = dispose
				}
				if (typeof dispose !== 'function') __typeError('Object not disposable')
				if (inner) dispose = function() { try { inner.call(this) } catch (e) { return Promise.reject(e) } }
				stack.push([async, dispose, value])
			} else if (async) {
				stack.push([async])
			}
			return value
		}
		export var __callDispose = (stack, error, hasError) => {
			var E = typeof SuppressedError === 'function' ? SuppressedError :
				function (e, s, m, _) { return _ = Error(m), _.name = 'SuppressedError', _.error = e, _.suppressed = s, _ }
			var fail = e => error = hasError ? new E(e, error, 'An error was suppressed during disposal') : (hasError = true, e)
			var next = (it) => {
				while (it = stack.pop()) {
					try {
						var result = it[1] && it[1].call(it[2])
						if (it[0]) return Promise.resolve(result).then(next, (e) => (fail(e), next()))
					} catch (e) {
						fail(e)
					}
				}
				if (hasError) throw error
			}
			return next()
		}
	