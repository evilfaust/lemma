import { memo, useMemo } from 'react';
import MathRenderer from '../MathRenderer';
import { rewriteImageUrls } from '../TaskStatementRenderer';
import { splitSideFigure } from '../print-sheet/sideFigure';
import { PB_BASE_URL } from '../../services/pocketbaseUrl';

const NO_IMAGES = [];
const pictureOf = task => task.image_url || (task.image ? `${PB_BASE_URL}/api/files/tasks/${task.id}/${task.image}` : '');

/** Условие: единственный чертёж — сбоку справа, как на печатном листе. */
export const StatementText = memo(function StatementText({ md, picture, images }) {
  const { figure, text } = useMemo(
    () => splitSideFigure(rewriteImageUrls(md, images), { externalImage: Boolean(picture) }),
    [md, picture, images],
  );
  const own = picture && <img src={picture} alt="Чертёж к задаче" loading="lazy" />;
  return (
    <>
      {figure && <div className="we-fig">{figure.kind === 'external' ? own : <MathRenderer text={figure.md} />}</div>}
      <MathRenderer text={text} />
      {!figure && own}
    </>
  );
});

export default function Statement({ task, images = NO_IMAGES, answer = false }) {
  const known = String(task.answer ?? '').trim();
  return (
    <div className="we-stm">
      <StatementText md={task.statement_md || ''} picture={pictureOf(task)} images={images} />
      {answer && (
        <div className={`we-an${known ? '' : ' is-missing'}`}>
          Ответ: <b>{known ? <MathRenderer text={known} /> : 'не задан'}</b>
        </div>
      )}
    </div>
  );
}
