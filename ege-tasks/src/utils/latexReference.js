// Справочник LaTeX для панели «LaTeX» в окне задачи (task-editor/LatexPanel).
// Основа — «LaTeX Mathematical Symbols» (symbols.pdf) + то, чего там нет, а в
// школьных задачах нужно: системы, совокупности, tg/ctg, дуга, промежутки.
//
// ‹…› в команде — место, которое после вставки выделено (или занято тем, что
// учитель выделил в поле). Команды — без долларов: их ставит latexInsert.
// Сторож __tests__/latexReference.test.jsx рисует каждую команду KaTeX'ом.

const SLOT = /‹([^›]*)›/;

/** Команда без отметок места: её показываем и рисуем. */
export const plainTex = (tex) => tex.replace(SLOT, '$1');

/** Шаблон: команда, название, слова для поиска. */
const t = (tex, name, words = '') => ({ tex, name, words });
/** Символы без названий — ищутся по самой команде. */
const list = (text) => text.trim().split(/\s+/).map((tex) => t(tex, ''));

/** view: 'rows' — строка «вид · название · код», 'tiles' — плитка символов. */
export const LATEX_SECTIONS = [
  {
    key: 'basic', title: 'Дроби и корни', view: 'rows', items: [
      t('\\frac{‹a›}{b}', 'дробь', 'деление черта'),
      t('\\dfrac{‹a›}{b}', 'дробь крупная, в строке текста', 'деление большая'),
      t('2\\dfrac{‹1›}{3}', 'смешанное число', 'дробь'),
      t('x^{‹2›}', 'степень', 'показатель квадрат куб верхний индекс'),
      t('x_{‹1›}', 'нижний индекс', 'номер'),
      t('x_{‹1›}^{2}', 'индекс и степень вместе'),
      t('\\sqrt{‹x›}', 'квадратный корень', 'радикал корни'),
      t('\\sqrt[‹3›]{x}', 'корень степени n', 'кубический радикал корни'),
      t('a \\cdot b', 'умножить (точка)', 'умножение произведение'),
      t('a \\times b', 'умножить (крест)', 'умножение на размер'),
      t('a : b', 'разделить', 'деление отношение'),
      t('a \\div b', 'разделить (обелюс)', 'деление'),
      t('\\pm', 'плюс-минус'),
      t('\\mp', 'минус-плюс'),
      t('\\left| ‹x› \\right|', 'модуль', 'абсолютная величина'),
      t('\\left\\vert ‹x› \\right\\vert', 'модуль в ячейке таблицы: знак | там делит столбцы', 'абсолютная величина'),
      t('0{,}5', 'десятичная дробь без лишнего пробела после запятой', 'число'),
      t('0{,}(‹3›)', 'периодическая дробь', 'период десятичная'),
      t('25\\%', 'процент', 'проценты'),
    ],
  },
  {
    key: 'systems', title: 'Системы', view: 'rows', items: [
      t('\\begin{cases} ‹x + y = 5›, \\\\ x - y = 1 \\end{cases}', 'система уравнений', 'неравенств фигурная скобка'),
      t('\\begin{cases} ‹x + y + z = 6›, \\\\ x - y = 1, \\\\ y + z = 5 \\end{cases}', 'система из трёх уравнений', 'неравенств фигурная скобка'),
      t('\\left[ \\begin{array}{l} ‹x = 1›, \\\\ x = -3 \\end{array} \\right.', 'совокупность', 'уравнений неравенств квадратная скобка или'),
      t('\\left[ \\begin{array}{l} \\begin{cases} ‹x > 0›, \\\\ y = 1, \\end{cases} \\\\ x = -3 \\end{array} \\right.', 'совокупность с системой внутри', 'уравнений неравенств'),
      t('\\begin{cases} ‹x > 0›, \\\\ \\left[ \\begin{array}{l} x < 1, \\\\ x > 3 \\end{array} \\right. \\end{cases}', 'система с совокупностью внутри', 'уравнений неравенств'),
      t('f(x) = \\begin{cases} ‹x^2›, & \\text{если } x \\ge 0, \\\\ -x, & \\text{если } x < 0 \\end{cases}', 'кусочная функция', 'задана условия если'),
      t('\\begin{aligned} ‹2x + 3› &= 7 \\\\ 2x &= 4 \\\\ x &= 2 \\end{aligned}', 'решение столбиком, знаки = друг под другом', 'выравнивание преобразования несколько строк'),
      t('\\left. \\begin{array}{l} ‹a \\parallel b› \\\\ b \\parallel c \\end{array} \\right\\} \\Rightarrow a \\parallel c', 'скобка справа: из условий следует', 'фигурная вывод доказательство'),
    ],
  },
  {
    key: 'geometry', title: 'Геометрия', view: 'rows', items: [
      t('a \\parallel b', 'параллельные прямые', 'параллельны параллельность'),
      t('a \\nparallel b', 'не параллельны', 'прямые'),
      t('a \\perp b', 'перпендикулярные прямые', 'перпендикулярны перпендикуляр перпендикулярность'),
      t('\\angle ‹ABC›', 'угол', 'углы угла'),
      t('\\angle ABC = ‹90›^\\circ', 'угол в градусах', 'градус градусы величина'),
      t('‹30›^\\circ', 'градусы', 'градус'),
      t("30^\\circ 15' 20''", 'градусы, минуты, секунды', 'градус'),
      t('\\triangle ‹ABC›', 'треугольник', 'треугольники'),
      t('\\triangle ABC \\sim \\triangle A_1B_1C_1', 'подобные треугольники', 'подобие подобны'),
      t('\\triangle ABC = \\triangle A_1B_1C_1', 'равные треугольники', 'равенство равны'),
      t('\\overset{\\frown}{‹AB›}', 'дуга', 'окружность дуги'),
      t('\\vec{‹a›}', 'вектор одной буквой', 'векторы стрелка'),
      t('\\overrightarrow{‹AB›}', 'вектор двумя буквами', 'векторы стрелка'),
      t('\\left| \\overrightarrow{‹AB›} \\right|', 'длина вектора', 'модуль векторы'),
      t('\\vec{a}\\,\\{‹2›; -3\\}', 'координаты вектора', 'векторы'),
      t('\\overline{‹AB›}', 'черта сверху', 'отрезок число цифрами'),
      t('S_{\\triangle ‹ABC›}', 'площадь треугольника', 'площади'),
      t('S_{\\text{‹бок›}}', 'площадь с русским индексом', 'боковой полной поверхности основания'),
      t('A \\in \\alpha', 'точка лежит в плоскости', 'принадлежит прямой'),
      t('a \\subset \\alpha', 'прямая лежит в плоскости', 'содержится'),
      t('a \\cap b = O', 'прямые пересекаются в точке', 'пересечение'),
      t('(ABC) \\parallel (A_1B_1C_1)', 'параллельные плоскости', 'плоскость параллельны'),
      t('\\widehat{‹ABC›}', 'угол «крышкой»', 'дуга величина'),
      t('\\measuredangle', 'измеренный угол'),
      t('\\sphericalangle', 'угол с дугой'),
      t('\\square', 'квадрат', 'четырёхугольник'),
      t('\\cong', 'конгруэнтны', 'равны'),
    ],
  },
  {
    key: 'compare', title: 'Сравнения', view: 'rows', items: [
      t('\\leqslant', 'меньше или равно (наклонная черта)', 'неравенство не больше'),
      t('\\geqslant', 'больше или равно (наклонная черта)', 'неравенство не меньше'),
      t('\\le', 'меньше или равно', 'неравенство не больше \\leq'),
      t('\\ge', 'больше или равно', 'неравенство не меньше \\geq'),
      t('\\ne', 'не равно', 'неравно \\neq'),
      t('\\approx', 'приблизительно равно', 'примерно около'),
      t('\\equiv', 'тождественно равно', 'тождество сравнение по модулю'),
      t('a \\equiv b \\pmod{‹m›}', 'сравнение по модулю', 'остаток'),
      t('a \\mathrel{\\vdots} b', 'a делится на b', 'делимость кратно'),
      t('a \\mid b', 'a делит b', 'делимость делитель'),
      t('a \\nmid b', 'a не делит b', 'делимость'),
      t('\\sim', 'подобно, эквивалентно', 'тильда'),
      t('\\propto', 'пропорционально'),
      t('\\ll', 'много меньше'),
      t('\\gg', 'много больше'),
      t('\\vee', 'знак сравнения «галочка»', 'сравнить числа или'),
      t('\\lessgtr', 'меньше или больше', 'сравнить'),
    ],
  },
  {
    key: 'sets', title: 'Множества', view: 'rows', items: [
      t('x \\in (‹1›; 5)', 'промежуток: интервал', 'принадлежит скобки'),
      t('x \\in [‹1›; 5]', 'промежуток: отрезок', 'принадлежит скобки'),
      t('x \\in (-\\infty; ‹2›] \\cup [5; +\\infty)', 'объединение промежутков', 'бесконечность ответ неравенства'),
      t('\\infty', 'бесконечность'),
      t('\\in', 'принадлежит'),
      t('\\notin', 'не принадлежит'),
      t('\\cup', 'объединение'),
      t('\\cap', 'пересечение'),
      t('\\setminus', 'разность множеств', 'без кроме'),
      t('\\subset', 'подмножество', 'содержится включено'),
      t('\\subseteq', 'подмножество или равно', 'содержится'),
      t('\\supset', 'содержит', 'надмножество'),
      t('\\not\\subset', 'не подмножество'),
      t('\\varnothing', 'пустое множество', 'нет решений'),
      t('\\mathbb{R}', 'действительные числа', 'вещественные множество'),
      t('\\mathbb{Z}', 'целые числа', 'множество'),
      t('\\mathbb{N}', 'натуральные числа', 'множество'),
      t('\\mathbb{Q}', 'рациональные числа', 'множество'),
      t('n \\in \\mathbb{Z}', 'n — целое', 'серия корней тригонометрия'),
      t('\\{‹1›; 2; 3\\}', 'множество перечислением', 'фигурные скобки'),
      t('\\{x \\mid ‹x > 0›\\}', 'множество по условию', 'фигурные скобки таких что'),
      t('\\forall', 'для любого', 'квантор всех каждого'),
      t('\\exists', 'существует', 'квантор'),
      t('\\nexists', 'не существует', 'квантор'),
      t('\\land', 'и (конъюнкция)', 'логика'),
      t('\\lor', 'или (дизъюнкция)', 'логика'),
      t('\\neg', 'не (отрицание)', 'логика'),
    ],
  },
  {
    key: 'functions', title: 'Функции', view: 'rows', items: [
      t('\\sin ‹x›', 'синус', 'тригонометрия'),
      t('\\cos ‹x›', 'косинус', 'тригонометрия'),
      t('\\operatorname{tg} ‹x›', 'тангенс', 'тригонометрия tan'),
      t('\\operatorname{ctg} ‹x›', 'котангенс', 'тригонометрия cot'),
      t('\\sin^2 ‹x›', 'квадрат синуса', 'степень тригонометрия'),
      t('\\arcsin ‹x›', 'арксинус', 'тригонометрия'),
      t('\\arccos ‹x›', 'арккосинус', 'тригонометрия'),
      t('\\operatorname{arctg} ‹x›', 'арктангенс', 'тригонометрия arctan'),
      t('\\operatorname{arcctg} ‹x›', 'арккотангенс', 'тригонометрия'),
      t('\\log_{‹2›} x', 'логарифм', 'основание'),
      t('\\log_{‹2›}^2 x', 'квадрат логарифма', 'степень'),
      t('\\lg ‹x›', 'десятичный логарифм'),
      t('\\ln ‹x›', 'натуральный логарифм'),
      t("f'(‹x›)", 'производная', 'штрих'),
      t("\\left( ‹x^2› \\right)'", 'производная выражения', 'штрих'),
      t('\\int ‹x^2› \\, dx', 'неопределённый интеграл', 'первообразная'),
      t('\\int\\limits_{‹a›}^{b} f(x) \\, dx', 'определённый интеграл', 'пределы'),
      t('\\left. F(x) \\right|_{‹a›}^{b}', 'подстановка пределов', 'интеграл ньютон лейбниц'),
      t('\\lim\\limits_{x \\to ‹0›} f(x)', 'предел', 'стремится'),
      t('\\sum\\limits_{‹i = 1›}^{n} a_i', 'сумма', 'сигма ряд'),
      t('\\prod\\limits_{‹i = 1›}^{n} a_i', 'произведение', 'пи'),
      t('\\max\\limits_{[‹a›; b]} f(x)', 'наибольшее на отрезке', 'максимум'),
      t('\\min\\limits_{[‹a›; b]} f(x)', 'наименьшее на отрезке', 'минимум'),
      t('C_{‹n›}^{k}', 'число сочетаний', 'комбинаторика'),
      t('\\binom{‹n›}{k}', 'биномиальный коэффициент', 'сочетания комбинаторика'),
      t('n!', 'факториал', 'комбинаторика'),
      t('\\operatorname{‹НОД›}(a, b)', 'своя функция прямым шрифтом', 'нод нок название'),
    ],
  },
  {
    key: 'brackets', title: 'Скобки', view: 'rows', items: [
      t('\\left( ‹\\dfrac{a}{b}› \\right)', 'круглые скобки по высоте содержимого', 'большие'),
      t('\\left[ ‹\\dfrac{a}{b}› \\right]', 'квадратные скобки по высоте', 'большие'),
      t('\\left\\{ ‹\\dfrac{a}{b}› \\right\\}', 'фигурные скобки по высоте', 'большие дробная часть'),
      t('\\{ ‹a› \\}', 'фигурные скобки', 'дробная часть'),
      t('\\lfloor ‹x› \\rfloor', 'округление вниз', 'целая часть пол'),
      t('\\lceil ‹x› \\rceil', 'округление вверх', 'потолок'),
      t('\\langle ‹a, b› \\rangle', 'угловые скобки'),
      t('\\left\\Vert ‹a› \\right\\Vert', 'двойная черта', 'норма'),
      t('\\underbrace{‹a + a + \\ldots + a›}_{n}', 'скобка снизу с подписью', 'фигурная раз слагаемых'),
      t('\\overbrace{‹a + b + c›}^{n}', 'скобка сверху с подписью', 'фигурная'),
    ],
  },
  {
    key: 'look', title: 'Текст и вид', view: 'rows', items: [
      t('\\text{‹если›}', 'слова внутри формулы', 'текст русский'),
      t('a \\quad b', 'широкий пробел', 'отступ'),
      t('a \\, b', 'узкий пробел', 'отступ'),
      t('\\ldots', 'многоточие', 'точки'),
      t('\\cdots', 'многоточие по центру', 'точки'),
      t('\\Rightarrow', 'следует', 'стрелка следовательно'),
      t('\\Leftrightarrow', 'равносильно', 'стрелка тогда и только тогда эквивалентно'),
      t('\\to', 'стрелка, стремится к'),
      t('\\xrightarrow{‹x = 1›}', 'стрелка с подписью'),
      t('\\overset{‹\\text{ОДЗ}›}{=}', 'подпись над знаком', 'сверху'),
      t('\\underset{‹x \\to 0›}{=}', 'подпись под знаком', 'снизу'),
      t('\\boxed{‹x = 2›}', 'рамка вокруг ответа', 'ответ'),
      t('\\cancel{‹x›}', 'зачеркнуть', 'сократить сокращение'),
      t('\\underline{‹x›}', 'подчеркнуть', 'черта снизу'),
      t('\\textcolor{red}{‹x›}', 'цвет', 'красный blue green'),
      t('\\mathbf{‹x›}', 'полужирный', 'жирный'),
      t('\\mathrm{‹см›}', 'прямой шрифт', 'единицы измерения'),
      t('\\displaystyle ‹\\sum_{i=1}^{n} a_i›', 'крупно, как в отдельной строке', 'размер большой \\textstyle \\scriptstyle'),
      t('{\\small ‹x + 1›}', 'мельче', 'размер маленький \\tiny \\scriptsize \\footnotesize'),
      t('{\\large ‹x + 1›}', 'крупнее', 'размер большой \\Large \\LARGE \\huge \\Huge'),
    ],
  },
  {
    key: 'arrays', title: 'Матрицы', view: 'rows', items: [
      t('\\begin{pmatrix} ‹a› & b \\\\ c & d \\end{pmatrix}', 'матрица в круглых скобках', 'таблица'),
      t('\\begin{vmatrix} ‹a› & b \\\\ c & d \\end{vmatrix}', 'определитель', 'матрица детерминант'),
      t('\\begin{bmatrix} ‹a› & b \\\\ c & d \\end{bmatrix}', 'матрица в квадратных скобках', 'таблица'),
      t('\\begin{array}{c|cc} ‹x› & 1 & 2 \\\\ \\hline y & 3 & 4 \\end{array}', 'таблица с линиями: l, c, r — выравнивание, | — черта', 'массив столбцы'),
      t('\\begin{array}{r} ‹125› \\\\ +\\ 48 \\\\ \\hline 173 \\end{array}', 'сложение столбиком', 'вычитание сумма'),
    ],
  },
  {
    key: 'greek', title: 'Греческие', view: 'tiles', items: [
      t('\\alpha', 'альфа'), t('\\beta', 'бета'), t('\\gamma', 'гамма'), t('\\delta', 'дельта'),
      t('\\varepsilon', 'эпсилон'), t('\\epsilon', 'эпсилон второй'), t('\\zeta', 'дзета'), t('\\eta', 'эта'),
      t('\\theta', 'тета'), t('\\vartheta', 'тета рукописная'), t('\\iota', 'йота'), t('\\kappa', 'каппа'),
      t('\\lambda', 'лямбда'), t('\\mu', 'мю'), t('\\nu', 'ню'), t('\\xi', 'кси'), t('\\pi', 'пи'), t('\\rho', 'ро'),
      t('\\sigma', 'сигма'), t('\\tau', 'тау'), t('\\upsilon', 'ипсилон'), t('\\varphi', 'фи'), t('\\phi', 'фи прямая'),
      t('\\chi', 'хи'), t('\\psi', 'пси'), t('\\omega', 'омега'),
      t('\\Gamma', 'гамма большая'), t('\\Delta', 'дельта большая', 'дискриминант приращение'), t('\\Theta', 'тета большая'),
      t('\\Lambda', 'лямбда большая'), t('\\Xi', 'кси большая'), t('\\Pi', 'пи большая'), t('\\Sigma', 'сигма большая'),
      t('\\Upsilon', 'ипсилон большая'), t('\\Phi', 'фи большая'), t('\\Psi', 'пси большая'), t('\\Omega', 'омега большая'),
      ...list('\\varkappa \\varpi \\varrho \\varsigma \\digamma \\aleph \\beth \\daleth \\gimel'),
    ],
  },
  {
    key: 'arrows', title: 'Стрелки', view: 'tiles', items: [
      t('\\leftarrow', 'влево'), t('\\rightarrow', 'вправо'), t('\\uparrow', 'вверх', 'возрастает'), t('\\downarrow', 'вниз', 'убывает'),
      t('\\nearrow', 'вверх вправо', 'функция возрастает'), t('\\searrow', 'вниз вправо', 'функция убывает'),
      t('\\leftrightarrow', 'в обе стороны'), t('\\mapsto', 'отображение'), t('\\Leftarrow', 'следует обратно'), t('\\rightleftharpoons', 'обратимо'),
      ...list(`\\longleftarrow \\longrightarrow \\Longleftarrow \\Longrightarrow \\longleftrightarrow \\Longleftrightarrow
        \\updownarrow \\Uparrow \\Downarrow \\Updownarrow \\longmapsto \\hookleftarrow \\hookrightarrow \\swarrow \\nwarrow
        \\leftharpoonup \\rightharpoonup \\leftharpoondown \\rightharpoondown \\leadsto \\dashrightarrow \\dashleftarrow
        \\leftleftarrows \\rightrightarrows \\leftrightarrows \\rightleftarrows \\Lleftarrow \\twoheadleftarrow
        \\twoheadrightarrow \\leftarrowtail \\rightarrowtail \\looparrowleft \\looparrowright \\leftrightharpoons
        \\curvearrowleft \\curvearrowright \\circlearrowleft \\circlearrowright \\Lsh \\Rsh \\upuparrows \\downdownarrows
        \\upharpoonleft \\upharpoonright \\downharpoonleft \\downharpoonright \\multimap \\leftrightsquigarrow
        \\rightsquigarrow \\nleftarrow \\nrightarrow \\nLeftarrow \\nRightarrow \\nleftrightarrow \\nLeftrightarrow`),
    ],
  },
  {
    key: 'letters', title: 'Буквы и знаки', view: 'tiles', items: [
      t('\\mathbb{‹A›}', 'контурная'), t('\\mathcal{‹A›}', 'каллиграфическая', 'рукописная'), t('\\mathfrak{‹A›}', 'готическая'),
      t('\\mathsf{‹A›}', 'без засечек'), t('\\boldsymbol{‹A›}', 'жирный курсив'), t('\\ell', 'эль рукописная', 'прямая'),
      t('\\hat{‹a›}', 'крышка'), t('\\widehat{‹abc›}', 'широкая крышка'), t('\\bar{‹a›}', 'черта', 'среднее'),
      t('\\tilde{‹a›}', 'тильда'), t('\\widetilde{‹abc›}', 'широкая тильда'), t('\\dot{‹a›}', 'точка'), t('\\ddot{‹a›}', 'две точки'),
      t('\\acute{‹a›}', 'акут', 'ударение'), t('\\grave{‹a›}', 'гравис'), t('\\breve{‹a›}', 'дужка'), t('\\check{‹a›}', 'галочка'),
      t('\\overleftarrow{‹abc›}', 'стрелка влево сверху'), t('\\prime', 'штрих'), t('\\backslash', 'обратная черта'),
      t('\\S', 'параграф'), t('\\copyright', 'авторское право'), t('\\pounds', 'фунт'), t('\\checkmark', 'галочка'),
      ...list(`\\hbar \\hslash \\imath \\jmath \\wp \\Re \\Im \\partial \\nabla \\eth \\mho \\Finv \\Game \\Bbbk \\complement
        \\surd \\bigstar \\clubsuit \\diamondsuit \\heartsuit \\spadesuit \\sharp \\flat \\natural \\circledS \\dagger \\ddagger \\P`),
    ],
  },
  {
    key: 'rare', title: 'Редкие', view: 'tiles', items: [
      t('\\therefore', 'следовательно'), t('\\because', 'так как', 'потому что'), t('\\circ', 'композиция', 'кружок'),
      t('\\bullet', 'точка жирная'), t('\\oplus', 'плюс в круге'), t('\\otimes', 'умножить в круге'), t('\\vdots', 'точки вниз', 'многоточие'),
      t('\\ddots', 'точки наискосок', 'многоточие'), t('\\iint', 'двойной интеграл'), t('\\oint', 'интеграл по контуру'),
      ...list(`\\tan \\cot \\arctan \\sec \\csc \\sinh \\cosh \\tanh \\coth \\exp \\arg \\deg \\det \\dim \\ker \\hom \\gcd
        \\inf \\sup \\liminf \\limsup \\Pr`),
      ...list(`\\emptyset \\Box \\ast \\star \\diamond \\bigcirc \\amalg \\odot \\ominus \\oslash \\uplus \\sqcap \\sqcup \\wedge \\wr
        \\lhd \\rhd \\unlhd \\unrhd \\triangleleft \\triangleright \\bigtriangledown \\bigtriangleup \\triangledown \\vartriangle
        \\blacktriangle \\blacktriangledown \\blacksquare \\blacklozenge \\lozenge \\Diamond \\diagup \\diagdown \\backprime
        \\centerdot \\circledast \\circledcirc \\circleddash \\dotplus \\divideontimes \\boxplus \\boxminus \\boxtimes \\boxdot
        \\barwedge \\doublebarwedge \\veebar \\curlywedge \\curlyvee \\Cap \\Cup \\intercal \\leftthreetimes \\rightthreetimes
        \\top \\bot \\coprod \\biguplus \\bigcap \\bigcup \\bigoplus \\bigotimes \\bigodot \\bigvee \\bigwedge \\bigsqcup \\iiint
        \\ulcorner \\urcorner \\llcorner \\lrcorner
        \\prec \\succ \\preceq \\succeq \\simeq \\asymp \\doteq \\models \\vdash \\dashv \\ni \\supseteq \\sqsubset \\sqsupset
        \\sqsubseteq \\sqsupseteq \\smile \\frown \\bowtie \\Join \\ltimes \\rtimes
        \\approxeq \\thicksim \\thickapprox \\backsim \\backsimeq \\triangleq \\circeq \\eqcirc \\bumpeq \\Bumpeq \\doteqdot
        \\fallingdotseq \\risingdotseq \\varpropto \\between \\pitchfork \\backepsilon \\shortmid \\shortparallel
        \\smallfrown \\smallsmile \\Vdash \\vDash \\Vvdash
        \\leqq \\geqq \\eqslantless \\eqslantgtr \\lesssim \\gtrsim \\lessapprox \\gtrapprox \\lessdot \\gtrdot \\lll \\ggg
        \\gtrless \\lesseqgtr \\gtreqless \\lesseqqgtr \\gtreqqless \\precsim \\succsim \\precapprox \\succapprox
        \\preccurlyeq \\succcurlyeq \\curlyeqprec \\curlyeqsucc \\Subset \\Supset \\subseteqq \\supseteqq
        \\blacktriangleleft \\blacktriangleright \\vartriangleleft \\vartriangleright \\trianglelefteq \\trianglerighteq
        \\ncong \\nsim \\nless \\ngtr \\nleq \\ngeq \\nleqq \\ngeqq \\nleqslant \\ngeqslant \\nprec \\nsucc \\npreceq \\nsucceq
        \\nsubseteq \\nsupseteq \\nsubseteqq \\nsupseteqq \\subsetneq \\supsetneq \\subsetneqq \\supsetneqq
        \\varsubsetneq \\varsupsetneq \\varsubsetneqq \\varsupsetneqq \\nshortmid \\nshortparallel \\nvdash \\nvDash \\nVDash
        \\ntriangleleft \\ntriangleright \\ntrianglelefteq \\ntrianglerighteq \\lneq \\gneq \\lneqq \\gneqq \\lnsim \\gnsim
        \\lnapprox \\gnapprox \\lvertneqq \\gvertneqq \\precnsim \\succnsim \\precnapprox \\succnapprox`),
    ],
  },
];

const clean = (text) => text.toLowerCase().replace(/ё/g, 'е');
// Окончания не важны: «параллельные» и «параллельны» — одно и то же.
const stem = (word) => (/^[а-я]+$/.test(word) ? word.slice(0, Math.max(4, word.length - 2)) : word);

/** Все команды, где есть каждое слово запроса; совпавшие с начала слова — первыми. */
export function searchLatex(query) {
  const words = clean(query).split(/[\s,.;]+/).filter(Boolean).map(stem);
  if (!words.length) return [];
  const starts = []; const rest = [];
  LATEX_SECTIONS.forEach(({ items }) => items.forEach((item) => {
    const text = ` ${clean(`${item.name} ${item.words} ${plainTex(item.tex)}`)}`;
    if (!words.every((word) => text.includes(word))) return;
    const atStart = words.every((word) => text.split(/[\s\\{(«]+/).some((part) => part.startsWith(word.replace(/^\\/, ''))));
    (atStart ? starts : rest).push(item);
  }));
  // Ищут по команде — сначала она сама, потом длинные заготовки с ней.
  if (/[a-z\\]/.test(query.toLowerCase())) starts.sort((a, b) => a.tex.length - b.tex.length);
  return [...starts, ...rest];
}
