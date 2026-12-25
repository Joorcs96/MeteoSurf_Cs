import React, { useState } from 'react';
import { TouchableOpacity, Text } from 'react-native';
import { useTheme } from '../../theme/colors';

export function Fold({title, children}: React.PropsWithChildren<{title: string}>) {
  const { theme } = useTheme();
  const [open, setOpen] = useState(false);
  return <>
    <TouchableOpacity accessibilityRole="button" accessibilityState={{expanded: open}}
      onPress={() => setOpen(!open)} style={{minHeight: 48, flexDirection:'row', alignItems:'center',
        justifyContent:'space-between', borderTopWidth:1, borderColor:theme.line}}>
      <Text style={{color:theme.text, fontSize:16, fontWeight:'700'}}>{title}</Text>
      <Text style={{color:theme.accent, fontWeight:'700'}}>{open ? 'Ocultar' : 'Ver'}</Text>
    </TouchableOpacity>
    {open && children}
  </>;
}
