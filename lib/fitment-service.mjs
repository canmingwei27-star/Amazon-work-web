// Pure validation/normalisation helpers for the fitment workspace (no I/O — easy to unit test).
import {empty, canonical, identifier, owns, validateBackup} from '../public/fitment-data.js';

export {empty, canonical, identifier, owns, validateBackup};

/** Shape a stored fitment blob into the canonical form the client expects. */
export function shapeFitment(data) {
  return data ? {version: 1, oe: data.oe || {}, kits: data.kits || {}} : {version: 1, oe: {}, kits: {}};
}

/** Validate a PUT payload. Returns either {ok:true, data} or {ok:false, error}. */
export function parseFitmentPayload(payload) {
  try {
    return {ok: true, data: validateBackup(payload)};
  } catch (error) {
    return {ok: false, error: error.message};
  }
}

/** Whether an incoming If-Match header matches the current ETag. */
export function ifMatchMatches(headerTag, currentTag) {
  const strip = value => (value || '').trim().replace(/^W\//, '').replace(/^"|"$/g, '');
  return !headerTag || strip(headerTag) === strip(currentTag);
}
