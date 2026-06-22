// ==========================================
// MASTROIDRAULICO - LOGICA APPLICATIVA (JS)
// ==========================================

// --- STATO DELL'APPLICAZIONE ---
let state = {
  jobs: [],              // Lista di tutti gli interventi salvati
  selectedDate: new Date(), // Data attualmente visualizzata sul calendario
  autocompleteCache: []   // Cache dei materiali usati in precedenza per i suggerimenti
};

// --- INIZIALIZZAZIONE ALL'AVVIO ---
document.addEventListener('DOMContentLoaded', () => {
  loadData();
  setupEventListeners();
  updateCalendarUI();
  renderDashboard();
  initAppRouting();
  initVoiceRecognition();
});

// ==========================================
// 1. CARICAMENTO E SALVATAGGIO DATI (LOCAL STORAGE)
// ==========================================

// Carica i dati da LocalStorage
function loadData() {
  const savedJobs = localStorage.getItem('mastro_idraulico_jobs');
  if (savedJobs) {
    try {
      state.jobs = JSON.parse(savedJobs);
    } catch (e) {
      console.error("Errore nel parsing dei dati salvati, resetto", e);
      state.jobs = [];
    }
  } else {
    state.jobs = getMockJobs(); // Dati iniziali di prova se vuoto
    saveData();
  }
  rebuildAutocompleteCache();
}

// Salva i dati in LocalStorage
function saveData() {
  localStorage.setItem('mastro_idraulico_jobs', JSON.stringify(state.jobs));
  rebuildAutocompleteCache();
  updateHeaderStats();
}

// Ricostruisce la cache dei materiali usati di frequente
function rebuildAutocompleteCache() {
  const materialsSet = new Set();
  state.jobs.forEach(job => {
    if (job.materials && Array.isArray(job.materials)) {
      job.materials.forEach(m => {
        if (m.desc && m.desc.trim().length > 1) {
          materialsSet.add(m.desc.trim());
        }
      });
    }
  });
  state.autocompleteCache = Array.from(materialsSet);
}

// Dati mock per popolare l'app al primo avvio assoluto
function getMockJobs() {
  const todayStr = formatDateISO(new Date());
  return [
    {
      id: "mock-1",
      date: todayStr,
      client: "Mario Rossi",
      address: "Via Dante 12, Milano",
      notes: "Sostituzione rubinetteria lavello cucina e flessibili.",
      hours: 2.5,
      payment: "unpaid",
      materials: [
        { qty: 1, desc: "Miscelatore cucina cromato" },
        { qty: 2, desc: "Flessibili 3/8 M-F" },
        { qty: 1, desc: "Rotolo teflon professionale" }
      ]
    },
    {
      id: "mock-2",
      date: todayStr,
      client: "Condominio Stella (Luigi)",
      address: "Corso Buenos Aires 84, Milano",
      notes: "Riparazione perdita tubo di scarico in plastica bagno.",
      hours: 1.5,
      payment: "paid",
      materials: [
        { qty: 1, desc: "Manicotto PVC scarico 40mm" },
        { qty: 1, desc: "Colla per PVC rigido" }
      ]
    }
  ];
}

// ==========================================
// 2. NAVIGAZIONE E GESTIONE CALENDARIO
// ==========================================

function updateCalendarUI() {
  const dateDisplay = document.getElementById('current-date-text');
  const dayDisplay = document.getElementById('current-day-name');
  const datePicker = document.getElementById('calendar-datepicker');
  
  // Opzioni per formattare la data in italiano
  const dateOptions = { day: 'numeric', month: 'long', year: 'numeric' };
  const dayOptions = { weekday: 'long' };
  
  dateDisplay.textContent = state.selectedDate.toLocaleDateString('it-IT', dateOptions);
  dayDisplay.textContent = state.selectedDate.toLocaleDateString('it-IT', dayOptions);
  
  // Aggiorna anche il datepicker nativo nascosto
  datePicker.value = formatDateISO(state.selectedDate);
  
  // Mostra il pulsante "Torna a oggi" se la data selezionata non è oggi
  const todayStr = formatDateISO(new Date());
  const selectedStr = formatDateISO(state.selectedDate);
  const todayWrapper = document.getElementById('btn-today-wrapper');
  if (todayStr !== selectedStr) {
    todayWrapper.style.display = 'block';
  } else {
    todayWrapper.style.display = 'none';
  }

  updateHeaderStats();
}

function updateHeaderStats() {
  const selectedDateStr = formatDateISO(state.selectedDate);
  const dayJobs = state.jobs.filter(j => j.date === selectedDateStr);
  
  const totalHours = dayJobs.reduce((sum, j) => sum + Number(j.hours), 0);
  const headerHoursDisplay = document.getElementById('header-day-hours');
  headerHoursDisplay.textContent = `${totalHours} ${totalHours === 1 ? 'ora' : 'ore'} oggi`;
}

// Cambia il giorno visualizzato (+1 o -1)
function changeDay(offset) {
  state.selectedDate.setDate(state.selectedDate.getDate() + offset);
  updateCalendarUI();
  renderDashboard();
}

// ==========================================
// 3. RENDER VISTA DASHBOARD (SCHERMATA PRINCIPALE)
// ==========================================

function renderDashboard() {
  const jobsListContainer = document.getElementById('dashboard-jobs-list');
  const selectedDateStr = formatDateISO(state.selectedDate);
  
  // Filtra i lavori del giorno selezionato
  const dayJobs = state.jobs.filter(job => job.date === selectedDateStr);
  
  // Calcolo statistiche veloci della giornata
  let totalJobs = dayJobs.length;
  let totalHours = 0;
  let totalUnpaid = 0;
  
  dayJobs.forEach(job => {
    totalHours += Number(job.hours);
    if (job.payment === 'unpaid') {
      totalUnpaid++;
    } else if (job.payment === 'deposit') {
      totalUnpaid += 0.5; // Gli acconti contano a metà come indicatore di insoluto parziale
    }
  });
  
  document.getElementById('summary-total-jobs').textContent = totalJobs;
  document.getElementById('summary-total-hours').textContent = `${totalHours}h`;
  document.getElementById('summary-total-unpaid').textContent = totalUnpaid > 0 ? `${totalUnpaid} (da saldare)` : 'Nessuno';
  
  if (dayJobs.length === 0) {
    jobsListContainer.innerHTML = `
      <div class="no-jobs">
        <span class="icon">📭</span>
        Nessun intervento programmato per oggi.
      </div>
    `;
    return;
  }
  
  // Genera HTML per i lavori
  jobsListContainer.innerHTML = '';
  dayJobs.forEach(job => {
    const card = document.createElement('div');
    card.className = 'job-card';
    card.dataset.id = job.id;
    
    // Testo per lo stato del pagamento
    let paymentLabel = 'Pagato';
    let paymentClass = 'badge-paid';
    if (job.payment === 'unpaid') {
      paymentLabel = 'Da Pagare';
      paymentClass = 'badge-unpaid';
    } else if (job.payment === 'deposit') {
      paymentLabel = 'Acconto';
      paymentClass = 'badge-deposit';
    }
    
    // Lista materiali compatta da mostrare in anteprima
    let materialsPreview = '';
    if (job.materials && job.materials.length > 0) {
      const itemsList = job.materials.map(m => `• ${m.qty}x ${m.desc}`).join(', ');
      // Accorcia se troppo lungo per l'anteprima
      const limit = 70;
      const truncated = itemsList.length > limit ? itemsList.substring(0, limit) + '...' : itemsList;
      materialsPreview = `
        <div style="font-size: 13px; color: var(--text-secondary); margin-top: 4px; line-height: 1.4;">
          <strong>Materiali:</strong> ${truncated}
        </div>
      `;
    }
    
    // Note anteprima
    const notesPreview = job.notes ? `
      <div style="font-size: 13px; color: var(--text-muted); font-style: italic; margin-top: 4px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;">
        "${job.notes}"
      </div>
    ` : '';
    
    card.innerHTML = `
      <div class="job-header">
        <div>
          <span class="job-client">${escapeHTML(job.client)}</span>
          ${job.address ? `<div class="job-address">📍 ${escapeHTML(job.address)}</div>` : ''}
        </div>
        <span class="payment-badge ${paymentClass}">${paymentLabel}</span>
      </div>
      ${materialsPreview}
      ${notesPreview}
      <div class="job-details-row">
        <span class="job-hours">⏱️ ${job.hours} ore</span>
        <span style="font-size: 12px; color: var(--primary); font-weight: 700;">Modifica ➜</span>
      </div>
    `;
    
    // Aggiunge l'evento di click per la modifica
    card.addEventListener('click', () => {
      openEditForm(job.id);
    });
    
    jobsListContainer.appendChild(card);
  });
}

// ==========================================
// 4. FORM INTERVENTO (INSERIMENTO & MODIFICA DINAMICA)
// ==========================================

// Prepara il form per un nuovo intervento
function openNewForm() {
  document.getElementById('form-view-title').textContent = "Nuovo Intervento";
  document.getElementById('job-id-input').value = "";
  
  // Imposta la data al giorno correntemente visualizzato sul calendario
  document.getElementById('job-date-input').value = formatDateISO(state.selectedDate);
  document.getElementById('job-client-input').value = "";
  document.getElementById('job-address-input').value = "";
  document.getElementById('job-notes-input').value = "";
  document.getElementById('job-hours-input').value = 1.0;
  
  // Resetta i materiali
  document.getElementById('form-materials-list').innerHTML = '';
  document.getElementById('no-materials-text').style.display = 'block';
  
  // Seleziona "Da Pagare" come default per un nuovo intervento
  document.querySelector('input[name="payment_status"][value="unpaid"]').checked = true;
  
  // Nasconde bottone elimina
  document.getElementById('btn-delete-job').style.display = 'none';
  
  // Passa alla vista form
  switchView('view-form');
}

// Prepara il form per la modifica di un intervento esistente
function openEditForm(jobId) {
  const job = state.jobs.find(j => j.id === jobId);
  if (!job) return;
  
  document.getElementById('form-view-title').textContent = "Modifica Intervento";
  document.getElementById('job-id-input').value = job.id;
  document.getElementById('job-date-input').value = job.date;
  document.getElementById('job-client-input').value = job.client;
  document.getElementById('job-address-input').value = job.address || "";
  document.getElementById('job-notes-input').value = job.notes || "";
  document.getElementById('job-hours-input').value = job.hours;
  
  // Seleziona lo stato del pagamento
  document.querySelector(`input[name="payment_status"][value="${job.payment}"]`).checked = true;
  
  // Popola i materiali
  const listContainer = document.getElementById('form-materials-list');
  listContainer.innerHTML = '';
  
  if (job.materials && job.materials.length > 0) {
    document.getElementById('no-materials-text').style.display = 'none';
    job.materials.forEach(m => {
      addMaterialRow(m.qty, m.desc);
    });
  } else {
    document.getElementById('no-materials-text').style.display = 'block';
  }
  
  // Mostra bottone elimina
  document.getElementById('btn-delete-job').style.display = 'block';
  
  // Passa alla vista form
  switchView('view-form');
}

// Aggiunge una riga di materiale nel form
function addMaterialRow(qty = 1, desc = "") {
  const listContainer = document.getElementById('form-materials-list');
  document.getElementById('no-materials-text').style.display = 'none';
  
  const rowId = 'mat-row-' + Date.now() + Math.random().toString(36).substr(2, 5);
  
  const row = document.createElement('div');
  row.className = 'material-row';
  row.id = rowId;
  
  row.innerHTML = `
    <!-- Quantità -->
    <div class="material-qty-wrapper">
      <input type="number" class="input-field qty-input" value="${qty}" min="0.5" step="0.5" placeholder="Q.tà" required aria-label="Quantità">
    </div>
    
    <!-- Descrizione con autocompletamento custom -->
    <div class="material-desc-wrapper">
      <input type="text" class="input-field desc-input" value="${escapeHTML(desc)}" placeholder="Tubo rame 22mm, Valvola..." required aria-label="Descrizione materiale">
      <div class="suggestions-list" style="display: none;"></div>
    </div>
    
    <!-- Rimuovi riga -->
    <button type="button" class="remove-material-btn" aria-label="Rimuovi materiale">×</button>
  `;
  
  // Evento di rimozione
  row.querySelector('.remove-material-btn').addEventListener('click', () => {
    row.classList.add('removing');
    row.addEventListener('animationend', () => {
      row.remove();
      if (listContainer.children.length === 0) {
        document.getElementById('no-materials-text').style.display = 'block';
      }
    });
    // Fallback se l'animazione non scatta
    setTimeout(() => {
      if (row.parentNode) {
        row.remove();
        if (listContainer.children.length === 0) {
          document.getElementById('no-materials-text').style.display = 'block';
        }
      }
    }, 200);
  });
  
  // Eventi per l'autocompletamento personalizzato della riga
  setupAutocompleteForRow(row);
  
  listContainer.appendChild(row);
  
  // Focus immediato sulla descrizione se vuota (nuova riga aggiunta dall'utente)
  if (desc === "") {
    const descInput = row.querySelector('.desc-input');
    descInput.focus();
    // Scrolla per rendere visibile la riga su piccoli schermi
    row.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

// Configura l'autocompletamento per un input descrizione materiale
function setupAutocompleteForRow(row) {
  const descInput = row.querySelector('.desc-input');
  const suggestionsBox = row.querySelector('.suggestions-list');
  
  const showSuggestions = () => {
    const text = descInput.value.toLowerCase().trim();
    if (text.length === 0) {
      suggestionsBox.style.display = 'none';
      return;
    }
    
    // Filtra la cache dei materiali
    const matches = state.autocompleteCache.filter(item => 
      item.toLowerCase().includes(text) && item.toLowerCase() !== text
    ).slice(0, 5); // Mostra al massimo 5 suggerimenti
    
    if (matches.length === 0) {
      suggestionsBox.style.display = 'none';
      return;
    }
    
    suggestionsBox.innerHTML = '';
    matches.forEach(match => {
      const item = document.createElement('div');
      item.className = 'suggestion-item';
      item.textContent = match;
      
      // Quando si tocca un suggerimento
      item.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        descInput.value = match;
        suggestionsBox.style.display = 'none';
        
        // Passa il focus alla quantità o alla riga successiva per fluidità
        const qtyInput = row.querySelector('.qty-input');
        qtyInput.focus();
      });
      
      suggestionsBox.appendChild(item);
    });
    
    suggestionsBox.style.display = 'block';
  };
  
  // Ascolta digitazione
  descInput.addEventListener('input', showSuggestions);
  
  // Mostra su focus se c'è testo
  descInput.addEventListener('focus', showSuggestions);
  
  // Chiude la scatola di suggerimenti dopo un piccolo ritardo per consentire il click
  descInput.addEventListener('blur', () => {
    setTimeout(() => {
      suggestionsBox.style.display = 'none';
    }, 200);
  });
}

// Salva o Aggiorna l'intervento
function saveJob() {
  const jobId = document.getElementById('job-id-input').value;
  const date = document.getElementById('job-date-input').value;
  const client = document.getElementById('job-client-input').value.trim();
  const address = document.getElementById('job-address-input').value.trim();
  const notes = document.getElementById('job-notes-input').value.trim();
  const hours = parseFloat(document.getElementById('job-hours-input').value) || 0;
  
  // Stato pagamento dal radio button selezionato
  const paymentElement = document.querySelector('input[name="payment_status"]:checked');
  const payment = paymentElement ? paymentElement.value : 'unpaid';
  
  if (!client) {
    showToast("⚠️ Il nome del cliente è obbligatorio!", "error");
    document.getElementById('job-client-input').focus();
    return;
  }
  
  if (!date) {
    showToast("⚠️ Inserisci una data valida!", "error");
    return;
  }
  
  // Raccoglie i materiali dalle righe dinamiche
  const materials = [];
  const materialRows = document.querySelectorAll('#form-materials-list .material-row');
  
  let validMaterials = true;
  materialRows.forEach(row => {
    const qty = parseFloat(row.querySelector('.qty-input').value) || 0;
    const desc = row.querySelector('.desc-input').value.trim();
    
    if (desc) { // Aggiunge solo se c'è una descrizione scritta
      materials.push({ qty, desc });
    }
  });
  
  const jobData = {
    id: jobId ? jobId : 'job-' + Date.now() + Math.random().toString(36).substr(2, 9),
    date,
    client,
    address,
    notes,
    hours,
    payment,
    materials
  };
  
  if (jobId) {
    // Aggiornamento lavoro esistente
    const index = state.jobs.findIndex(j => j.id === jobId);
    if (index !== -1) {
      state.jobs[index] = jobData;
      showToast("💾 Intervento aggiornato con successo!", "success");
    } else {
      state.jobs.push(jobData);
      showToast("💾 Intervento salvato!", "success");
    }
  } else {
    // Nuovo lavoro
    state.jobs.push(jobData);
    showToast("💾 Intervento creato con successo!", "success");
  }
  
  saveData();
  
  // Aggiorna la data selezionata del calendario a quella appena salvata per far vedere subito il lavoro
  const dateParts = date.split('-');
  state.selectedDate = new Date(dateParts[0], dateParts[1] - 1, dateParts[2]);
  updateCalendarUI();
  renderDashboard();
  
  // Torna alla dashboard
  switchView('view-dashboard');
}

// Elimina l'intervento corrente
function deleteJob() {
  const jobId = document.getElementById('job-id-input').value;
  if (!jobId) return;
  
  const clientName = document.getElementById('job-client-input').value;
  
  if (confirm(`Sei sicuro di voler eliminare l'intervento di "${clientName}"?`)) {
    state.jobs = state.jobs.filter(j => j.id !== jobId);
    saveData();
    showToast("🗑️ Intervento eliminato.", "success");
    renderDashboard();
    switchView('view-dashboard');
  }
}

// ==========================================
// 5. ARCHIVIO & RICERCA COMPLETA
// ==========================================

function renderSearchResults() {
  const query = document.getElementById('search-input').value.toLowerCase().trim();
  const resultsContainer = document.getElementById('search-results-list');
  
  if (query.length === 0) {
    resultsContainer.innerHTML = '<div class="no-jobs">Digita qualcosa per cercare tra tutti gli interventi salvati.</div>';
    return;
  }
  
  // Filtra su tutti i campi con protezione contro proprietà nulle/indefinite
  const matchedJobs = state.jobs.filter(job => {
    const clientMatch = job.client && job.client.toLowerCase().includes(query);
    const addressMatch = job.address && job.address.toLowerCase().includes(query);
    const notesMatch = job.notes && job.notes.toLowerCase().includes(query);
    
    // Controlla anche nei materiali con protezione per descrizioni vuote
    const materialsMatch = job.materials && job.materials.some(m => 
      m.desc && m.desc.toLowerCase().includes(query)
    );
    
    return clientMatch || addressMatch || notesMatch || materialsMatch;
  });
  
  // Ordina per data decrescente (i più recenti prima)
  matchedJobs.sort((a, b) => new Date(b.date) - new Date(a.date));
  
  if (matchedJobs.length === 0) {
    resultsContainer.innerHTML = `
      <div class="no-jobs">
        <span class="icon">🔍</span>
        Nessun intervento trovato per "${escapeHTML(query)}".
      </div>
    `;
    return;
  }
  
  resultsContainer.innerHTML = '';
  matchedJobs.forEach(job => {
    const card = document.createElement('div');
    card.className = 'job-card';
    card.dataset.id = job.id;
    
    // Formatta la data del lavoro per l'archivio
    const jobDateParts = job.date.split('-');
    const jobDate = new Date(jobDateParts[0], jobDateParts[1] - 1, jobDateParts[2]);
    const formattedDate = jobDate.toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
    
    let paymentLabel = 'Pagato';
    let paymentClass = 'badge-paid';
    if (job.payment === 'unpaid') {
      paymentLabel = 'Da Pagare';
      paymentClass = 'badge-unpaid';
    } else if (job.payment === 'deposit') {
      paymentLabel = 'Acconto';
      paymentClass = 'badge-deposit';
    }
    
    let materialsList = '';
    if (job.materials && job.materials.length > 0) {
      materialsList = `
        <div style="font-size: 13px; color: var(--text-secondary); margin-top: 6px; line-height: 1.4;">
          <strong>Materiali:</strong> ${job.materials.map(m => `${m.qty}x ${m.desc}`).join(', ')}
        </div>
      `;
    }
    
    card.innerHTML = `
      <div class="job-header">
        <div>
          <span class="job-client">${escapeHTML(job.client)}</span>
          <div style="font-size: 12px; color: var(--text-muted); font-weight: 700; margin-top: 2px;">📅 ${formattedDate}</div>
          ${job.address ? `<div class="job-address">📍 ${escapeHTML(job.address)}</div>` : ''}
        </div>
        <span class="payment-badge ${paymentClass}">${paymentLabel}</span>
      </div>
      ${materialsList}
      ${job.notes ? `<div style="font-size: 13px; color: var(--text-muted); font-style: italic; margin-top: 6px;">"${escapeHTML(job.notes)}"</div>` : ''}
      <div class="job-details-row">
        <span class="job-hours">⏱️ ${job.hours} ore</span>
        <span style="font-size: 12px; color: var(--primary); font-weight: 700;">Modifica ➜</span>
      </div>
    `;
    
    card.addEventListener('click', () => {
      openEditForm(job.id);
    });
    
    resultsContainer.appendChild(card);
  });
}

// ==========================================
// 6. BACKUP & RIPRISTINO DATI (JSON)
// ==========================================

// Esporta i dati in un file JSON
function exportData() {
  if (state.jobs.length === 0) {
    showToast("⚠️ Non ci sono dati da esportare!", "error");
    return;
  }
  
  try {
    const dataStr = JSON.stringify(state.jobs, null, 2);
    const dataUri = 'data:application/json;charset=utf-8,'+ encodeURIComponent(dataStr);
    
    const todayStr = formatDateISO(new Date()).replace(/-/g, '_');
    const exportFileDefaultName = `mastro_idraulico_backup_${todayStr}.json`;
    
    const linkElement = document.createElement('a');
    linkElement.setAttribute('href', dataUri);
    linkElement.setAttribute('download', exportFileDefaultName);
    linkElement.click();
    
    showToast("📤 Backup esportato con successo!", "success");
  } catch (e) {
    console.error(e);
    showToast("❌ Errore durante l'esportazione.", "error");
  }
}

// Avvia il caricamento del file di importazione
function triggerImport() {
  document.getElementById('file-import-input').click();
}

// Elabora il file JSON importato
function handleImport(event) {
  const file = event.target.files[0];
  if (!file) return;
  
  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const importedData = JSON.parse(e.target.result);
      
      // Validazione base dei dati importati
      if (Array.isArray(importedData)) {
        if (confirm(`Stai per importare ${importedData.length} interventi. Questo si unirà ai tuoi dati esistenti. Procedere?`)) {
          
          // Unione intelligente per evitare duplicati esatti per ID
          const existingIds = new Set(state.jobs.map(j => j.id));
          let importedCount = 0;
          
          importedData.forEach(job => {
            if (job.id && job.client && job.date) {
              if (existingIds.has(job.id)) {
                // Sovrascrivi il duplicato esistente
                const idx = state.jobs.findIndex(j => j.id === job.id);
                state.jobs[idx] = job;
              } else {
                state.jobs.push(job);
                importedCount++;
              }
            }
          });
          
          saveData();
          showToast(`📥 Importati con successo ${importedData.length} interventi!`, "success");
          renderDashboard();
          switchView('view-dashboard');
        }
      } else {
        showToast("❌ File di backup non valido (deve essere una lista).", "error");
      }
    } catch (err) {
      console.error(err);
      showToast("❌ Impossibile leggere il file. Assicurati che sia un JSON di backup valido.", "error");
    }
    // Resetta l'input file
    event.target.value = '';
  };
  reader.readAsText(file);
}

// Cancella completamente il database locale
function clearAllData() {
  if (confirm("🚨 SEI SICURO? Questa azione cancellerà DEFINITIVAMENTE tutti gli interventi salvati sul telefono!")) {
    if (confirm("Confermi ancora? Tutti i dati non salvati andranno persi per sempre.")) {
      state.jobs = [];
      saveData();
      showToast("🗑️ Tutti i dati sono stati cancellati.", "error");
      renderDashboard();
      switchView('view-dashboard');
    }
  }
}

// ==========================================
// 7. COLLEGAMENTO EVENTI E GESTIONE INTERFACCIA
// ==========================================

function setupEventListeners() {
  // Navigazione giorno calendario
  document.getElementById('btn-prev-day').addEventListener('click', () => changeDay(-1));
  document.getElementById('btn-next-day').addEventListener('click', () => changeDay(1));
  
  // Datepicker nativo invisibile
  const datePicker = document.getElementById('calendar-datepicker');
  datePicker.addEventListener('change', (e) => {
    if (e.target.value) {
      const parts = e.target.value.split('-');
      state.selectedDate = new Date(parts[0], parts[1] - 1, parts[2]);
      updateCalendarUI();
      renderDashboard();
    }
  });

  // Tasto torna a oggi
  document.getElementById('btn-go-today').addEventListener('click', () => {
    state.selectedDate = new Date();
    updateCalendarUI();
    renderDashboard();
  });

  // FAB bottone per aggiungere nuovo lavoro
  document.getElementById('btn-fab-add').addEventListener('click', () => {
    openNewForm();
  });

  // Pulsanti del Form
  document.getElementById('btn-save-job').addEventListener('click', saveJob);
  document.getElementById('btn-cancel-job').addEventListener('click', () => {
    switchView('view-dashboard');
  });
  document.getElementById('btn-delete-job').addEventListener('click', deleteJob);
  document.getElementById('btn-add-material').addEventListener('click', () => {
    addMaterialRow(1, "");
  });

  // Stepper Ore (+ / -)
  const hoursInput = document.getElementById('job-hours-input');
  document.getElementById('btn-hours-minus').addEventListener('click', () => {
    let val = parseFloat(hoursInput.value) || 0;
    if (val > 0) {
      hoursInput.value = (val - 0.5).toFixed(1).replace('.0', '');
    }
  });
  document.getElementById('btn-hours-plus').addEventListener('click', () => {
    let val = parseFloat(hoursInput.value) || 0;
    hoursInput.value = (val + 0.5).toFixed(1).replace('.0', '');
  });
  
  // Bottoni di scelta rapida ore lavorate
  document.querySelectorAll('.quick-hour-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const hours = e.target.dataset.hours;
      hoursInput.value = hours;
    });
  });

  // Ricerca
  document.getElementById('search-input').addEventListener('input', renderSearchResults);

  // Backup e ripristino
  document.getElementById('btn-export-data').addEventListener('click', exportData);
  document.getElementById('btn-trigger-import').addEventListener('click', triggerImport);
  document.getElementById('file-import-input').addEventListener('change', handleImport);
  document.getElementById('btn-clear-data').addEventListener('click', clearAllData);

  // Gestione pulsanti dettatura vocale
  document.querySelectorAll('.voice-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const targetId = btn.getAttribute('data-target');
      toggleVoiceRecognition(targetId, btn);
    });
  });
}

// Navigazione principale tra le viste (Routing client-side)
function initAppRouting() {
  const navButtons = document.querySelectorAll('.bottom-nav .nav-btn');
  
  navButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetView = btn.dataset.targetView;
      
      if (targetView === 'view-form') {
        // Se si preme "Nuovo" dal menu inferiore, apri SEMPRE un nuovo form pulito
        openNewForm();
      } else {
        switchView(targetView);
      }
    });
  });
}

// Cambia la schermata attiva
function switchView(viewId) {
  // Nasconde tutte le viste
  const views = document.querySelectorAll('.app-view');
  views.forEach(v => v.classList.remove('active-view'));
  
  // Mostra la vista target
  const targetView = document.getElementById(viewId);
  if (targetView) {
    targetView.classList.add('active-view');
  }
  
  // Aggiorna lo stato dei bottoni della navbar inferiore
  const navButtons = document.querySelectorAll('.bottom-nav .nav-btn');
  navButtons.forEach(btn => {
    if (btn.dataset.targetView === viewId || (viewId === 'view-form' && btn.id === 'nav-btn-form')) {
      btn.classList.add('active-nav');
    } else {
      btn.classList.remove('active-nav');
    }
  });

  // Aggiorna lo stato del form in base alle modifiche o se si entra in altre viste
  if (viewId === 'view-dashboard') {
    renderDashboard();
    updateCalendarUI();
    document.getElementById('btn-fab-add').style.display = 'flex';
  } else {
    document.getElementById('btn-fab-add').style.display = 'none';
  }

  if (viewId === 'view-search') {
    document.getElementById('search-input').focus();
    renderSearchResults();
  }

  // Scorri la pagina in alto all'avvio della vista
  window.scrollTo(0, 0);
}

// ==========================================
// 8. FUNZIONI DI UTILITÀ (UTILITIES)
// ==========================================

// Mostra un toast di notifica a comparsa sul fondo dello schermo
function showToast(message, type = 'success') {
  const toast = document.getElementById('toast-notification');
  const toastMsg = document.getElementById('toast-message');
  
  toastMsg.textContent = message;
  
  // Rimuove classi precedenti
  toast.className = 'toast show';
  
  if (type === 'success') {
    toast.classList.add('toast-success');
  } else if (type === 'error') {
    toast.classList.add('toast-error');
  }
  
  // Nasconde dopo 3 secondi
  setTimeout(() => {
    toast.classList.remove('show');
  }, 3000);
}

// Formatta la data in formato standard ISO YYYY-MM-DD
function formatDateISO(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Pulisce l'HTML dagli input dell'utente prima dell'inserimento per sicurezza (XSS)
function escapeHTML(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ==========================================
// 9. LOGICA DI DETTATURA VOCALE (SPEECH-TO-TEXT)
// ==========================================

let recognition = null;
let currentVoiceTarget = null;
let currentVoiceBtn = null;

function initVoiceRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    console.warn("Il riconoscimento vocale non è supportato da questo browser.");
    // Nascondi i bottoni se non supportati
    document.querySelectorAll('.voice-btn').forEach(btn => {
      btn.style.display = 'none';
    });
    return;
  }

  recognition = new SpeechRecognition();
  recognition.lang = 'it-IT';
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  recognition.onstart = () => {
    if (currentVoiceBtn) {
      currentVoiceBtn.classList.add('recording');
      showToast("🎙️ Ascolto in corso, parla ora...", "success");
    }
  };

  recognition.onend = () => {
    if (currentVoiceBtn) {
      currentVoiceBtn.classList.remove('recording');
    }
    currentVoiceTarget = null;
    currentVoiceBtn = null;
  };

  recognition.onerror = (event) => {
    console.error("Errore riconoscimento vocale:", event.error);
    if (event.error === 'not-allowed') {
      showToast("❌ Permesso microfono negato!", "error");
    } else if (event.error === 'no-speech') {
      showToast("⚠️ Nessuna voce rilevata. Riprova.", "error");
    } else {
      showToast(`❌ Errore microfono: ${event.error}`, "error");
    }
    if (currentVoiceBtn) {
      currentVoiceBtn.classList.remove('recording');
    }
  };

  recognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript;
    if (currentVoiceTarget) {
      const val = currentVoiceTarget.value.trim();
      if (val) {
        currentVoiceTarget.value = val + " " + transcript;
      } else {
        currentVoiceTarget.value = transcript;
      }
      
      // Invia evento 'input' per attivare i gestori di eventi (come la ricerca dinamica)
      currentVoiceTarget.dispatchEvent(new Event('input', { bubbles: true }));
      showToast("📝 Trascrizione completata!", "success");
    }
  };
}

function toggleVoiceRecognition(targetInputId, btnElement) {
  if (!recognition) {
    initVoiceRecognition();
  }

  if (!recognition) {
    showToast("⚠️ Il tuo browser non supporta la dettatura vocale.", "error");
    return;
  }

  const targetInput = document.getElementById(targetInputId);
  if (!targetInput) return;

  // Se sta già registrando lo stesso input, fermalo
  if (currentVoiceTarget === targetInput) {
    recognition.stop();
    return;
  }

  // Se sta registrando un altro input, fermalo prima
  if (currentVoiceTarget) {
    recognition.stop();
    setTimeout(() => startListening(targetInput, btnElement), 200);
  } else {
    startListening(targetInput, btnElement);
  }
}

function startListening(targetInput, btnElement) {
  currentVoiceTarget = targetInput;
  currentVoiceBtn = btnElement;
  try {
    recognition.start();
  } catch (e) {
    console.error("Riconoscimento già avviato o errore:", e);
  }
}
