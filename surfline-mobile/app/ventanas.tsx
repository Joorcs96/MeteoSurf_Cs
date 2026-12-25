import React, { useEffect, useState, useMemo } from "react";
import { View, Text, StyleSheet, ScrollView, SafeAreaView, TouchableOpacity } from "react-native";
import { useRouter } from "expo-router";
import { SPOTS } from "../src/data/spotsData";
import { fetchSpotForecast, generateOfflineForecast } from "../src/core/parsers/forecastParser";
import { getForecastFromCache, saveForecastToCache } from "../src/services/storage/forecastCache";
import { useTheme, getRatingColor, getRatingLabel } from "../src/theme/colors";
import { SectionHeader } from "../src/components/v3/SectionHeader";
import { RatingBadge } from "../src/components/v3/RatingBadge";

function fmtH(m) { return m == null || !Number.isFinite(m) ? "–" : m.toFixed(1).replace(".", ","); }
const DAY_NAMES = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

export default function VentanasScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const [bySpot, setBySpot] = useState({});

  useEffect(() => {
    let mounted = true;
    SPOTS.forEach(async (spot) => {
      try {
        const cached = await getForecastFromCache(spot.id);
        if (cached && mounted) setBySpot((p) => ({ ...p, [spot.id]: cached }));
        const fresh = await fetchSpotForecast(spot);
        if (!mounted) return;
        setBySpot((p) => ({ ...p, [spot.id]: fresh }));
        saveForecastToCache(fresh).catch(() => {});
      } catch {
        if (!mounted) return;
        setBySpot((p) => (p[spot.id] ? p : { ...p, [spot.id]: generateOfflineForecast(spot) }));
      }
    });
    return () => { mounted = false; };
  }, []);

  const windows = useMemo(() => {
    const out = [];
    const now = new Date();
    for (const spot of SPOTS) {
      const hs = (bySpot[spot.id]?.hours || []);
      for (let d = 0; d < 7; d++) {
        const start = d * 24;
        for (let h = 7; h <= 19; h += 3) {
          const block = hs.slice(start + h, start + h + 3);
          if (block.length === 0) continue;
          const avg = block.reduce((a, x) => a + x.rating.stars, 0) / block.length;
          const best = block.reduce((b, x) => (!b || x.rating.stars > b.rating.stars ? x : b), null);
          if (!best) continue;
          const dt = new Date(now); dt.setDate(now.getDate() + d);
          out.push({ spot, day: d === 0 ? "Hoy" : d === 1 ? "Mañana" : DAY_NAMES[dt.getDay()], hour: `${String(h).padStart(2,"0")}:00-${String(h+3).padStart(2,"0")}:00`, stars: avg, best });
        }
      }
    }
    return out.filter((w) => w.stars >= 2.5).sort((a,b) => b.stars - a.stars).slice(0, 20);
  }, [bySpot]);

  const calendar = useMemo(() => {
    const now = new Date();
    const days = Array.from({length:7}, (_,d)=>{ const dt=new Date(now); dt.setDate(now.getDate()+d); return d===0?"Hoy":d===1?"Mañ":" "+DAY_NAMES[dt.getDay()]; });
    return { days, rows: SPOTS.slice(0,10).map((spot)=>{
      const hs = (bySpot[spot.id]?.hours || []);
      const cells = Array.from({length:7}, (_,d)=>{
        const day = hs.slice(d*24,(d+1)*24).filter((h)=>h.hour>=7 && h.hour<=20);
        const best = day.reduce((b,h)=>(!b||h.rating.stars>b.rating.stars?h:b), null);
        return best ? best.rating.stars : null;
      });
      return { spot, cells };
    }) };
  }, [bySpot]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <TouchableOpacity onPress={() => router.back()} style={styles.back}><Text style={[styles.backText,{color:theme.textSecondary}]}>‹ Volver</Text></TouchableOpacity>
        <Text style={[styles.title,{color:theme.text}]}>Mejores ventanas</Text>
        <Text style={[styles.sub,{color:theme.textMuted}]}>Franjas de 3 horas en luz (7:00–22:00) para los próximos 7 días.</Text>

        <SectionHeader title="Ranking" />
        {windows.length === 0 ? <Text style={{color:theme.textMuted}}>Cargando previsión…</Text> : windows.map((w, i) => (
          <TouchableOpacity key={i} style={[styles.row,{backgroundColor:theme.surface,borderColor:theme.line}]} onPress={()=>router.push(`/spot/${w.spot.id}`)}>
            <View style={{flex:1}}>
              <Text style={[styles.rowName,{color:theme.text}]}>{w.spot.name}</Text>
              <Text style={[styles.rowMeta,{color:theme.textMuted}]}>{w.day} · {w.hour} · {fmtH(w.best.surfHeight.min)}-{fmtH(w.best.surfHeight.max)} m · {Math.round(w.best.windSpeed)} km/h</Text>
            </View>
            <RatingBadge stars={w.stars} />
          </TouchableOpacity>
        ))}

        <SectionHeader title="Calendario spot × día" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View>
            <View style={styles.calRow}>
              <Text style={[styles.calHead,{width:110,color:theme.textMuted}]}>Spot</Text>
              {calendar.days.map((d,i)=><Text key={i} style={[styles.calHead,{width:44,color:theme.textMuted}]}>{d}</Text>)}
            </View>
            {calendar.rows.map((r)=> (
              <View key={r.spot.id} style={styles.calRow}>
                <Text style={[styles.calSpot,{width:110,color:theme.text}]} numberOfLines={1}>{r.spot.name}</Text>
                {r.cells.map((v,i)=>(<View key={i} style={[styles.calCell,{backgroundColor:v==null?theme.surface3:getRatingColor(v)}]}><Text style={styles.calCellText}>{v==null?"–":Math.round(v)}</Text></View>))}
              </View>
            ))}
          </View>
        </ScrollView>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:{flex:1},
  content:{padding:16,paddingBottom:40},
  back:{minHeight:44,justifyContent:"center"},
  backText:{fontSize:16,fontWeight:"700"},
  title:{fontSize:32,fontWeight:"800",letterSpacing:-0.5},
  sub:{fontSize:13,marginTop:4,marginBottom:8},
  row:{flexDirection:"row",alignItems:"center",gap:10,padding:12,borderRadius:14,borderWidth:1,marginBottom:8},
  rowName:{fontSize:15,fontWeight:"800"},
  rowMeta:{fontSize:12,marginTop:3},
  calRow:{flexDirection:"row",alignItems:"center",marginBottom:6},
  calHead:{fontSize:10,fontWeight:"700",textTransform:"uppercase"},
  calSpot:{fontSize:12,fontWeight:"700",paddingRight:8},
  calCell:{width:38,height:30,borderRadius:6,marginHorizontal:3,alignItems:"center",justifyContent:"center"},
  calCellText:{fontSize:11,fontWeight:"800",color:"#06101c"},
});
