import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, SafeAreaView, TouchableOpacity, TextInput } from "react-native";
import { useRouter } from "expo-router";
import { useTheme } from "../src/theme/colors";
import { SectionHeader } from "../src/components/v3/SectionHeader";
import { getStorage } from "../src/services/storage/storageAdapter";
import { BOARD_TYPES, Board, BoardType, boardFit } from "../src/core/equipo";
import { SPOTS } from "../src/data/spotsData";
import { fetchSpotForecast, generateOfflineForecast } from "../src/core/parsers/forecastParser";
import { getForecastFromCache } from "../src/services/storage/forecastCache";

const KEY = "meteosurf_equipo_v1";

export default function EquipoScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const [boards, setBoards] = useState<Board[]>([]);
  const [type, setType] = useState<BoardType>("mid");
  const [length, setLength] = useState("");
  const [volume, setVolume] = useState("");
  const [nowWave, setNowWave] = useState<number | null>(null);

  useEffect(() => { getStorage().get(KEY).then((v)=>{ if(v) setBoards(JSON.parse(v)); }).catch(()=>{}); }, []);
  useEffect(() => {
    (async () => {
      const spot = SPOTS.find(s=>s.id==="Planetario") || SPOTS[0];
      let f = null;
      try { f = await getForecastFromCache(spot.id); } catch {}
      if (!f) { try { f = await fetchSpotForecast(spot); } catch { f = generateOfflineForecast(spot); } }
      const h = f?.hours?.[new Date().getHours()];
      setNowWave(h ? h.surfHeight.mid : null);
    })();
  }, []);

  const save = (next: Board[]) => { setBoards(next); getStorage().set(KEY, JSON.stringify(next)).catch(()=>{}); };
  const add = () => {
    const label = BOARD_TYPES.find(b=>b.type===type)?.label || type;
    const b: Board = { id: String(Date.now()), type, label, length: length.trim() || "–", volume: volume.trim() || "–" };
    save([b, ...boards]); setLength(""); setVolume("");
  };
  const remove = (id: string) => save(boards.filter(b=>b.id!==id));

  const fitLabel = (b: Board) => {
    if (nowWave == null) return "sin dato de ola";
    const f = boardFit(b.type, nowWave);
    return f === "encaja" ? "encaja con la ola de ahora" : f === "justo" ? "justa para la ola de ahora" : "no es la mejor para ahora";
  };

  return (
    <SafeAreaView style={[styles.safe,{backgroundColor:theme.bg}]}>
      <ScrollView contentContainerStyle={styles.content}>
        <TouchableOpacity onPress={() => router.back()} style={styles.back}><Text style={[styles.backText,{color:theme.textSecondary}]}>‹ Volver</Text></TouchableOpacity>
        <Text style={[styles.title,{color:theme.text}]}>Mi equipo</Text>
        <Text style={[styles.sub,{color:theme.textMuted}]}>Guarda tus tablas y mira qué encaja con la ola prevista (orientativo).</Text>

        <SectionHeader title="Añadir tabla" />
        <View style={[styles.box,{backgroundColor:theme.surface,borderColor:theme.line}]}>
          <Text style={[styles.label,{color:theme.textMuted}]}>TIPO</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8, marginBottom:12}}>
            {BOARD_TYPES.map((bt)=>(
              <TouchableOpacity key={bt.type} onPress={()=>setType(bt.type)} style={[styles.chip,{borderColor: type===bt.type?theme.accent:theme.line, backgroundColor:type===bt.type?theme.accentMuted:theme.surface2}]}>
                <Text style={{color: type===bt.type?theme.accent:theme.textSecondary, fontWeight:"700", fontSize:12}}>{bt.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <Text style={[styles.label,{color:theme.textMuted}]}>MEDIDA (ej. 6'2")</Text>
          <TextInput value={length} onChangeText={setLength} placeholder="6'2&quot;" placeholderTextColor={theme.textFaint} style={[styles.input,{color:theme.text,borderColor:theme.line,backgroundColor:theme.surface2}]} />
          <Text style={[styles.label,{color:theme.textMuted}]}>VOLUMEN (litros, opcional)</Text>
          <TextInput value={volume} onChangeText={setVolume} placeholder="32" placeholderTextColor={theme.textFaint} keyboardType="numeric" style={[styles.input,{color:theme.text,borderColor:theme.line,backgroundColor:theme.surface2}]} />
          <TouchableOpacity onPress={add} style={[styles.addBtn,{backgroundColor:theme.accent}]}><Text style={styles.addBtnText}>Guardar tabla</Text></TouchableOpacity>
        </View>

        <SectionHeader title="Tus tablas" />
        {boards.length===0 ? <Text style={{color:theme.textMuted}}>Aún no has guardado ninguna tabla.</Text> : boards.map((b)=>(
          <View key={b.id} style={[styles.row,{backgroundColor:theme.surface,borderColor:theme.line}]}>
            <View style={{flex:1}}>
              <Text style={[styles.rowName,{color:theme.text}]}>{b.label} · {b.length}</Text>
              <Text style={[styles.rowMeta,{color:theme.textMuted}]}>Volumen {b.volume} L · {fitLabel(b)}</Text>
            </View>
            <TouchableOpacity onPress={()=>remove(b.id)} style={styles.del}><Text style={{color:theme.danger,fontWeight:"700"}}>Quitar</Text></TouchableOpacity>
          </View>
        ))}

        <SectionHeader title="Guía orientativa" />
        <View style={[styles.box,{backgroundColor:theme.surface,borderColor:theme.line}]}>
          {BOARD_TYPES.map((bt)=>(
            <View key={bt.type} style={styles.guideRow}>
              <Text style={[styles.guideName,{color:theme.text}]}>{bt.label}</Text>
              <Text style={[styles.guideMeta,{color:theme.textMuted}]}>{bt.min.toFixed(1).replace(".",",")}–{bt.max.toFixed(1).replace(".",",")} m · {bt.note}</Text>
            </View>
          ))}
          <Text style={[styles.note,{color:theme.textFaint}]}>Rangos orientativos. La tabla ideal depende también de tu nivel y del volumen.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:{flex:1}, content:{padding:16,paddingBottom:40},
  back:{minHeight:44,justifyContent:"center"}, backText:{fontSize:16,fontWeight:"700"},
  title:{fontSize:32,fontWeight:"800",letterSpacing:-0.5}, sub:{fontSize:13,marginTop:4,marginBottom:8},
  box:{padding:14,borderRadius:16,borderWidth:1,marginBottom:8}, label:{fontSize:10,fontWeight:"700",letterSpacing:1,marginBottom:6,marginTop:4},
  chip:{minHeight:44,paddingHorizontal:14,borderRadius:999,borderWidth:1,justifyContent:"center"},
  input:{minHeight:48,borderWidth:1,borderRadius:10,paddingHorizontal:12,fontSize:15,marginBottom:8},
  addBtn:{minHeight:48,borderRadius:999,alignItems:"center",justifyContent:"center",marginTop:6}, addBtnText:{color:"#04141a",fontWeight:"800",fontSize:14},
  row:{flexDirection:"row",alignItems:"center",padding:12,borderRadius:14,borderWidth:1,marginBottom:8},
  rowName:{fontSize:15,fontWeight:"800"}, rowMeta:{fontSize:12,marginTop:3}, del:{minHeight:44,minWidth:56,justifyContent:"center",alignItems:"flex-end"},
  guideRow:{paddingVertical:8}, guideName:{fontSize:14,fontWeight:"700"}, guideMeta:{fontSize:12,marginTop:2},
  note:{fontSize:11,marginTop:10,lineHeight:16},
});
