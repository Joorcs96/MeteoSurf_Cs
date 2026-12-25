import { SPOTS } from '../../src/data/spotsData';
import { useSpotStore } from '../../src/store/useSpotStore';
import { useNearestSpots } from '../../src/services/sensors/useNearestSpots';
import { SpotOverview } from '../../src/components/v3/SpotOverview';

export default function SpotsScreen() {
  const { selectedSpotId, favorites } = useSpotStore();
  const { spots, pressureHpa } = useNearestSpots();
  const spot = SPOTS.find(s => s.id === selectedSpotId) ?? SPOTS.find(s => favorites.includes(s.id)) ?? SPOTS[0];
  return <SpotOverview key={spot.id} home spot={spot} nearest={spots} pressure={pressureHpa}/>;
}
