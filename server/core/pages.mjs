import {readFile} from 'node:fs/promises';

const root = new URL('../../public/', import.meta.url);
const views = {
  accounts: 'system/accounts/view.html',
  ai: 'system/ai/view.html',
  launcher: 'ui/workbench.html',
  listing: 'features/listing/view.html',
  skills: 'system/skills/view.html',
  updates: 'system/updates/view.html',
};

export async function renderWorkbench() {
  const [shell, ...parts] = await Promise.all([
    readFile(new URL('ui/shell.html', root), 'utf8'),
    ...Object.values(views).map(path => readFile(new URL(path, root), 'utf8')),
  ]);
  const content = Object.fromEntries(Object.keys(views).map((name, index) => [name, parts[index]]));
  content.accounts = content.accounts.replace('<!-- view:ai -->', () => content.ai);
  return shell.replace(/<!-- view:(\w+) -->/g, (_, name) => {
    if (!Object.hasOwn(content, name)) throw new Error('Unknown page fragment: ' + name);
    return content[name];
  });
}
