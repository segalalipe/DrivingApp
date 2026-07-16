import React, { useState } from 'react';
import { SafeAreaView, Text, Button, StyleSheet, PermissionsAndroid, Platform, TouchableOpacity } from 'react-native';
import { startDrivingDetection, stopDrivingDetectionManually } from './src/services/DrivingDetectionService';
import Historico from './src/screens/Historico'; // <-- Importa a nova tela. Ajuste o caminho se necessário!

async function requestPermissions() {
  if (Platform.OS !== 'android') return;

  await PermissionsAndroid.requestMultiple([
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
    PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
    PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
  ]);

  await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.ACCESS_BACKGROUND_LOCATION,
  );
}

export default function App() {
  const [running, setRunning] = useState(false);
  const [verHistorico, setVerHistorico] = useState(false); // Flag para controlar qual tela mostrar

  const handleStart = async () => {
    await requestPermissions();
    await startDrivingDetection();
    setRunning(true);
  };

  const handleStop = async () => {
    await stopDrivingDetectionManually();
    setRunning(false);
  };

  // Se o botão de histórico for pressionado, renderiza a tela de histórico
  if (verHistorico) {
    return <Historico onVoltar={() => setVerHistorico(false)} />;
  }

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.title}>Wheelz — Teste de Rastreamento</Text>
      <Text style={styles.status}>Status: {running ? 'MONITORANDO' : 'Inativo'}</Text>
      
      <Button title="Iniciar Rastreamento" onPress={handleStart} disabled={running} />
      <Button title="Parar Rastreamento" onPress={handleStop} disabled={!running} />

      <TouchableOpacity 
        style={styles.btnVerHistorico} 
        onPress={() => setVerHistorico(true)}
        disabled={running} // Opcional: impede o usuário de sair do painel enquanto corre
      >
        <Text style={styles.btnVerHistoricoText}>Ver Histórico de Corridas</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 16, backgroundColor: '#F5F7FA' },
  title: { fontSize: 20, fontWeight: '500', color: '#1A1C1E' },
  status: { fontSize: 16, marginBottom: 10 },
  btnVerHistorico: {
    marginTop: 20,
    padding: 12,
  },
  btnVerHistoricoText: {
    color: '#0F6E56',
    fontWeight: 'bold',
    fontSize: 16,
    textDecorationLine: 'underline'
  }
});