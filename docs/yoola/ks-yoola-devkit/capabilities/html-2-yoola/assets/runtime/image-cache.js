// Canonicalize a local spelling, never collapse distinct atlas regions or
// densities onto the backing file. URLs and generated data stay untouched.
export function imageKey(src) {
  return typeof src==='string' && /^\.\/[\w\u0080-\uffff-]/.test(src) &&
    !/[?#]|\.\.|:/.test(src) ? src.slice(2) : src;
}
export class RasterCache extends Map {
  get epoch(){ return this.changes??0; }
  get(key) { return super.get(imageKey(key)); }
  has(key) { return super.has(imageKey(key)); }
  set(key, image) {
    if(this.get(key)!==image)this.changes=this.epoch+1;
    return super.set(imageKey(key), image);
  }
  delete(key) {
    const deleted=super.delete(imageKey(key));
    if(deleted)this.changes=this.epoch+1;
    return deleted;
  }
  clear() {
    if(this.size)this.changes=this.epoch+1;
    super.clear();
  }
}
