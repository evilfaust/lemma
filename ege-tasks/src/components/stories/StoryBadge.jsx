import { BulbOutlined, CrownOutlined, ExperimentOutlined, FireOutlined, SearchOutlined, StarOutlined } from '@ant-design/icons';
import { STORY_REWARDS } from '../../utils/stories';
import './storyBadges.css';

const icons = { orbit: ExperimentOutlined, spark: FireOutlined, eureka: BulbOutlined, detective: SearchOutlined, architect: StarOutlined, master: CrownOutlined };
export default function StoryBadge({ rewardKey, special = false, small = false }) {
  const reward = STORY_REWARDS[rewardKey] || STORY_REWARDS.spark;
  const Icon = icons[rewardKey] || FireOutlined;
  return <span className={`story-badge${special ? ' story-badge--special' : ''}${small ? ' story-badge--small' : ''}`} role="img" aria-label={reward.title}><Icon aria-hidden="true" /></span>;
}
