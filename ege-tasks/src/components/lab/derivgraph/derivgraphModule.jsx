// Тренажёр «График функции и производная» (база №7, профиль №8). Ход —
// `stageGame.js`, чертёж с отметками — `GraphMarks`, остальное — `StageBoard`.
import * as core from '../../../utils/lab/derivgraphTrainer';
import { stageModule, Fig } from '../trainer/stageModule';
import StepHint from '../trainer/StepHint';
import { Tex, TexText } from '../trainer/Tex';
import GraphMarks from './GraphMarks';

const Statement = ({ s, dispatch }) => (
  <div>
    <div className="stg-story"><TexText text={s.task.question} /></div>
    <GraphMarks s={s} dispatch={dispatch} />
  </div>
);
const isPiece = (s) => s.task.stages[s.si].shape === 'piece';

export default stageModule({
  core,
  key: 'derivgraph',
  title: 'График функции и производная',
  heroText: 'Девять уровней по пять заданий. Главное — не перепутать, что нарисовано: функция или её производная. Сначала решаем, что искать на рисунке, потом отмечаем это прямо на графике и считаем ответ.',
  INSTRUCTIONS: {
    look: ['Реши, что искать на рисунке.', 'Сначала посмотри, что нарисовано: функция или её производная.'],
    mark: (s) => (isPiece(s) ? ['Нажми на каждый подходящий участок графика.', 'Ещё раз нажмёшь — отметка снимется.'] : ['Нажми на каждую подходящую точку.', 'Ещё раз нажмёшь — отметка снимется.']),
    trait: ['Выбери характеристику точки.', 'Одна характеристика — одной точке.'],
    value: ['Посчитай и набери ответ.', 'Дробь — с запятой или через «/».'],
  },
  hints: {
    look: (s) => (s.task.kind === 'tangent' ? null : (
      <StepHint figure={<Fig lines={["f'(x) > 0:\\ f \\nearrow", "f'(x) < 0:\\ f \\searrow"]} />}>
        <b>Знак</b> производной говорит, <b>куда идёт</b> функция. На графике <Tex tex="f" /> смотри, вверх он или вниз, на графике <Tex tex="f'" /> — выше оси или ниже.
      </StepHint>
    )),
    trait: (s) => (s.task.kind === 'signs' ? (
      <StepHint figure={<Fig lines={['f > 0:\\ \\text{выше оси}', "f' > 0:\\ \\text{идёт вверх}"]} />}>
        Сначала знак <b>функции</b> — выше оси точка или ниже, потом знак <b>производной</b> — вверх идёт график или вниз.
      </StepHint>
    ) : (
      <StepHint figure={<Fig lines={["f'(x_0) = \\dfrac{\\text{вверх}}{\\text{вправо}}"]} />}>
        Сначала знак: касательная идёт вверх или вниз. Потом крутизна: чем круче, тем больше число по модулю.
      </StepHint>
    )),
  },
  textLog: true,
  Statement,
});
