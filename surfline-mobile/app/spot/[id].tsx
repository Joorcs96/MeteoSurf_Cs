import { useLocalSearchParams } from 'expo-router';
import { SPOTS } from '../../src/data/spotsData';
import { SpotOverview } from '../../src/components/v3/SpotOverview';

export default function SpotScreen() {
  const { id } = useLocalSearchParams<{id:string}>();
  const spot = SPOTS.find(s => s.id === id) ?? SPOTS[0];
  return <SpotOverview key={spot.id} spot={spot}/>;
}
