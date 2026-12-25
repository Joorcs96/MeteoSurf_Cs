import React, { useState } from 'react';
import { Alert, ImageBackground, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { SPOTS, Spot } from '../../data/spotsData';
import { useSpotStore } from '../../store/useSpotStore';
import { useTheme, getRatingLabel } from '../../theme/colors';
import { useForecasts } from '../../services/useForecasts';
import { haversineDistance, SpotWithDistance } from '../../services/sensors/useNearestSpots';
import { clock, decimal, score, week } from '../../core/forecastView';
import type { HourlyForecast } from '../../core/parsers/forecastParser';
import { getStreamsForSpot } from '../../core/parsers/streamParser';
import { SpotCard } from './SpotCard';
import { StatsRow } from './StatsRow';
import { DayTabs } from './DayTabs';
import { Bars24 } from './Bars24';
import { DriversGrid } from './DriversGrid';
import { RatingBadge } from './RatingBadge';
import { FactsList } from './FactsList';
import { Fold } from './Fold';
import { SpotCamera } from './SpotCamera';

interface Props {
  spot: Spot;
  home?: boolean;
  nearest?: SpotWithDistance[];
  pressure?: number | null;
}

export function SpotOverview({spot, home, nearest, pressure}: Props) {
  const { theme, mode, setMode } = useTheme();
  const router = useRouter();
  const { selectSpot, favorites, toggleFavorite } = useSpotStore();
  const { now, forecasts, loading } = useForecasts();
  const [offset, setOffset] = useState(0);
  const [index, setIndex] = useState(0);
  const [camera, setCamera] = useState(false);
  const scroll = React.useRef<ScrollView>(null);
  const hours = forecasts[spot.id]?.hours ?? [];
  const current = (id: string) => forecasts[id]?.hours.find(h => h.time === now);
  const h = current(spot.id);
  const days = week(now).map(day => {
    const list = hours.filter(item => item.time.startsWith(day.key));
    const peak = list.reduce<HourlyForecast | undefined>((best, item) =>
      !best || score(item)! > score(best)! ? item : best, undefined);
    return {...day, list, stars:score(peak), peak: peak ? score(peak) + '/7 · ' + clock(peak.hour) : 'Sin datos'};
  });
  const day = days[offset];
  const next = (home ? hours : day.list).filter(item => item.time >= now).slice(0,24);
  const selected = next[index] ?? next[0];
  const ordered = home ? [...(nearest ?? [])].sort((a,b) => nearest?.some(s => s.distanceKm > 0)
    ? a.distanceKm - b.distanceKm : (score(current(b.id)) ?? -1) - (score(current(a.id)) ?? -1))
    : SPOTS.filter(s => s.id !== spot.id).map(s => ({...s, distanceKm:haversineDistance(spot.lat,spot.lon,s.lat,s.lon)}))
      .sort((a,b) => a.distanceKm - b.distanceKm).slice(0,8);
  const maps = () => Linking.openURL('https://www.google.com/maps/dir/?api=1&destination=' + spot.lat + ',' + spot.lon)
    .catch(() => Alert.alert('No se pudo abrir el mapa'));
  const button = (label: string, press: () => void, primary = false) => (
    <TouchableOpacity accessibilityRole="button" onPress={press}
      style={[styles.button, {backgroundColor:primary ? theme.accent : theme.surface2}]}>
      <Text style={{fontWeight:'700', fontSize:13, color:primary ? (theme.mode === 'dark' ? '#04141a' : '#fff') : theme.text}}>{label}</Text>
    </TouchableOpacity>
  );
  const tabs = <DayTabs days={days} selected={day.key} onSelect={key => {
    setOffset(days.findIndex(d => d.key === key));
    setIndex(0);
  }}/>;
  return <SafeAreaView edges={home ? ['top','left','right'] : undefined} style={{flex:1, backgroundColor:theme.bg}}>
    <ScrollView ref={scroll} stickyHeaderIndices={home ? [] : [1]} contentContainerStyle={{paddingHorizontal:12,paddingBottom:16}}>
      <View>
        {home && <View style={styles.row}>
          <Text style={{flex:2, color:theme.text, fontSize:21,fontWeight:'800'}}>MeteoSurf <Text style={{color:theme.accent}}>Cs</Text></Text>
          {pressure != null && <Text style={{color:theme.textMuted}}>{pressure} hPa</Text>}
          {button({dark:'Oscuro',light:'Claro',system:'Sistema'}[mode], () => setMode(mode === 'dark' ? 'light' : mode === 'light' ? 'system' : 'dark'))}
        </View>}
        <View style={{borderRadius:16,overflow:'hidden',backgroundColor:theme.surface}}>
          <ImageBackground source={spot.photo?.thumb ? {uri:spot.photo.thumb} : undefined}>
            <View style={styles.hero}>
              <Text style={styles.crumbs}>Costa de Castellón › {spot.zoneName || spot.zone}</Text>
              <View style={styles.row}>
                <Text numberOfLines={2} adjustsFontSizeToFit style={styles.name}>{spot.name}</Text>
                <RatingBadge stars={score(h)}/>
              </View>
            </View>
          </ImageBackground>
          <StatsRow stats={[
            {label:'OLA', value:decimal(h?.surfHeight.mid), unit:'m', note:h ? Math.round(h.period)+' s' : 'Sin dato'},
            {label:'VIENTO', value:h ? String(Math.round(h.windSpeed)) : '–', unit:'km/h', note:h?.windState.label ?? 'Sin dato'},
            {label:'MAREA', value:decimal(h?.seaLevel), unit:'m', note:h?.seaLevel == null ? 'Sin dato' : 'Nivel del mar'},
          ]}/>
        </View>
      </View>
      <View style={{backgroundColor:theme.bg,paddingVertical:4}}>{!home && tabs}</View>
      <View>
        <Text style={[styles.heading,{color:theme.text}]}>{!home && offset ? day.label : 'Próximas horas'}</Text>
        {next.length ? <Bars24 key={day.key} hours={next.map(item => ({label:clock(item.hour),stars:score(item)!}))}
          selected={index} onSelect={setIndex}/> : <Text style={{color:theme.textMuted}}>{loading ? 'Cargando previsión…' : 'Sin datos'}</Text>}
        <Text style={{color:theme.textSecondary, marginVertical:8}}>
          {selected && clock(selected.hour) + ' · ' + score(selected) + '/7 · ' + getRatingLabel(score(selected))}
        </Text>
        <Fold title="Qué explica la nota">
          {selected ? <DriversGrid drivers={[
            {label:'Ola',value:decimal(selected.surfHeight.min)+'–'+decimal(selected.surfHeight.max)+' m',note:decimal(selected.energy.powerKwM)+' kW/m'},
            {label:'Viento',value:Math.round(selected.windSpeed)+' km/h',note:selected.windState.label},
            {label:'Marea',value:decimal(selected.seaLevel)+' m'},
            {label:'Periodo',value:Math.round(selected.period)+' s'},
            {label:'Agua',value:decimal(selected.water)+' °C'},
            {label:'Mar de fondo',value:decimal(selected.swell)+' m', note:'Oleaje · '+Math.round(selected.waveDirection)+'°'},
          ]}/> : <Text style={{color:theme.text}}>Sin datos</Text>}
        </Fold>
        {getStreamsForSpot(spot.id).length > 0 && <>
          {button(camera ? 'Ocultar cámara' : 'Ver cámara en directo', () => setCamera(!camera))}
          {camera && <SpotCamera spot={spot} hour={h}/>}
        </>}
        {home && <View style={styles.row}>
          {button('Ventanas', () => router.push('/ventanas'))}
          {button('Mi equipo', () => router.push('/equipo'))}
        </View>}
        <Text style={[styles.heading,{color:theme.text}]}>{home ? 'Playas y rompientes' : 'Spots cercanos'}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:10,paddingBottom:12}}>
          {ordered.map(s => <SpotCard key={s.id} spot={s} stars={score(current(s.id))} distanceKm={s.distanceKm}
            slots={Array.from({length:8},(_,i) => {
              const item = forecasts[s.id]?.hours.find(x => x.time.startsWith(now.slice(0,10)) && x.hour === i*3);
              return {hourLabel:i*3+'h', stars:score(item), isNow:Math.floor(Number(now.slice(11,13))/3) === i};
            })} onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              if (!home) return router.push({pathname:'/spot/[id]',params:{id:s.id}});
              selectSpot(s.id);
              scroll.current?.scrollTo({y:0,animated:false});
            }}/>)}
        </ScrollView>
        <Fold title={home ? 'Previsión semanal' : 'Resumen del día'}>
          {home && tabs}
          <Text style={{color:theme.textSecondary,paddingVertical:10}}>{day.label} · {day.peak}
            {day.list.length > 0 && ' · ' + decimal(Math.min(...day.list.map(x=>x.surfHeight.min))) + '–' + decimal(Math.max(...day.list.map(x=>x.surfHeight.max))) + ' m'}
          </Text>
        </Fold>
        <Fold title="Ficha del spot">
          <FactsList items={[
            {label:'Orientación',value:spot.facing+'°'}, {label:'Fondo',value:spot.bottom || '–'},
            {label:'Nivel',value:spot.level || '–'}, {label:'Marea ideal',value:spot.bestTide || '–'},
            {label:'Mejor oleaje',value:spot.bestSwell || '–'}, {label:'Mejor viento',value:spot.bestWind || '–'},
          ]}/>
          <Text style={{color:theme.textSecondary, marginVertical:10}}>{spot.desc}</Text>
        </Fold>
        {!!spot.hazards && <Text style={{color:theme.textSecondary}}>Aviso · {spot.hazards}</Text>}
      </View>
    </ScrollView>
    <View style={[styles.row,{paddingHorizontal:12}]}>
      {!home && button('Volver', () => router.back())}
      {button(favorites.includes(spot.id) ? 'Guardado' : 'Guardar', () => toggleFavorite(spot.id))}
      {home ? button('Abrir ficha', () => router.push({pathname:'/spot/[id]',params:{id:spot.id}}),true)
        : button('Cómo llegar',maps,true)}
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  row:{flexDirection:'row',gap:6,alignItems:'center',paddingVertical:5},
  button:{flexGrow:1,minHeight:44,minWidth:44,paddingHorizontal:8,alignItems:'center',justifyContent:'center',borderRadius:14},
  hero:{height:116,justifyContent:'flex-end',padding:12,backgroundColor:'rgba(5,14,30,0.5)'},
  name:{flex:1,color:'#fff',fontSize:27,fontWeight:'800'},
  crumbs:{fontSize:12,color:'#fff',fontWeight:'600'},
  heading:{fontSize:17,fontWeight:'800',marginVertical:6},
});
