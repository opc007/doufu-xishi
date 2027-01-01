import {unzlibSync} from 'fflate';
import {Utf8Decoder,b64decode} from './stdlib.js';
export function unpack(encoded) {
  const binary=b64decode(encoded),bytes=new Uint8Array(binary.length);
  for(let i=0;i<bytes.length;i++)bytes[i]=binary.charCodeAt(i);
  return JSON.parse(new Utf8Decoder().decode(unzlibSync(bytes)));
}
