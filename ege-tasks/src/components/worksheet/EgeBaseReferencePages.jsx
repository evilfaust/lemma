import './egeBaseReference.css';

export const EGE_BASE_REFERENCE_PDF = '/reference/ege-base/lemma-ege-base-reference.pdf';
export const EGE_BASE_REFERENCE_PAGES = [
  'Алгебра: таблица квадратов, квадратные корни, квадратное уравнение и формулы сокращённого умножения',
  'Степени, логарифмы и геометрия: средние линии, теорема Пифагора, окружность и правильный треугольник',
  'Площади фигур, площади поверхностей и объёмы тел',
  'Тригонометрические функции, таблица значений, линейная функция и геометрический смысл производной',
];

/** Векторные страницы исходного PDF: содержание сохранено без повторного набора. */
export default function EgeBaseReferencePages({ variantNumber, kimStyle = false, preview = true }) {
  return (
    <section
      aria-label={`Справочные материалы к варианту ${variantNumber}`}
      className={`ege-base-reference${kimStyle ? ' ege-base-reference--kim' : ''}${!preview ? ' ege-base-reference--print-only' : ''}`}
    >
      <div className="ege-base-reference-label no-print" data-html2canvas-ignore>
        Справочные материалы · Вариант {variantNumber}
      </div>
      {EGE_BASE_REFERENCE_PAGES.map((description, index) => (
        <div className="ege-base-reference-page" key={index}>
          <img
            src={`/reference/ege-base/page-${index + 1}.svg`}
            alt={`Страница ${index + 1} из 4. ${description}`}
            width={595.32}
            height={841.92}
          />
        </div>
      ))}
    </section>
  );
}
