import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Share } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const DEBUG_LOG_KEY = '@Wheelz:debugLog';

export default function DebugScreen({ navigation }) {
  const [logs, setLogs] = useState([]);

  useEffect(() => {
    carregarLogs();
  }, []);

  const carregarLogs = async () => {
    const raw = await AsyncStorage.getItem(DEBUG_LOG_KEY);
    if (raw) {
      setLogs(JSON.parse(raw).reverse()); // Mostra os mais recentes no topo
    }
  };

  const limparLogs = async () => {
    await AsyncStorage.removeItem(DEBUG_LOG_KEY);
    setLogs([]);
  };

  const compartilharLogs = async () => {
    if (logs.length === 0) return;
    const textoCompleto = logs.join('\n');
    await Share.share({
      message: textoCompleto,
      title: 'Logs de Teste Wheelz',
    });
  };

  return (
    <View style={styles.container}>
      <Text style={styles.titulo}>Caixa Preta de Testes 🚀</Text>
      
      <FlatList
        data={logs}
        keyExtractor={(item, index) => index.toString()}
        renderItem={({ item }) => (
          <View style={styles.linhaLog}>
            <Text style={styles.textoLog}>{item}</Text>
          </View>
        )}
        ListEmptyComponent={
          <Text style={styles.vazio}>Nenhum log gravado ainda. Vá dar uma volta!</Text>
        }
      />

      <View style={styles.botoesContainer}>
        <TouchableOpacity style={[styles.botao, styles.btnLimpar]} onPress={limparLogs}>
          <Text style={styles.btnTexto}>Limpar</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.botao, styles.btnAtualizar]} onPress={carregarLogs}>
          <Text style={styles.btnTexto}>Atualizar</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.botao, styles.btnEnviar]} onPress={compartilharLogs}>
          <Text style={styles.btnTexto}>Enviar via WhatsApp</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#121212', padding: 16 },
  titulo: { color: '#fff', fontSize: 20, fontWeight: 'bold', marginBottom: 16, marginTop: 24, textAlign: 'center' },
  linhaLog: { borderBottomWidth: 1, borderBottomColor: '#222', paddingVertical: 8 },
  textoLog: { color: '#a8ffb2', fontFamily: 'monospace', fontSize: 12 },
  vazio: { color: '#888', textAlign: 'center', marginTop: 40 },
  botoesContainer: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 },
  botao: { padding: 12, borderRadius: 8, flex: 1, marginHorizontal: 4, alignItems: 'center' },
  btnLimpar: { backgroundColor: '#B23A3A' },
  btnAtualizar: { backgroundColor: '#444' },
  btnEnviar: { backgroundColor: '#0F6E56', flex: 2 },
  btnTexto: { color: '#fff', fontWeight: 'bold', fontSize: 12 }
});