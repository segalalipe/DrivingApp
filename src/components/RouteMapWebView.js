import React, { useMemo } from 'react';
import { WebView } from 'react-native-webview';
import { StyleSheet } from 'react-native';

function buildMapHtml(coordinates) {
  // Ajuste técnico: Mapeamos tanto 'latitude/longitude' quanto 'lat/lng' para garantir compatibilidade
  const points = JSON.stringify(
    coordinates.map((p) => [
      p.latitude !== undefined ? p.latitude : p.lat, 
      p.longitude !== undefined ? p.longitude : p.lng
    ])
  );

  // Define o ponto central do mapa (média dos pontos ou Porto Alegre como fallback padrão)
  const center = coordinates.length
    ? coordinates[Math.floor(coordinates.length / 2)]
    : { latitude: -30.0346, longitude: -51.2177 }; // Porto Alegre

  const centerLat = center.latitude !== undefined ? center.latitude : center.lat;
  const centerLng = center.longitude !== undefined ? center.longitude : center.lng;

  return `
<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    html, body, #map { height: 100%; margin: 0; padding: 0; background-color: #F5F7FA; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    // Inicializa o mapa Leaflet
    var map = L.map('map', { zoomControl: false }).setView([${centerLat}, ${centerLng}], 14);

    // Carrega o mapa gratuito do OpenStreetMap
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    var points = ${points};

    if (points.length > 1) {
      // Desenha a rota percorrida
      var polyline = L.polyline(points, { color: '#0F6E56', weight: 5 }).addTo(map);
      
      // Enquadra a tela automaticamente para mostrar toda a rota na tela
      map.fitBounds(polyline.getBounds(), { padding: [40, 40] });
      
      // Marcadores personalizados de início (Verde) e fim (Vermelho)
      L.circleMarker(points[0], { radius: 8, color: '#0F6E56', fillColor: '#0F6E56', fillOpacity: 1 }).addTo(map).bindPopup('Início');
      L.circleMarker(points[points.length - 1], { radius: 8, color: '#B23A3A', fillColor: '#B23A3A', fillOpacity: 1 }).addTo(map).bindPopup('Fim');
    } else if (points.length === 1) {
      L.marker(points[0]).addTo(map);
    }
  </script>
</body>
</html>
`;
}

export default function RouteMapWebView({ coordinates = [] }) {
  const html = useMemo(() => buildMapHtml(coordinates), [coordinates]);

  return (
    <WebView
      originWhitelist={['*']}
      source={{ html }}
      style={styles.webview}
      javaScriptEnabled
      domStorageEnabled
    />
  );
}

const styles = StyleSheet.create({
  webview: { flex: 1, backgroundColor: '#F5F7FA' },
});