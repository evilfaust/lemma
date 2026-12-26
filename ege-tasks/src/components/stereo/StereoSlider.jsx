import DrawingSlider from '../shared/DrawingSlider';
import { sliderTargets } from '../../utils/stereo/slider';

const GROUPS = [['point', 'Точки'], ['size', 'Размеры тела']];

/** Ползунок стереоредактора: точка на ребре или размер тела. */
export default function StereoSlider(props) {
  return (
    <DrawingSlider
      getTargets={sliderTargets}
      groups={GROUPS}
      openLabel="Ползунок: точка или размер"
      emptyText="Поставьте точку на ребро — её можно будет двигать"
      {...props}
    />
  );
}
