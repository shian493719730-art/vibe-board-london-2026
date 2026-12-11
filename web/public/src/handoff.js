import {learn} from './first-steps.js';
import { h, icon, modal, toast, fmtTime, fmtBytes, clear } from './ui.js';
import { AI_ROLES } from '../../shared/roles.js';
import { S, emit, item, canEdit } from './store.js';
import { t } from './i18n.js';
import { receivedFor, renderData,runAgent } from './work.js';

export function openHandoff(linkId,options={}) {
  const l = S.doc.links.find((x) => x.id === linkId);
  const A = l && item(l.from), B = l && item(l.to);
  if (!A || !B || A.type !== 'project' || B.type !== 'project') { toast('只能在两个项目卡之间交接。'); return; }
  if (!canEdit()) { toast('审阅者不能发起交接。'); return; }

  const next=h('input',{type:'checkbox',checked:!!options.runNext}),boardId=S.board.id,userId=S.user?.id;
  const own = (A.outputs || []).filter((o) => o.status === 'confirmed');
  const pending = (A.outputs || []).filter((o) => o.status === 'pending');
  // 沿链转交：上游收到的任务单默认继续往下传，保证验收员能拿到原任务单
  const forwarded = receivedFor(A.id).flatMap((r) => r.outputs.filter((o) => o.kind === '任务单').map((o) => ({ ...o, via: r.fromTitle })));
  const latestByKind = new Map();
  for (const o of own) latestByKind.set(o.kind, o.id);
  const candidates = [
    ...own.map((o) => ({ key: o.id, o, checked: latestByKind.get(o.kind) === o.id, note: `${AI_ROLES[o.role]?.name || '真人'}　${fmtTime(o.at)}` })),
    ...forwarded.filter((f) => !own.some((o) => o.kind === '任务单')).map((f, i) => ({ key: `fw${i}`, o: f, checked: true, note: `沿链转交，来自「${f.via}」` })),
  ];
  const atts = [...(A.attachments || []), ...receivedFor(A.id).flatMap((r) => r.attachments)];
  const prevSummary = own.map((o) => o.data?.summary).filter(Boolean).slice(-2).join('；');

  const summary = h('textarea.textarea', { rows: 4, maxlength: 1200, value: prevSummary ? t(`${prevSummary}。请「${B.title}」接手。`) : '', placeholder: '交了什么、依据什么、下游第一步做什么、要注意什么', tip: '交接摘要：下游真人和 AI 第一眼看到的说明，建议 200 字以内' });
  const outBoxes = candidates.map((c) => h('label.check.block', { tip: c.o.via ? '上游收到的任务单，默认继续往下传，让验收员能对照原任务单' : '勾选后，这份已确认的成果会随交接传给下游' }, h('input', { type: 'checkbox', checked: c.checked, value: c.key }),
    h('span', {}, h('strong', {}, `${c.o.kind}：${c.o.data?.title || ''}`), h('span.muted.small', {}, `　${c.note}`))));
  const attBoxes = atts.map((a) => h('label.check.block', { tip: '勾选后，下游能看到并打开这个附件' }, h('input', { type: 'checkbox', checked: true, value: a.id }), h('span', {}, a.name, h('span.muted.small', {}, `　${fmtBytes(a.size)}`))));
  const preview = h('div.handoff-preview');
  const updatePreview = () => {
    const outs = candidates.filter((c, i) => outBoxes[i].querySelector('input').checked);
    const files = atts.filter((a, i) => attBoxes[i].querySelector('input').checked);
    const nOut = outs.length;
    const hasSheet = outs.some((c) => c.o.kind === '任务单');
    clear(preview,
      h('strong', {}, `预览：「${B.title}」会收到`),
      h('p.pre.preview-summary', {}, summary.value.trim() || '（没有摘要）'),
      h('div.chips', {}, outs.map((c) => h('span.chip', {}, `${c.o.kind}：${c.o.data?.title || ''}`)), files.map((a) => h('span.chip.file', {}, icon('attach', 12), a.name))),
      outs.map((c) => h('details', {}, h('summary', {}, `${c.o.kind}：${c.o.data?.title || ''}`),
        h('p.pre', { 'data-user-content': true }, c.o.data?.summary || ''), renderData(c.o.data))),
      files.map((a) => h('button.btn.sm', { type: 'button', onclick: async () => {
        try { const { openAttachment } = await import('./room.js'); await openAttachment(a); }
        catch (e) { toast(e.message, 'error'); }
      } }, icon('attach', 12), a.name)),
      h('p.muted.small', {}, `共 ${nOut} 份成果、${files.length} 个附件。确认后记录不可修改，下游 AI 岗位只读取这里确认的材料。`),
      B.stage === 'accept' && !hasSheet ? h('p.warn-text', {}, '下游是验收阶段，但没有勾选任务单。独立验收需要对照原任务单。') : null,
      !nOut && !summary.value.trim() ? h('p.warn-text', {}, '摘要和成果都是空的，下游拿不到可用的材料。') : null);
  };
  [...outBoxes, ...attBoxes].forEach((b) => b.addEventListener('change', updatePreview));
  summary.addEventListener('input', updatePreview);
  updatePreview();

  modal({
    title: `交接：${A.title} → ${B.title}`,
    wide: true,
    body: h('div.handoff-form', {},
      h('label.lbl', {}, '交接摘要'), summary,
      h('label.lbl', {}, '要传递的成果'),
      candidates.length ? outBoxes : h('p.empty', {}, '上游还没有已确认的成果。先在项目房间确认成果再交接。'),
      pending.length ? h('p.muted.small', {}, `另有 ${pending.length} 份待确认的成果不会被传递。`) : null,
      h('label.lbl', {}, '附件'),
      atts.length ? attBoxes : h('p.empty', {}, '没有附件。'),
      preview,h('label',{},next,S.lang==='en'?'After this confirmed handoff, ask the downstream role to draft the next output (1 real model call).':'确认本次交接后，让下游岗位起草下一份成果（1 次真实模型调用）。')),
    actions: [
      { label: '取消' },
      {
        label: '确认交给下游', primary: true, keepOpen: true, tip: '按上面的预览生成交接记录。确认后不可修改，下游 AI 岗位只读取这里确认的材料',
        onClick: async (_e, close) => {
          const pickedOut = candidates.filter((c, i) => outBoxes[i].querySelector('input').checked)
            .map((c) => ({ id: c.o.id, kind: c.o.kind, role: c.o.role, data: c.o.data, provider:c.o.provider||null,model:c.o.model||null,meterRunId:c.o.meterRunId||null,status:'confirmed', via: c.o.via || null }));
          const pickedAtt = atts.filter((a, i) => attBoxes[i].querySelector('input').checked);
          if (!pickedOut.length && !summary.value.trim()) { toast('请至少填写摘要或选择一份成果。'); return; }
          try {
            if(S.board?.id!==boardId||S.user?.id!==userId||!canEdit())throw Error('Board or account changed.');
            const rec = await S.repo.addHandoff(S.board.id, {
              link_id: l.id, from_item: A.id, to_item: B.id, summary: summary.value.trim(),
              payload: { fromTitle: A.title, toTitle: B.title, outputs: pickedOut, attachments: pickedAtt },
            });
            if (!S.handoffs.find((x) => x.id === rec.id)) S.handoffs.push(rec);
            emit('handoffs');learn('handoff');
            close();
            S.fx?.baton?.(l.id);
            S.repo?.snapshot?.(S.board.id, S.doc, `交接给「${B.title}」`);
            toast(`已交给「${B.title}」`, 'ok');
            if(next.checked&&S.board?.id===boardId&&S.user?.id===userId)runAgent(B.id,B.ownerRole,S.lang==='en'?'Continue from the newly confirmed handoff. Follow the original task sheet.':'依据刚确认的交接继续工作，遵循原任务单。',{callApproved:true});
          } catch (e) {
            toast(`交接没有完成：${e.message}`, 'error', 6000);
          }
        },
      },
    ],
  });
}
