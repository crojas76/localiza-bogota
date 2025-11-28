// index.js — Juego con Leaflet y Supabase

// ---------------- CONFIG ----------------
const SUPABASE_URL = "https://czppmgrvffpuoiaoduxx.supabase.co";
const SUPABASE_KEY = "sb_publishable_Qf5GqauZh78nEiS950bVew_FzihB41o";

const supabase = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// ---------------- DOM ----------------
const sitioSelect = document.getElementById('sitioSelect');
const coordsInput = document.getElementById('coords');
const aliasInput = document.getElementById('alias');
const btnRegister = document.getElementById('btnRegister');
const btnEnviar = document.getElementById('btnEnviar');
const statusDiv = document.getElementById('status');

let jugador = null; // { jugador_id, alias, anon_code } - stored locally
let selectedLat = null, selectedLon = null;
let marker = null;

// ---------------- Inicializar mapa ----------------
const map = L.map('map').setView([4.65, -74.1], 12);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);

// marcar clic
map.on('click', e => {
  selectedLat = Number(e.latlng.lat.toFixed(6));
  selectedLon = Number(e.latlng.lng.toFixed(6));
  coordsInput.value = `${selectedLat}, ${selectedLon}`;

  if (marker) marker.remove();
  marker = L.marker([selectedLat, selectedLon]).addTo(map);
  statusDiv.textContent = 'Punto seleccionado.';
  btnEnviar.disabled = false;
});

// ---------------- cargar sitios oficiales (sitios_oficiales) ----------------
async function loadSites() {
  sitioSelect.innerHTML = '<option value="">Cargando...</option>';
  try {
    const { data, error } = await supabase.from('sitios_oficiales').select('sitio_clave, lat, lon').order('sitio_clave');
    if (error) throw error;
    sitioSelect.innerHTML = '<option value="">-- seleccionar --</option>';
    if (data && data.length) {
      data.forEach(s => {
        const opt = document.createElement('option');
        opt.value = s.sitio_clave;
        opt.text = `${s.sitio_clave} (${Number(s.lat).toFixed(5)}, ${Number(s.lon).toFixed(5)})`;
        opt.textContent = opt.text;
        sitioSelect.appendChild(opt);
        // optional: show official site circle
        L.circle([s.lat, s.lon], { radius:50, color:'#c00', fill:false }).addTo(map);
      });
    } else {
      // fallback (if no table)
      ['p1','p2','p3','p4','p5'].forEach(k=>{
        const o = document.createElement('option'); o.value=k; o.textContent = k; sitioSelect.appendChild(o);
      });
    }
  } catch(err){
    console.error('loadSites error', err);
    sitioSelect.innerHTML = '<option value="">-- error cargando --</option>';
  }
}
loadSites();

// ---------------- registrar jugador (guardar anon) ----------------
function saveLocalPlayer(info) {
  localStorage.setItem('localiza_player', JSON.stringify(info));
  jugador = info;
}
function loadLocalPlayer() {
  try { jugador = JSON.parse(localStorage.getItem('localiza_player')); } catch(e){ jugador = null; }
}
loadLocalPlayer();

btnRegister.addEventListener('click', async () => {
  const alias = (aliasInput.value || '').trim();
  if (!alias) { statusDiv.style.color='crimson'; statusDiv.textContent='Ingresa un alias.'; return; }
  statusDiv.textContent = 'Registrando...';
  try {
    // crear jugador en tabla jugadores (si no existe)
    const anon_code = 'anon_' + Math.random().toString(36).slice(2,9);
    const payload = { alias, correo: null, anon_code };
    const { data, error } = await supabase.from('jugadores').insert([payload]).select().single();
    if (error) throw error;
    const info = { jugador_id: data.id, alias: data.alias, anon_code };
    saveLocalPlayer(info);
    statusDiv.style.color='green';
    statusDiv.textContent = `Jugador registrado: ${alias}`;
  } catch(err){
    console.error('registrar err', err);
    statusDiv.style.color='crimson';
    statusDiv.textContent = 'Error registrando (ver consola).';
  }
});

// ---------------- enviar respuesta ----------------
btnEnviar.addEventListener('click', async () => {
  statusDiv.style.color='black'; statusDiv.textContent='Enviando...';

  // ensure player
  if (!jugador) {
    // try saved
    loadLocalPlayer();
  }
  if (!jugador) {
    // create anonymous
    try {
      const alias = (aliasInput.value || '').trim() || ('anon_'+Math.floor(Math.random()*9999));
      const anon_code = 'anon_' + Math.random().toString(36).slice(2,9);
      const { data, error } = await supabase.from('jugadores').insert([{ alias, correo:null, anon_code }]).select().single();
      if (error) throw error;
      jugador = { jugador_id: data.id, alias: data.alias, anon_code };
      saveLocalPlayer(jugador);
    } catch(err){
      console.error('crear anon err', err);
      statusDiv.style.color='crimson'; statusDiv.textContent='No se pudo crear jugador.';
      return;
    }
  }

  const sitio_clave = sitioSelect.value;
  if (!sitio_clave) { statusDiv.style.color='crimson'; statusDiv.textContent='Selecciona un sitio.'; return; }
  if (selectedLat == null || selectedLon == null) { statusDiv.style.color='crimson'; statusDiv.textContent='Selecciona un punto en el mapa.'; return; }

  const payload = {
    jugador_id: jugador.jugador_id,
    alias: jugador.alias,
    sitio_clave,
    lat: selectedLat,
    lon: selectedLon
  };

  try {
    const { data, error } = await supabase.from('respuestas_juego').insert([payload]).select().limit(1);
    if (error) throw error;
    // if trigger calculates distancia/puntaje and returns, show it
    const inserted = data && data[0];
    if (inserted && inserted.distancia_m != null) {
      statusDiv.style.color='green';
      statusDiv.innerHTML = `Respuesta registrada. Distancia: <b>${Math.round(inserted.distancia_m)} m</b>. Puntaje: <b>${inserted.puntaje}</b>`;
    } else {
      statusDiv.style.color='green';
      statusDiv.textContent = 'Respuesta registrada correctamente.';
    }
    // reset selection
    if (marker) { marker.remove(); marker = null; }
    selectedLat = selectedLon = null;
    coordsInput.value = '';
    btnEnviar.disabled = true;
  } catch(err){
    console.error('insert error', err);
    statusDiv.style.color='crimson';
    statusDiv.textContent = '❌ No se pudo guardar. Ver consola.';
  }
});
