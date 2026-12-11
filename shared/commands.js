export const COMMANDS=[
 ['brief','简报','Project brief','项目简报'],['weekly','周报','Weekly update','本周周报'],['todo','待办','My inbox','我的待办'],['away','离开摘要','While I was away','离开期间摘要'],['roundtable','圆桌','Small roundtable','小型圆桌'],['compare','竞稿','Compare model drafts','多模型竞稿'],['tour','导览','Board tour','画板导览'],['meeting','导入纪要','Import meeting notes','导入会议纪要'],['cost','花费','Costs and budgets','花费与预算'],['help','帮助','Help and shortcuts','帮助与快捷键']
];
export function parseCommand(text){const match=String(text).match(/^\/([^\s]+)(?:\s+([\s\S]*))?$/);if(!match)return null;const row=COMMANDS.find(c=>c[0]===match[1].toLowerCase()||c[1]===match[1]);return row?{id:row[0],argument:match[2]||''}:null;}
