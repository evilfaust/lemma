// Самостоятельная работа ученика между уроками: тренажёры, домашние тесты,
// работа над ошибками, каникулы, сторис. Число тренажёров — TRAINERS
// в utils/lab/trainers.js.
const FEATURES = [
  {
    num: '01',
    color: 'cyan',
    wide: true,
    title: '15 тренажёров к ЕГЭ',
    desc: 'Ученик проходит задание по шагам: отмечает участки прямо на графике, ставит знаки на прямой, отбирает корни на окружности. Метод интервалов, производная, текстовые задачи, показательные и логарифмы — от первой части до №13 и №15. Учитель сам решает, какому классу что открыть.',
    tags: ['По шагам', 'Уровни', 'База', 'Профиль'],
  },
  {
    num: '02',
    color: 'pink',
    title: 'Домашние тесты',
    desc: 'Вариант базы на нужный день — сразу нескольким классам. Тест открывается и проверяется сам, результаты у каждого класса свои.',
    tags: ['По расписанию', 'Банк и генераторы'],
  },
  {
    num: '03',
    color: 'purple',
    title: 'Работа над ошибками',
    desc: 'Ученик перерешивает то, что не получилось, и результат обновляется. Первая попытка остаётся видна учителю.',
    tags: ['Исправить', 'Ещё попытка'],
  },
  {
    num: '04',
    color: 'cyan',
    title: 'Каникулярные задания',
    desc: 'План по этапам: общие работы класса и личные — по слабым темам. Учителю — таблица «ученик × этап».',
    tags: ['Этапы', 'Слабые темы'],
  },
  {
    num: '05',
    color: 'pink',
    title: 'Сторис с задачей',
    desc: 'Фото или короткое видео на главной ученика. За ответ и решение — баллы, за баллы — артефакты.',
    tags: ['Фото решения', 'Артефакты'],
  },
]

const PracticeV2 = () => (
  <section className="v2-features v2-section" id="practice">
    <div className="v2-container">
      <div className="v2-section-header v2-reveal">
        <span className="v2-label">Между уроками</span>
        <h2 className="v2-heading" style={{ fontSize: 'clamp(32px, 5vw, 56px)' }}>
          Практика, которую <span className="v2-gradient-text">видит учитель</span>
        </h2>
        <p>Тренажёры, домашние тесты и каникулярные задания — в том же кабинете ученика.</p>
      </div>

      <div className="v2-bento v2-reveal">
        {FEATURES.map(f => (
          <div
            key={f.num}
            className={`v2-bento-card v2-bento-card--${f.color} ${f.wide ? 'v2-bento-card--wide' : ''} v2-stagger`}
          >
            <div className={`v2-bento-num v2-bento-num--${f.color}`}>{f.num}</div>
            <h3 className="v2-bento-title">{f.title}</h3>
            <p className="v2-bento-desc">{f.desc}</p>
            <div className="v2-bento-tags">
              {f.tags.map((tag, j) => (
                <span key={tag} className={`v2-bento-tag ${j < 2 ? `v2-bento-tag--${f.color}` : ''}`}>
                  {tag}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  </section>
)

export default PracticeV2
