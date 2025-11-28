// dashboard.js

const SUPABASE_URL = "https://czppmgrvffpuoiaoduxx.supabase.co";
const SUPABASE_KEY = "sb_publishable_Qf5GqauZh78nEiS950bVew_FzihB41o";
const client = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// Haversine
function haversineDistance(lat1, lon1, lat2, lon2){
  const toRad = v => v*Math.PI/180;
  const R = 6371000;
  const φ1 = toRad(lat1), φ2 = toRad(lat2);
  const dφ = toRad(lat2-lat1), dλ = toRad(lon2-lon1);
  const a = Math.sin(dφ/2)**2 + Math.cos(φ1)*Math.cos(φ2)*Math.sin(dλ/2)**2;
  const c = 2*Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R*c;
}
function scoreFromDistance(m){
  if (m==null) return null;
  if (m<100) return 1000;
  if (m<250) return 800;
  if (m<500) return 600;
  if (m<1000) return 300;
  return 100;
}

const map = L.map('mapDashboard').setView([4.65, -74.1], 12);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19}).addTo(map);
const layerResp = L.layerGroup().addTo(map);
const layerOff = L.layerGroup().addTo(map);

async function fetchData(){
  try {
    document.getElementById('lastUpdated').textContent = 'Cargando...';
    const { data: sites } = await client.from('sitios_oficiales').select('sitio_clave, lat, lon');
    const sitesMap = {};
    (sites||[]).forEach(s=> sitesMap[s.sitio_clave] = {lat: Number(s.lat), lon: Number(s.lon)});

    layerOff.clearLayers();
    Object.entries(sitesMap).forEach(([k,v])=>{
      L.circle([v.lat, v.lon], { radius:50, color:'#d33', fill:false }).addTo(layerOff);
    });

    const { data: resp } = await client.from('respuestas_juego').select('id, alias, sitio_clave, lat, lon, created_at').order('created_at', {ascending: true});
    const enriched = (resp||[]).map(r => {
      const s = sitesMap[r.sitio_clave];
      let dist = null;
      if (s && r.lat != null && r.lon != null) dist = Math.round(haversineDistance(Number(r.lat), Number(r.lon), s.lat, s.lon));
      return {...r, distancia_m: dist, puntaje: dist==null?null:scoreFromDistance(dist)};
    });

    enriched.sort((a,b) => {
      if (a.distancia_m==null) return 1;
      if (b.distancia_m==null) return -1;
      return a.distancia_m - b.distancia_m;
    });

    renderTable(enriched);
    renderMap(enriched, sitesMap);

    document.getElementById('countBadge').textContent = `${enriched.length} respuestas`;
    document.getElementById('lastUpdated').textContent = `Última: ${new Date().toLocaleString()}`;
  } catch(e){
    console.error('fetchData error', e);
  }
}

function renderTable(rows){
  const tbody = document.querySelector('#rankingTable tbody');
  tbody.innerHTML = '';
  rows.forEach((r,i)=>{
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${i+1}</td><td>${r.alias||'anon'}</td><td>${r.sitio_clave||'-'}</td><td>${r.distancia_m!=null?r.distancia_m:'-'}</td><td>${r.puntaje!=null?r.puntaje:'-'}</td><td>${r.created_at?new Date(r.created_at).toLocaleString():'-'}</td>`;
    tbody.appendChild(tr);
  });
}

function renderMap(rows, sitesMap){
  layerResp.clearLayers();
  const bounds = [];
  rows.forEach(r=>{
    if (r.lat!=null && r.lon!=null){
      L.circleMarker([r.lat, r.lon], {radius:6, color:'#007bff'}).bindPopup(`${r.alias||'anon'} — ${r.sitio_clave}<br>Dist: ${r.distancia_m||'-'} m`).addTo(layerResp);
      bounds.push([Number(r.lat), Number(r.lon)]);
    }
  });
  Object.values(sitesMap).forEach(s=> bounds.push([s.lat, s.lon]));
  if (bounds.length) map.fitBounds(bounds, {padding:[40,40]});
}

fetchData();

// Realtime subscription to inserts
client.channel('rt-resp')
  .on('postgres_changes', { event:'INSERT', schema:'public', table:'respuestas_juego'}, payload => {
    console.log('Realtime insert', payload);
    fetchData();
  })
  .subscribe();

// fallback refresh
setInterval(fetchData, 1000*60*3);
