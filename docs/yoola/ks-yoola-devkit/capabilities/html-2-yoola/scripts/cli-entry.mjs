import {realpathSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

// Resolve a symlinked Skill folder on older Node releases as well.
export function isEntry(meta){
  if(typeof meta.main==='boolean')return meta.main;
  if(!process.argv[1])return false;
  try{return meta.url===pathToFileURL(realpathSync(process.argv[1])).href;}
  catch{return false;}
}
