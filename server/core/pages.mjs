import {readFile} from 'node:fs/promises';

const root = new URL('../../public/', import.meta.url);
const views = {
  accounts: 'system/accounts/view.html',
  ai: 'system/ai/view.html',
  listing: 'features/listing/view.html',
  'listing-menu': 'features/listing/menu.html',
  'listing-settings': 'features/listing/attachment/settings.html',
  'listing-attachment': 'features/listing/attachment/view.html',
  'listing-manual': 'features/listing/manual/view.html',
  'listing-library': 'features/listing/library/view.html',
  general: 'features/general/view.html',
  'general-menu': 'features/general/menu.html',
  'general-keywords': 'features/general/keywords/view.html',
  'general-images': 'features/general/images/view.html',
  'general-roots': 'features/general/roots/view.html',
  automotive: 'features/automotive/view.html',
  'automotive-menu': 'features/automotive/menu.html',
  'automotive-oe-entry': 'features/automotive/oe-entry/view.html',
  'automotive-oe-search': 'features/automotive/oe-search/view.html',
  'automotive-sku-entry': 'features/automotive/sku-entry/view.html',
  'automotive-batch-images': 'features/automotive/batch-images/view.html',
  skills: 'system/skills/view.html',
  updates: 'system/updates/view.html',
  theme: 'system/theme/view.html',
};

export async function renderWorkbench() {
  const [shell, ...parts] = await Promise.all([
    readFile(new URL('ui/shell.html', root), 'utf8'),
    ...Object.values(views).map(path => readFile(new URL(path, root), 'utf8')),
  ]);
  const content = Object.fromEntries(Object.keys(views).map((name, index) => [name, parts[index]]));
  function render(text, ancestors = []) {
    return text.replace(/<!-- view:([\w-]+) -->/g, (_, name) => {
      if (!Object.hasOwn(content, name) || ancestors.includes(name)) {
        throw new Error('Invalid page fragment: ' + name);
      }
      return render(content[name], [...ancestors, name]);
    });
  }
  return render(shell);
}
