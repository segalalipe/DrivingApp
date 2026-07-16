import BackgroundService from 'react-native-background-actions';
import Geolocation from 'react-native-geolocation-service';
import AsyncStorage from '@react-native-async-storage/async-storage';

// ---- Thresholds (mesmos de antes) ----
const RING_BUFFER_MAX_AGE_MS = 3 * 60 * 1000;
const IDLE_POLL_INTERVAL_MS = 30000;
const ACTIVE_POLL_INTERVAL_MS = 3000;
const POSSIBLE_DRIVING_SPEED_KMH = 8;
const DRIVING_CONFIRM_SPEED_KMH = 16;
const DRIVING_CONFIRM_WINDOW_MS = 25000;
const DRIVING_CONFIRM_DISTANCE_M = 150;
const POSSIBLE_DRIVING_TIMEOUT_MS = 100000;
const STOPPED_SPEED_KMH = 5;
const TRIP_END_TIMEOUT_MS = 5 * 60 * 1000;
const GPS_ACCURACY_TRUST_THRESHOLD_M = 30;

// ---- Novo: filtro de plausibilidade pro GPS mock ----
// Nenhum carro sustenta >200km/h; qualquer leitura acima disso é ruído/artefato
// do app de mock, não velocidade real — zeramos em vez de deixar contaminar o buffer.
const MAX_PLAUSIBLE_SPEED_KMH = 1000;

const MANUAL_STOP_FLAG_KEY = '@Wheelz:manualStopRequested';
const TRIPS_STORAGE_KEY = '@Wheelz:corridas';

import AsyncStorage from '@react-native-async-storage/async-storage';

export const DEBUG_LOG_KEY = '@Wheelz:debugLog';
export const MAX_DEBUG_LINES = 500;

export async function appendDebugLog(line) {
  try {
    const raw = (await AsyncStorage.getItem(DEBUG_LOG_KEY)) || '[]';
    const lines = JSON.parse(raw);
    const timestamp = new Date().toLocaleTimeString('pt-BR');
    lines.push(`${timestamp} | ${line}`);
    
    if (lines.length > MAX_DEBUG_LINES) {
      lines.shift(); // Remove a linha mais antiga se passar do limite
    }
    await AsyncStorage.setItem(DEBUG_LOG_KEY, JSON.stringify(lines));
  } catch (e) {
    console.log('Erro ao escrever log local:', e);
  }
}
function haversineMeters(p1, p2) {
  const R = 6371000; // Raio da Terra em metros
  const dLat = ((p2.lat - p1.lat) * Math.PI) / 180;
  const dLon = ((p2.lng - p1.lng) * Math.PI) / 180;
  
  const lat1Rad = (p1.lat * Math.PI) / 180;
  const lat2Rad = (p2.lat * Math.PI) / 180;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.sin(dLon / 2) * Math.sin(dLon / 2) * Math.cos(lat1Rad) * Math.cos(lat2Rad);
  
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c; // Retorna a distância em metros
}

function mpsToKmh(mps) {
  return (mps || 0) * 3.6;
}

// Gravação (CAIXA PRETA)
import AsyncStorage from '@react-native-async-storage/async-storage';

const DEBUG_LOG_KEY = '@Wheelz:debugLog';
const MAX_DEBUG_LINES = 500;

export async function appendDebugLog(line) {
  try {
    const raw = (await AsyncStorage.getItem(DEBUG_LOG_KEY)) || '[]';
    const lines = JSON.parse(raw);
    const timestamp = new Date().toLocaleTimeString('pt-BR');
    lines.push(`${timestamp} | ${line}`);
    
    if (lines.length > MAX_DEBUG_LINES) {
      lines.shift(); // Remove a linha mais antiga se passar do limite
    }
    await AsyncStorage.setItem(DEBUG_LOG_KEY, JSON.stringify(lines));
  } catch (e) {
    console.log('Erro ao escrever log local:', e);
  }
}

const STATES = {
  IDLE: 'idle',
  POSSIBLE_DRIVING: 'possibleDriving',
  DRIVING: 'driving',
  STOPPED: 'stopped',
};

let currentState = STATES.IDLE;
let ringBuffer = [];
let currentTrip = null;
let possibleDrivingStartedAt = null;
let stoppedSince = null;
let manualStopRequested = false;
let isFinalizing = false; // trava de reentrância: nunca salvar a mesma corrida duas vezes

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function mpsToKmh(mps) {
  return (mps ?? 0) * 3.6;
}

function haversineMeters(a, b) {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function evictOldBufferEntries() {
  const cutoff = Date.now() - RING_BUFFER_MAX_AGE_MS;
  ringBuffer = ringBuffer.filter((p) => p.timestamp >= cutoff);
}

function pushRingBuffer(point) {
  ringBuffer.push(point);
  evictOldBufferEntries();
}

function distanceSinceBufferStart() {
  if (ringBuffer.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < ringBuffer.length; i++) {
    total += haversineMeters(ringBuffer[i - 1], ringBuffer[i]);
  }
  return total;
}

function routeStats(route) {
  let distance = 0;
  let topSpeedKmh = 0;
  for (let i = 0; i < route.length; i++) {
    if (i > 0) distance += haversineMeters(route[i - 1], route[i]);
    if (route[i].speedKmh > topSpeedKmh) topSpeedKmh = route[i].speedKmh;
  }
  const durationMs = route.length
    ? route[route.length - 1].timestamp - route[0].timestamp
    : 0;
  return { distanceMeters: distance, topSpeedKmh, durationMs };
}

function getCurrentPosition(highAccuracy) {
  return new Promise((resolve, reject) => {
    Geolocation.getCurrentPosition(
      (position) => resolve(position),
      (error) => reject(error),
      { enableHighAccuracy: highAccuracy, timeout: 15000, maximumAge: 0 },
    );
  });
}

async function setManualStopFlag(value) {
  manualStopRequested = value;
  try {
    await AsyncStorage.setItem(MANUAL_STOP_FLAG_KEY, value ? '1' : '0');
  } catch (err) {
    console.log('[Wheelz] Falha ao persistir flag de parada manual:', err.message);
  }
}

// ---------------------------------------------------------------------------
// Finalização unificada — ÚNICO caminho que salva uma corrida,
// usado tanto pelo timeout automático quanto pela parada manual.
// ---------------------------------------------------------------------------

async function finalizeTrip(reason) {
  if (isFinalizing || !currentTrip) return;
  isFinalizing = true;

  try {
    const stats = routeStats(currentTrip.route);
    const dadosCorrida = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      data: new Date(currentTrip.startTime).toISOString(),
      trajeto: currentTrip.route,
      distanciaTotal: stats.distanceMeters,
      velocidadeMaxima: stats.topSpeedKmh,
      duracaoMs: stats.durationMs,
      encerradaPor: reason, // 'timeout' | 'manual'
    };

    const historicoAtual = (await AsyncStorage.getItem(TRIPS_STORAGE_KEY)) || '[]';
    const novoHistorico = [...JSON.parse(historicoAtual), dadosCorrida];
    await AsyncStorage.setItem(TRIPS_STORAGE_KEY, JSON.stringify(novoHistorico));

    console.log(
      `[Wheelz] Corrida salva (${reason}) | distancia=${(stats.distanceMeters / 1000).toFixed(2)}km ` +
      `topSpeed=${stats.topSpeedKmh.toFixed(1)}km/h duracao=${Math.round(stats.durationMs / 60000)}min`,
    );
  } catch (err) {
    console.log('[Wheelz] Erro ao salvar corrida:', err.message);
  } finally {
    currentTrip = null;
    stoppedSince = null;
    currentState = STATES.IDLE;
    isFinalizing = false;
  }
}

// ---------------------------------------------------------------------------
// State handlers
// ---------------------------------------------------------------------------

function handleIdle(point) {
  pushRingBuffer(point);
  if (point.speedKmh >= POSSIBLE_DRIVING_SPEED_KMH) {
    currentState = STATES.POSSIBLE_DRIVING;
    possibleDrivingStartedAt = point.timestamp;
    console.log('[Wheelz] idle -> possibleDriving');
  }
}

function handlePossibleDriving(point) {
  pushRingBuffer(point);
  const elapsed = point.timestamp - possibleDrivingStartedAt;
  const distanceCovered = distanceSinceBufferStart();

  const recentWindow = ringBuffer.filter(
    (p) => p.timestamp >= point.timestamp - DRIVING_CONFIRM_WINDOW_MS,
  );
  const windowSpansEnoughTime =
    recentWindow.length > 1 &&
    point.timestamp - recentWindow[0].timestamp >= DRIVING_CONFIRM_WINDOW_MS * 0.8;
  const allFastEnough = recentWindow.every((p) => p.speedKmh >= DRIVING_CONFIRM_SPEED_KMH);

  const confirmedBySpeed = windowSpansEnoughTime && allFastEnough;
  const confirmedByDistance = distanceCovered >= DRIVING_CONFIRM_DISTANCE_M;

  if (confirmedBySpeed || confirmedByDistance) {
    commitBufferToTrip();
    console.log(`[Wheelz] possibleDriving -> driving (${confirmedBySpeed ? 'velocidade sustentada' : 'distancia percorrida'})`);
    return;
  }

  if (elapsed >= POSSIBLE_DRIVING_TIMEOUT_MS) {
    currentState = STATES.IDLE;
    possibleDrivingStartedAt = null;
    ringBuffer = [];
    console.log('[Wheelz] possibleDriving -> idle (timeout, falso positivo descartado)');
  }
}

function commitBufferToTrip() {
  currentTrip = { startTime: ringBuffer[0].timestamp, route: [...ringBuffer] };
  ringBuffer = [];
  currentState = STATES.DRIVING;
}

function handleDriving(point) {
  currentTrip.route.push(point);
  if (point.speedKmh < STOPPED_SPEED_KMH) {
    currentState = STATES.STOPPED;
    stoppedSince = point.timestamp;
    console.log('[Wheelz] driving -> stopped');
  }
}

async function handleStopped(point) {
  currentTrip.route.push(point);

  if (point.speedKmh >= STOPPED_SPEED_KMH) {
    currentState = STATES.DRIVING;
    stoppedSince = null;
    console.log('[Wheelz] stopped -> driving (retomou)');
    return;
  }

  const stoppedElapsed = point.timestamp - stoppedSince;
  if (stoppedElapsed >= TRIP_END_TIMEOUT_MS) {
    await finalizeTrip('timeout');
  }
}

// ---------------------------------------------------------------------------
// Loop de background
// ---------------------------------------------------------------------------

const backgroundTask = async () => {
  while (BackgroundService.isRunning()) {
    // Checagem no TOPO do loop
    if (manualStopRequested) {
      console.log('[Wheelz] Flag de parada manual ativa — encerrando loop sem processar novo ponto');
      break;
    }

    try {
      const highAccuracy = currentState !== STATES.IDLE;
      const position = await getCurrentPosition(highAccuracy);
      const { latitude, longitude, speed, accuracy } = position.coords;

      // 1. Definimos a velocidade nativa vinda do GPS convertida para km/h
      const nativeSpeedKmh = mpsToKmh(speed);

      // Usamos a velocidade nativa calculada acima para aplicar o filtro de precisão
      let speedKmh = accuracy <= GPS_ACCURACY_TRUST_THRESHOLD_M ? nativeSpeedKmh : 0;
      if (speedKmh > MAX_PLAUSIBLE_SPEED_KMH) {
        console.log(`[Wheelz] Velocidade implausivel descartada: ${speedKmh.toFixed(0)}km/h (provavel ruido do mock GPS)`);
        speedKmh = 0;
      }

      const point = { lat: latitude, lng: longitude, speedKmh, accuracy, timestamp: Date.now() };

      switch (currentState) {
        case STATES.IDLE: handleIdle(point); break;
        case STATES.POSSIBLE_DRIVING: handlePossibleDriving(point); break;
        case STATES.DRIVING: handleDriving(point); break;
        case STATES.STOPPED: await handleStopped(point); break;
      }

      // =====================================================================
      // NOVO: Atualiza a notificação do celular dinamicamente para o usuário!
      // =====================================================================
      if (BackgroundService.isRunning()) {
        let textNotification = 'Aguardando movimento para registrar rota...';
        
        if (currentState === STATES.POSSIBLE_DRIVING) {
          textNotification = 'Detectando início de viagem...';
        } else if (currentState === STATES.DRIVING && currentTrip) {
          const stats = routeStats(currentTrip.route);
          const distKm = (stats.distanceMeters / 1000).toFixed(1);
          textNotification = `Viagem em andamento: ${distKm} km percorridos`;
        } else if (currentState === STATES.STOPPED) {
          textNotification = 'Viagem pausada temporariamente...';
        }

        await BackgroundService.updateNotification({
          taskDesc: textNotification,
        });
      }
      // =====================================================================

      // =====================================================================
      // 👇 SEU LOG E CAIXA PRETA INSERIDOS AQUI!
      // =====================================================================
      // Se você tiver uma variável real que calcula a velocidade por distância, 
      // substitua o 'speedKmh' abaixo por ela.
      const computedSpeedKmh = speedKmh; 

      const logMessage = `state=${currentState} nativeSpeed=${nativeSpeedKmh.toFixed(1)} computedSpeed=${computedSpeedKmh.toFixed(1)} used=${speedKmh.toFixed(1)}km/h acc=${accuracy?.toFixed(0)}m`;

      // Grava no console do PC se estiver plugado
      console.log(`[Wheelz] ${logMessage}`);

      // Grava na caixa preta do celular para ler depois offline!
      appendDebugLog(logMessage);
      // =====================================================================

    } catch (err) {
      console.log('[Wheelz] Erro de localizacao:', err.message);
    }

    const delay = currentState === STATES.IDLE ? IDLE_POLL_INTERVAL_MS : ACTIVE_POLL_INTERVAL_MS;
    await sleep(delay);
  }
  console.log('[Wheelz] Loop de background finalizado');
};

const options = {
  taskName: 'WheelzDrivingDetection',
  taskTitle: 'Wheelz está monitorando sua viagem',
  taskDesc: 'Aguardando movimento para registrar rota...',
  taskIcon: { name: 'ic_launcher', type: 'mipmap' },
  color: '#0F6E56',
  linkingURI: 'wheelzmvp://tracking',
  foregroundServiceType: 'location',
  parameters: {},
  stopWithTask: true, // <--- NOVO: Força o Android a limpar a notificação ao parar
};

// ---------------------------------------------------------------------------
// API exportada — a UI só deve chamar estas duas funções
// ---------------------------------------------------------------------------

export async function startDrivingDetection() {
  currentState = STATES.IDLE;
  ringBuffer = [];
  currentTrip = null;
  isFinalizing = false;
  await setManualStopFlag(false); // início intencional do usuário reseta a flag
  await BackgroundService.start(backgroundTask, options);
  console.log('[Wheelz] Serviço em segundo plano iniciado');
}

export async function stopDrivingDetectionManually() {
  console.log('[Wheelz] Parada manual solicitada pelo usuário');
  await setManualStopFlag(true);

  if (currentTrip) {
    await finalizeTrip('manual');
  } else {
    console.log('[Wheelz] Nenhuma corrida ativa para salvar');
  }

  await BackgroundService.stop();
  console.log('[Wheelz] Serviço em segundo plano parado');
}

export function getCurrentState() {
  return currentState;
}

export function getActiveTrip() {
  return currentTrip;
}