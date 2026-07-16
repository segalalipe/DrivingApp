import React, { useState, useEffect } from 'react';
import { 
  View, 
  Text, 
  FlatList, 
  StyleSheet, 
  TouchableOpacity, 
  ActivityIndicator,
  Alert,
  Modal
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import RouteMapWebView from '../components/RouteMapWebView';

const TRIPS_STORAGE_KEY = '@Wheelz:corridas';

export default function Historico({ onVoltar }) {
  const [corridas, setCorridas] = useState([]);
  const [loading, setLoading] = useState(true);
  
  // Estado para controlar qual corrida foi clicada para abrir no mapa
  const [corridaSelecionada, setCorridaSelecionada] = useState(null);

  const carregarCorridas = async () => {
    setLoading(true);
    try {
      const historicoJson = await AsyncStorage.getItem(TRIPS_STORAGE_KEY);
      if (historicoJson) {
        const lista = JSON.parse(historicoJson).reverse();
        setCorridas(lista);
      } else {
        setCorridas([]);
      }
    } catch (err) {
      Alert.alert('Erro', 'Não foi possível carregar as corridas.');
      console.log('[Wheelz] Erro ao carregar histórico:', err.message);
    } finally {
      setLoading(false);
    }
  };

  const limparHistorico = () => {
    Alert.alert(
      'Limpar Histórico',
      'Tem certeza que quer apagar todas as corridas salvas?',
      [
        { text: 'Cancelar', style: 'cancel' },
        { 
          text: 'Apagar tudo', 
          style: 'destructive', 
          onPress: async () => {
            try {
              await AsyncStorage.removeItem(TRIPS_STORAGE_KEY);
              setCorridas([]);
              Alert.alert('Sucesso', 'Histórico limpo!');
            } catch (err) {
              console.log('[Wheelz] Erro ao limpar histórico:', err.message);
            }
          } 
        }
      ]
    );
  };

  useEffect(() => {
    carregarCorridas();
  }, []);

  const formatarDuracao = (ms) => {
    if (!ms) return '0s';
    const totalSegundos = Math.floor(ms / 1000);
    const minutos = Math.floor(totalSegundos / 60);
    const segundos = totalSegundos % 60;
    if (minutos === 0) return `${segundos}s`;
    return `${minutos}m ${segundos}s`;
  };

  const formatarData = (isoString) => {
    try {
      const data = new Date(isoString);
      return data.toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return 'Data inválida';
    }
  };

  // Calcula a região inicial para centralizar o mapa no início da rota
  const obterRegiaoInicial = (trajeto) => {
    if (!trajeto || trajeto.length === 0) {
      // Padrão: Centro de Porto Alegre caso dê algum problema na rota
      return {
        latitude: -30.0346,
        longitude: -51.2177,
        latitudeDelta: 0.015,
        longitudeDelta: 0.015,
      };
    }
    const pontoInicial = trajeto[0];
    return {
      latitude: pontoInicial.latitude,
      longitude: pontoInicial.longitude,
      latitudeDelta: 0.008, // Nível de zoom aproximado nas ruas
      longitudeDelta: 0.008,
    };
  };

  const renderItem = ({ item }) => {
    const distanciaKm = (item.distanciaTotal / 1000).toFixed(2);
    const velMaxima = item.velocidadeMaxima?.toFixed(1) ?? 0;
    const temTrajeto = item.trajeto && item.trajeto.length > 0;

    return (
      <TouchableOpacity 
        style={styles.card} 
        activeOpacity={0.7}
        onPress={() => {
          if (temTrajeto) {
            setCorridaSelecionada(item);
          } else {
            Alert.alert('Sem Mapa', 'Essa corrida não registrou pontos de localização suficientes.');
          }
        }}
      >
        <View style={styles.cardHeader}>
          <Text style={styles.cardDate}>{formatarData(item.data)}</Text>
          <View style={styles.headerRight}>
            <Text style={[
              styles.badge, 
              item.encerradaPor === 'manual' ? styles.badgeManual : styles.badgeTimeout
            ]}>
              {item.encerradaPor === 'manual' ? 'Manual' : 'Automatica'}
            </Text>
            {temTrajeto && <Text style={styles.mapIcon}>🗺️</Text>}
          </View>
        </View>

        <View style={styles.cardBody}>
          <View style={styles.col}>
            <Text style={styles.label}>Distância</Text>
            <Text style={styles.value}>{distanciaKm} km</Text>
          </View>
          <View style={styles.col}>
            <Text style={styles.label}>Duração</Text>
            <Text style={styles.value}>{formatarDuracao(item.duracaoMs)}</Text>
          </View>
          <View style={styles.col}>
            <Text style={styles.label}>Vel. Máxima</Text>
            <Text style={styles.value}>{velMaxima} km/h</Text>
          </View>
        </View>
        
        {temTrajeto && (
          <Text style={styles.toqueTexto}>Toque para ver o mapa da rota</Text>
        )}
      </TouchableOpacity>
    );
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator size="large" color="#0F6E56" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.btnVoltar} onPress={onVoltar}>
          <Text style={styles.btnVoltarText}>← Painel</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Histórico ({corridas.length})</Text>
      </View>

      <FlatList
        data={corridas}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <View style={styles.centerEmpty}>
            <Text style={styles.emptyText}>Nenhuma corrida registrada ainda.</Text>
            <Text style={styles.emptySubtext}>Inicie o rastreamento e ande um pouco para criar registros!</Text>
          </View>
        }
      />

      {corridas.length > 0 && (
        <TouchableOpacity style={styles.btnLimpar} onPress={limparHistorico}>
          <Text style={styles.btnLimparText}>Limpar Todo o Histórico</Text>
        </TouchableOpacity>
      )}

      {/* --- MODAL DO MAPA DO TRAJETO --- */}
<Modal
  visible={corridaSelecionada !== null}
  animationType="slide"
  onRequestClose={() => setCorridaSelecionada(null)}
>
  {corridaSelecionada && (
    <View style={styles.modalContainer}>
      <View style={styles.modalHeader}>
        <View>
          <Text style={styles.modalTitle}>Detalhe do Percurso</Text>
          <Text style={styles.modalSub}>
            {(corridaSelecionada.distanciaTotal / 1000).toFixed(2)} km em {formatarDuracao(corridaSelecionada.duracaoMs)}
          </Text>
        </View>
        <TouchableOpacity 
          style={styles.btnFechar} 
          onPress={() => setCorridaSelecionada(null)}
        >
          <Text style={styles.btnFecharText}>Fechar ×</Text>
        </TouchableOpacity>
      </View>

      {/* EXIBIÇÃO DO MAPA GRATUITO */}
      {corridaSelecionada.trajeto && corridaSelecionada.trajeto.length > 0 ? (
        <RouteMapWebView coordinates={corridaSelecionada.trajeto} />
      ) : (
        <View style={styles.center}>
          <Text>Não há coordenadas salvas para essa corrida.</Text>
        </View>
      )}
    </View>
  )}
</Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F7FA' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    paddingTop: 50, 
    paddingHorizontal: 16, 
    paddingBottom: 16,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#E1E6EB'
  },
  btnVoltar: { marginRight: 16 },
  btnVoltarText: { fontSize: 16, color: '#0F6E56', fontWeight: 'bold' },
  title: { fontSize: 20, fontWeight: 'bold', color: '#1A1C1E' },
  list: { padding: 16, gap: 12 },
  card: { 
    backgroundColor: '#fff', 
    borderRadius: 12, 
    padding: 16,
    borderWidth: 1,
    borderColor: '#E1E6EB',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 }
  },
  cardHeader: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#F0F2F5',
    paddingBottom: 10,
    marginBottom: 12
  },
  cardDate: { fontSize: 14, fontWeight: '600', color: '#4A5056' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: { fontSize: 11, fontWeight: 'bold', paddingVertical: 2, paddingHorizontal: 6, borderRadius: 4 },
  badgeManual: { backgroundColor: '#E3F2FD', color: '#1E88E5' },
  badgeTimeout: { backgroundColor: '#ECEFF1', color: '#546E7A' },
  mapIcon: { fontSize: 14 },
  cardBody: { flexDirection: 'row', justifyContext: 'space-between', justifyContent: 'space-between' },
  col: { alignItems: 'flex-start' },
  label: { fontSize: 11, color: '#8A949F', textTransform: 'uppercase', marginBottom: 2 },
  value: { fontSize: 15, fontWeight: 'bold', color: '#1A1C1E' },
  toqueTexto: { 
    fontSize: 12, 
    color: '#0F6E56', 
    marginTop: 12, 
    textAlign: 'center', 
    fontWeight: '600',
    borderTopWidth: 1,
    borderTopColor: '#F0F2F5',
    paddingTop: 8
  },
  centerEmpty: { flex: 1, alignItems: 'center', marginTop: 100, paddingHorizontal: 32 },
  emptyText: { fontSize: 16, fontWeight: 'bold', color: '#8A949F', textAlign: 'center', marginBottom: 8 },
  emptySubtext: { fontSize: 14, color: '#BAC2C9', textAlign: 'center' },
  btnLimpar: {
    margin: 16,
    backgroundColor: '#FFEBEE',
    padding: 14,
    borderRadius: 12,
    alignItems: 'center'
  },
  btnLimparText: { color: '#C62828', fontWeight: 'bold', fontSize: 15 },
  
  // Estilos do Modal & Mapa
  modalContainer: { flex: 1, backgroundColor: '#fff' },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 50,
    paddingHorizontal: 16,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E1E6EB',
    backgroundColor: '#fff'
  },
  modalTitle: { fontSize: 18, fontWeight: 'bold', color: '#1A1C1E' },
  modalSub: { fontSize: 14, color: '#8A949F' },
  btnFechar: { padding: 8, backgroundColor: '#F0F2F5', borderRadius: 8 },
  btnFecharText: { fontSize: 14, color: '#1A1C1E', fontWeight: 'bold' },
  mapa: { flex: 1 }
});