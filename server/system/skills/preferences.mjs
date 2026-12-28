import {createHash} from 'node:crypto';

const scopes=new Set(['automotive-oe','automotive-sku','automotive-batch-images','listing-manual','listing-attachment','general-keywords']);

function preferenceKey(accountId,scope) {
  if(!scopes.has(scope))throw new Error('未知的 Skill 设置范围');
  const account=createHash('sha256').update(String(accountId)).digest('base64url');
  return 'skill-preference-'+scope+'-'+account+'.json';
}

export function skillPreferences(store,catalog) {
  return {
    async get(accountId,scope) {
      const saved=(await store.readJson(preferenceKey(accountId,scope)))?.skill;
      return saved&&await catalog.get(saved)?saved:'';
    },
    async save(accountId,scope,skill) {
      const key=preferenceKey(accountId,scope);
      if(typeof skill!=='string'||!skill||skill.length>80||!await catalog.get(skill))throw new Error('所选 Skill 已不在技能库');
      await store.writeJson(key,{skill});
      return skill;
    },
  };
}
