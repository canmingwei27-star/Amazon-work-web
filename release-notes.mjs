export const APP_VERSION='1.3.11';

export const RELEASES=Object.freeze({
 '1.3.11':'系统更新进度条图标改为圆环箭头进度，页面其余 UI 不变',
 '1.3.10':'全站统一山路背景皮肤，所有页面与首页同一视觉',
 '1.3.9':'界面收敛：移除集成分析与接口设置入口，车型配对页并入工作台样式',
 '1.3.8':'全站暗色新版界面：深蓝夜色背景与磨砂卡片，所有页面统一暗色',
 '1.3.7':'统一界面风格：车型配对页并入主站主题，集成分析工具栏重新排版',
 '1.3.6':'账号管理新增删除账号，删除后立即失效并退出登录',
 '1.3.5':'更新工作台首页，提供工具卡片搜索及集成分析、车型配对入口。',
 '1.3.4':'新增车型配对，支持 OE 资料、套装及共同适配年份。',
 '1.3.3':'表头边界直接拖动列宽，自动保存并修复过大列间距',
 '1.3.2':'自定义显示列、拖动调序、固定列及保存配置',
 '1.3.1':'集成分析支持手动汇率、商品图片及自定义排序',
 '1.3.0':'新增全部SKU成本与经营集成分析，精简旧功能入口',
 '1.2.12':'销售异常新增退货率，亏损金额支持5美元以内、5至10美元、超过10美元分类',
 '1.2.11':'销售异常仅显示毛利润不高于负15美元商品，增加广告ACOS、CPC、点击及花费',
 '1.2.0':'新增网页系统更新、自动检查、更新前备份和失败回滚',
 '1.2.1':'长表格增加底部悬浮横向滚动条',
 '1.2.2':'工作区表格增加吸顶表头',
 '1.2.3':'固定表头覆盖全部模块，并升级圆润毛玻璃界面',
 '1.2.4':'新增页面切换、滑动和点击反馈动画',
 '1.2.5':'金额、小数指标和百分比统一显示两位小数',
 '1.2.6':'修复店铺归属，统一币种入口并在筛选变化后自动刷新',
 '1.2.7':'更新记录增加版本号和版本特性说明',
 '1.2.8':'全局查询时间升级为赛狐风格双月日历和快捷日期范围',
 '1.2.9':'优化更新记录、版本特性展示和固定方向进度条；统一宽表底部滑条',
 '1.2.10':'新增手机端响应式布局，优化导航、表单、卡片、弹窗与宽表操作'
});

export function enrichUpdateStatus(status){
 const events=(status.events??[]).map(event=>({...event}));
 let attributed=false;
 for(let index=events.length-1;index>=0;index--){const event=events[index];if(!attributed&&event.phase==='updated'&&!event.version&&status.currentVersion){event.version=String(status.currentVersion);attributed=true;}if(event.version&&!event.feature)event.feature=RELEASES[event.version]??'该版本未登记特性说明';}
 return {...status,currentRelease:RELEASES[APP_VERSION],events};
}

