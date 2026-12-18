import {createHash} from 'node:crypto';
import {listingInput, validateListing} from '../generate.mjs';

const prefix = 'listing-';
const validName = /^listing-[A-Za-z0-9_-]{43}\.json$/;
function key(sku) {
  return prefix + createHash('sha256').update(sku).digest('base64url') + '.json';
}

export class ListingLibrary {
  constructor(store) {
    this.store = store;
  }

  async save(payload) {
    const input = listingInput(payload?.input);
    const draft = validateListing(payload?.draft, input);
    const record = {input:{...input, variant:draft.variant}, draft, updatedAt: new Date().toISOString()};
    await this.store.writeJson(key(input.sku), record);
    return record;
  }

  async get(sku) {
    return this.store.readJson(key(sku));
  }

  async search(query, offset) {
    const term = query.normalize('NFKC').toLowerCase();
    const names = (await this.store.namesStartingWith(prefix)).filter(name => validName.test(name));
    const results = [];
    // Keep file descriptors and MySQL requests bounded when the library grows.
    for (let index = 0; index < names.length; index += 20) {
      const entries = await Promise.all(names.slice(index, index + 20).map(name => this.store.readJson(name)));
      for (const record of entries) {
        if (!record) continue;
        const {input, draft, updatedAt} = record;
        const searchable = [input.sku, input.variant, draft.main.text, draft.main.zh].join(' ').normalize('NFKC').toLowerCase();
        if (searchable.includes(term)) results.push({sku: input.sku, variant: input.variant, title: draft.main.text, updatedAt});
      }
    }
    results.sort((a,b) => b.updatedAt.localeCompare(a.updatedAt) || a.sku.localeCompare(b.sku));
    return {items: results.slice(offset, offset + 25), total: results.length};
  }
}
