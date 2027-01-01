// Чертёж по условию: ответ модели проверяет движок, найденное уходит ей одним
// повтором, дальше правит учитель. Сеть — снаружи (request), здесь только ход.
import { parseStereoBlock } from './dsl';
import { evaluateScene } from './scene';
import { draftMismatches } from './draftCheck';
import { bestView } from './bestView';

/** Текст блока → { errors, mismatches }: что движок не понял и что разошлось с условием. */
export function checkDraft(block, statement) {
  const parsed = parseStereoBlock(block);
  const lines = String(block).split('\n');
  return {
    errors: parsed.errors.map((e) => `«${(lines[e.line - 1] || '').trim()}» — ${e.message}`),
    mismatches: draftMismatches(statement, evaluateScene(parsed.scene)),
  };
}

const weight = (c) => c.errors.length * 2 + c.mismatches.length;

/** Ракурс, в котором точки не сливаются, — строкой «вид …». */
export function withBestView(block) {
  if (/^вид\s/m.test(block)) return block;
  const view = bestView([evaluateScene(parseStereoBlock(block).scene)]);
  return view ? `${block}\nвид ${Math.round(view.yaw)} ${Math.round(view.pitch)}` : block;
}

/**
 * @param request({ statement, section, previous?, errors? }) → { block } | { refuse }
 * @returns { block } | { refuse } — проверку текста экран показывает сам, он правится
 */
export async function draftStereo({ statement, section = false, request }) {
  const first = await request({ statement, section });
  if (!first.block) return { refuse: first.refuse || 'модель не дала чертежа' };
  let best = { block: first.block, ...checkDraft(first.block, statement) };
  if (weight(best)) {
    try {
      const second = await request({
        statement, section, previous: best.block, errors: [...best.errors, ...best.mismatches],
      });
      if (second.block) {
        const next = { block: second.block, ...checkDraft(second.block, statement) };
        if (weight(next) < weight(best)) best = next;
      }
    } catch (e) {
      // Первый черновик уже есть — сбой повтора его не отменяет.
      console.warn('draftStereo: повтор', e);
    }
  }
  return { block: withBestView(best.block) };
}
