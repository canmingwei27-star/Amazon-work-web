// Fitment persistence: single JSON file (workspace.json) with an atomic write queue.
import {readFile, mkdir, writeFile, rename} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {shapeFitment, ifMatchMatches} from './fitment-service.mjs';

export const etagOf = data => '"' + createHash('sha256').update(JSON.stringify(data)).digest('hex') + '"';

export class FitmentStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.queue = Promise.resolve();
  }

  async read() {
    try {
      return JSON.parse(await readFile(join(this.dataDir, 'workspace.json'), 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return {version: 1, fitment: shapeFitment()};
    }
  }

  async save(data) {
    await mkdir(this.dataDir, {recursive: true});
    const file = join(this.dataDir, 'workspace.json');
    await writeFile(file + '.tmp', JSON.stringify(data, null, 2), {mode: 0o600});
    await rename(file + '.tmp', file);
  }

  /** Serialised read-modify-write; the callback runs inside the queue. */
  mutate(fn) {
    const run = this.queue.then(async () => {
      const data = await this.read();
      const result = fn(data);
      await this.save(data);
      return result;
    });
    this.queue = run.catch(() => {});
    return run;
  }

  /** @returns {Promise<{version:number, oe:object, kits:object}>} */
  async getFitment() {
    return shapeFitment((await this.read()).fitment);
  }

  /**
   * Conditional write: `ifMatch` must equal the current ETag (with or without quotes).
   * An empty If-Match is allowed (clients before ETag support).
   * @returns {Promise<{ok:true, etag:string} | {ok:false, status:number, error:string}>}
   */
  async putFitment(next, ifMatch) {
    const conflict = {ok: false, status: 412, error: '资料已更新，请刷新页面后重新提交。'};
    const currentTag = etagOf(shapeFitment((await this.read()).fitment));
    if (!ifMatchMatches(ifMatch, currentTag)) return conflict;
    try {
      await this.mutate(data => {
        const latestTag = etagOf(shapeFitment(data.fitment));
        if (!ifMatchMatches(ifMatch, latestTag)) {
          const err = new Error(conflict.error);
          err.code = 'FITMENT_CONFLICT';
          throw err;
        }
        data.fitment = shapeFitment({oe: next.oe, kits: next.kits});
      });
    } catch (error) {
      if (error.code === 'FITMENT_CONFLICT') return conflict;
      throw error;
    }
    return {ok: true, etag: etagOf(await this.getFitment())};
  }
}
