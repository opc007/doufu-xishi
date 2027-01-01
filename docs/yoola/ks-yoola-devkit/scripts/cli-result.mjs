import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const isEntry = meta => Boolean(process.argv[1]) && meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
export function failure(code, message, details) {
  const error = new Error(message);
  error.code = code;
  error.details = details;
  return error;
}
export function emit(data) { console.log(JSON.stringify({ ok: true, data })); }
export async function cli(action) {
  try { emit(await action()); }
  catch (error) {
    console.log(JSON.stringify({ ok: false, error: error.code || 'OPERATION_FAILED', msg: error.message, details: error.details }));
    process.exitCode = 1;
  }
}
