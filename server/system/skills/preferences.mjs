import {createHash} from 'node:crypto';

const scopes=new Set(['automotive-oe','automotive-sku','automotive-batch-images','listing-manual','listing-attachment','general-keywords','general-roots']);

function preferenceKeys(accountId,scope) {
  if(!scopes.has(scope))throw new Error('未知的 Skill 设置范围');
  const account=createHash('sha256').update(String(accountId)).digest('base64url');
  const digest=createHash('sha256').update(JSON.stringify([scope,String(accountId)])).digest('base64url');
  return ['skill-pref-'+digest+'.json','skill-preference-'+scope+'-'+account+'.json'];
}

export function skillPreferences(store,catalog) {
  return {
    async get(accountId,scope) {
      const [key,legacy]=preferenceKeys(accountId,scope);
      const saved=((await store.readJson(key))??(await store.readJson(legacy)))?.skill;
      return saved&&await catalog.get(saved)?saved:'';
    },
    async save(accountId,scope,skill) {
      const [key]=preferenceKeys(accountId,scope);
      if(typeof skill!=='string'||!skill||skill.length>80||!await catalog.get(skill))throw new Error('所选 Skill 已不在技能库');
      await store.writeJson(key,{skill});
      return skill;
    },
  };
}
