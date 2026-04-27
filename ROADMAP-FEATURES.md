# Virtual SSH Prompt - Roadmap Nuove Funzionalità

## Panoramica
Questo documento descrive le nuove funzionalità pianificate per Virtual SSH Prompt, con focus su connettività avanzata, multi-esecuzione, persistenza sessioni e automazione AI.

---

## 1. Supporto Connessione VLAN

### Descrizione
Permettere la connessione a server attraverso VLAN specifiche, con supporto per tagging VLAN e routing attraverso interfacce di rete dedicate.

### Requisiti Tecnici
- **Campo VLAN ID** nella configurazione server (opzionale, 1-4094)
- **Supporto ProxyJump** esteso per routing VLAN
- **Network namespace** per isolamento connessioni VLAN
- **Configurazione interfaccia** con tag 802.1Q

### Schema Database
```sql
ALTER TABLE servers ADD COLUMN vlan_id INTEGER DEFAULT NULL;
ALTER TABLE servers ADD COLUMN vlan_interface VARCHAR(50) DEFAULT NULL;
ALTER TABLE servers ADD COLUMN network_namespace VARCHAR(100) DEFAULT NULL;
```

### UI Components
- Sezione "Network Settings" nella form di creazione/modifica server
- Dropdown per selezione VLAN predefinite
- Input manuale VLAN ID
- Test connettività VLAN

---

## 2. Multi-Esecuzione Comandi

### Descrizione
Eseguire lo stesso comando (o serie di comandi) su più sessioni SSH contemporaneamente, con visualizzazione aggregata dei risultati.

### Funzionalità
- **Selezione multipla sessioni** dalla lista connessioni attive
- **Editor comando** con syntax highlighting
- **Esecuzione parallela** con timeout configurabile
- **Vista risultati**:
  - Aggregata (tutti i risultati in una vista)
  - Split (ogni sessione in un pannello)
  - Diff (confronto output tra sessioni)
- **Gestione errori** per-sessione

### Schema Database
```sql
CREATE TABLE multi_exec_jobs (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  name VARCHAR(255),
  command TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  status VARCHAR(50) DEFAULT 'pending'
);

CREATE TABLE multi_exec_results (
  id SERIAL PRIMARY KEY,
  job_id INTEGER REFERENCES multi_exec_jobs(id),
  session_id VARCHAR(100),
  server_id INTEGER REFERENCES servers(id),
  output TEXT,
  exit_code INTEGER,
  started_at TIMESTAMP,
  completed_at TIMESTAMP,
  status VARCHAR(50)
);
```

### UI Components
```
┌─────────────────────────────────────────────────────────────────┐
│  Multi-Execute                                            [X]  │
├─────────────────────────────────────────────────────────────────┤
│  Select Sessions:                                               │
│  ☑ server-prod-1 (connected)                                   │
│  ☑ server-prod-2 (connected)                                   │
│  ☐ server-staging (disconnected)                               │
│  ☑ server-prod-3 (connected)                                   │
├─────────────────────────────────────────────────────────────────┤
│  Command:                                                       │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │ df -h && free -m && uptime                              │   │
│  └─────────────────────────────────────────────────────────┘   │
├─────────────────────────────────────────────────────────────────┤
│  Options:                                                       │
│  Timeout: [30s ▼]  Mode: [Parallel ▼]  View: [Aggregated ▼]   │
├─────────────────────────────────────────────────────────────────┤
│  [Execute on 3 sessions]                                        │
└─────────────────────────────────────────────────────────────────┘
```

### API Endpoints
```
POST /api/multi-exec/execute
  body: { sessionIds: string[], command: string, timeout: number }

GET /api/multi-exec/jobs
GET /api/multi-exec/jobs/:id/results

WebSocket events:
  - multi_exec_start: { jobId, sessionIds }
  - multi_exec_output: { jobId, sessionId, output }
  - multi_exec_complete: { jobId, sessionId, exitCode }
  - multi_exec_error: { jobId, sessionId, error }
```

---

## 3. Persistenza Stato Connessioni

### Descrizione
Salvare lo stato delle connessioni SSH attive nel database, permettendo di:
- Riconnettere automaticamente al login
- Ripristinare tab e layout
- Mantenere la cronologia comandi per sessione

### Schema Database
```sql
CREATE TABLE persistent_sessions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  server_id INTEGER REFERENCES servers(id),
  session_uuid VARCHAR(100) UNIQUE,
  tab_id VARCHAR(100),
  tab_order INTEGER,
  layout_position JSONB, -- { type: 'split', direction: 'horizontal', size: 50 }
  current_directory VARCHAR(500),
  is_active BOOLEAN DEFAULT true,
  last_activity TIMESTAMP DEFAULT NOW(),
  created_at TIMESTAMP DEFAULT NOW(),
  reconnect_count INTEGER DEFAULT 0
);

CREATE TABLE session_command_history (
  id SERIAL PRIMARY KEY,
  session_id INTEGER REFERENCES persistent_sessions(id),
  command TEXT NOT NULL,
  output_preview TEXT, -- primi 500 caratteri
  exit_code INTEGER,
  executed_at TIMESTAMP DEFAULT NOW(),
  duration_ms INTEGER
);

CREATE INDEX idx_persistent_sessions_user ON persistent_sessions(user_id, is_active);
CREATE INDEX idx_session_history_session ON session_command_history(session_id, executed_at DESC);
```

### Funzionalità
1. **Auto-Save State**
   - Salva tab aperti ogni 30 secondi
   - Salva layout split panes
   - Salva directory corrente per tab

2. **Restore on Login**
   - Opzione "Ripristina sessione precedente" al login
   - Riconnessione automatica ai server
   - Ripristino layout esatto

3. **Session Timeout Handling**
   - Se sessione SSH scade, mantieni tab con opzione "Reconnect"
   - Mostra ultimo output/stato prima della disconnessione

### UI Components
```
┌─────────────────────────────────────────────────────────────────┐
│  Benvenuto, Antonio                                             │
│                                                                 │
│  Sessione precedente trovata:                                   │
│  • 3 connessioni attive                                        │
│  • Ultimo accesso: 2 ore fa                                    │
│                                                                 │
│  [Ripristina Sessione]  [Inizia Nuova Sessione]                │
└─────────────────────────────────────────────────────────────────┘
```

---

## 4. Storico Sessioni SSH

### Descrizione
Mantenere uno storico completo delle sessioni SSH, con possibilità di:
- Visualizzare sessioni passate
- Riaprire sessioni con stesso server/configurazione
- Cercare nei comandi eseguiti

### Schema Database
```sql
CREATE TABLE session_archive (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  server_id INTEGER REFERENCES servers(id),
  server_name VARCHAR(255), -- snapshot nome al momento della sessione
  server_host VARCHAR(255), -- snapshot host
  session_uuid VARCHAR(100),
  started_at TIMESTAMP NOT NULL,
  ended_at TIMESTAMP,
  duration_seconds INTEGER,
  commands_count INTEGER DEFAULT 0,
  bytes_transferred BIGINT DEFAULT 0,
  end_reason VARCHAR(50), -- 'user_disconnect', 'timeout', 'error', 'server_closed'
  notes TEXT
);

CREATE TABLE session_archive_commands (
  id SERIAL PRIMARY KEY,
  archive_id INTEGER REFERENCES session_archive(id),
  command TEXT NOT NULL,
  executed_at TIMESTAMP,
  INDEX idx_archive_commands_search ((to_tsvector('english', command)))
);
```

### UI Components
```
┌─────────────────────────────────────────────────────────────────┐
│  Storico Sessioni                                    [Search]  │
├─────────────────────────────────────────────────────────────────┤
│  Filtri: [Tutti i server ▼] [Ultima settimana ▼]               │
├─────────────────────────────────────────────────────────────────┤
│  ┌───────────────────────────────────────────────────────────┐ │
│  │ 📅 Oggi                                                   │ │
│  │  └─ server-prod-1 | 14:30 - 16:45 | 47 comandi  [Apri]   │ │
│  │  └─ server-db-1   | 10:00 - 10:15 | 12 comandi  [Apri]   │ │
│  │                                                           │ │
│  │ 📅 Ieri                                                   │ │
│  │  └─ server-prod-1 | 09:00 - 18:00 | 234 comandi [Apri]   │ │
│  │  └─ server-staging| 15:30 - 15:45 | 8 comandi   [Apri]   │ │
│  └───────────────────────────────────────────────────────────┘ │
│                                                                 │
│  Dettaglio Sessione:                                           │
│  ┌───────────────────────────────────────────────────────────┐ │
│  │ server-prod-1 | 01/03/2026 14:30 - 16:45                 │ │
│  │ Comandi eseguiti:                                         │ │
│  │  14:30:12  cd /var/log                                   │ │
│  │  14:30:15  tail -f nginx/access.log                      │ │
│  │  14:45:00  grep "error" nginx/error.log                  │ │
│  │  ...                                                      │ │
│  │                                                           │ │
│  │ [Riapri Sessione] [Esporta Comandi] [Aggiungi Note]      │ │
│  └───────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────┘
```

---

## 5. Sessioni Condivise Multi-Device

### Descrizione
Permettere di accedere alle stesse sessioni SSH da dispositivi diversi usando lo stesso account.

### Architettura
```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   Browser 1     │     │    Server       │     │   Browser 2     │
│   (Desktop)     │────▶│   WebSocket     │◀────│   (Mobile)      │
└─────────────────┘     │    Hub          │     └─────────────────┘
                        │                 │
                        │   SSH Session   │
                        │   (shared)      │
                        └─────────────────┘
```

### Funzionalità
1. **Session Sharing**
   - Stesso terminale visibile su più dispositivi
   - Input da qualsiasi dispositivo
   - Sync scrollback buffer

2. **Presence Indicators**
   - Mostra quanti dispositivi connessi
   - Indicatore "altro utente sta digitando"

3. **Conflict Resolution**
   - Merge input simultanei
   - Opzione "view-only" per device secondari

### Schema Database
```sql
CREATE TABLE session_connections (
  id SERIAL PRIMARY KEY,
  session_id INTEGER REFERENCES persistent_sessions(id),
  user_id INTEGER REFERENCES users(id),
  device_id VARCHAR(100),
  device_name VARCHAR(255),
  device_type VARCHAR(50), -- 'desktop', 'mobile', 'tablet'
  ip_address VARCHAR(45),
  user_agent TEXT,
  connected_at TIMESTAMP DEFAULT NOW(),
  last_heartbeat TIMESTAMP DEFAULT NOW(),
  is_active BOOLEAN DEFAULT true,
  mode VARCHAR(20) DEFAULT 'interactive' -- 'interactive', 'view_only'
);
```

### WebSocket Events
```typescript
// Server -> Client
{
  type: 'session_peer_joined',
  data: { deviceId, deviceName, deviceType }
}

{
  type: 'session_peer_left',
  data: { deviceId }
}

{
  type: 'session_peer_typing',
  data: { deviceId, isTyping: boolean }
}

// Sync state on reconnect
{
  type: 'session_state_sync',
  data: {
    scrollbackBuffer: string,
    cursorPosition: { x, y },
    connectedPeers: []
  }
}
```

---

## 6. Storico Comandi AI e Procedure

### Descrizione
Salvare tutti i comandi suggeriti dall'AI e permettere di creare "procedure" riutilizzabili.

### Schema Database
```sql
-- Storico suggerimenti AI
CREATE TABLE ai_suggestions_history (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  server_id INTEGER REFERENCES servers(id),
  session_id VARCHAR(100),
  goal TEXT NOT NULL,
  mode VARCHAR(50),
  suggestions JSONB, -- array di comandi suggeriti
  selected_commands JSONB, -- comandi effettivamente usati
  context JSONB, -- terminal output, file list, etc.
  feedback VARCHAR(20), -- 'helpful', 'not_helpful', null
  created_at TIMESTAMP DEFAULT NOW()
);

-- Procedure salvate
CREATE TABLE ai_procedures (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  name VARCHAR(255) NOT NULL,
  description TEXT,
  tags VARCHAR(100)[],
  category VARCHAR(100),
  is_public BOOLEAN DEFAULT false, -- condividi con altri utenti
  commands JSONB NOT NULL, -- array di { command, description, variables }
  variables JSONB, -- { name, type, default, description }
  estimated_duration INTEGER, -- secondi
  risk_level VARCHAR(20) DEFAULT 'low',
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  usage_count INTEGER DEFAULT 0,
  last_used_at TIMESTAMP
);

-- Esecuzioni procedure
CREATE TABLE ai_procedure_executions (
  id SERIAL PRIMARY KEY,
  procedure_id INTEGER REFERENCES ai_procedures(id),
  user_id INTEGER REFERENCES users(id),
  server_id INTEGER REFERENCES servers(id),
  session_id VARCHAR(100),
  variables_used JSONB,
  started_at TIMESTAMP DEFAULT NOW(),
  completed_at TIMESTAMP,
  status VARCHAR(50), -- 'running', 'completed', 'failed', 'cancelled'
  results JSONB, -- output per ogni comando
  error_message TEXT
);

CREATE INDEX idx_ai_suggestions_user ON ai_suggestions_history(user_id, created_at DESC);
CREATE INDEX idx_ai_procedures_user ON ai_procedures(user_id);
CREATE INDEX idx_ai_procedures_tags ON ai_procedures USING GIN(tags);
```

### UI - Storico AI
```
┌─────────────────────────────────────────────────────────────────┐
│  Storico AI Assistant                                    [X]   │
├─────────────────────────────────────────────────────────────────┤
│  🔍 Cerca nei suggerimenti...                                   │
├─────────────────────────────────────────────────────────────────┤
│  📅 Oggi                                                        │
│  ┌───────────────────────────────────────────────────────────┐ │
│  │ "Controlla spazio disco" - server-prod-1                  │ │
│  │ ├─ df -h                               ✓ usato            │ │
│  │ ├─ du -sh /var/log/*                   ✓ usato            │ │
│  │ └─ find / -size +100M                  ✗ non usato        │ │
│  │                                    [Salva come Procedura] │ │
│  └───────────────────────────────────────────────────────────┘ │
│  ┌───────────────────────────────────────────────────────────┐ │
│  │ "Riavvia nginx con zero downtime"                         │ │
│  │ ├─ nginx -t                            ✓ usato            │ │
│  │ ├─ systemctl reload nginx              ✓ usato            │ │
│  │                                    [Salva come Procedura] │ │
│  └───────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────┘
```

### UI - Gestione Procedure
```
┌─────────────────────────────────────────────────────────────────┐
│  Le Mie Procedure                              [+ Nuova]  [X]  │
├─────────────────────────────────────────────────────────────────┤
│  Categorie: [Tutte ▼]  Tags: [maintenance] [x] [nginx] [x]    │
├─────────────────────────────────────────────────────────────────┤
│  ┌───────────────────────────────────────────────────────────┐ │
│  │ 📋 Check Server Health                                    │ │
│  │    "Verifica stato generale del server"                   │ │
│  │    Tags: #maintenance #monitoring                         │ │
│  │    Usata: 15 volte | Ultimo uso: ieri                    │ │
│  │    [Esegui] [Modifica] [Duplica] [Elimina]               │ │
│  └───────────────────────────────────────────────────────────┘ │
│  ┌───────────────────────────────────────────────────────────┐ │
│  │ 📋 Deploy Application                                     │ │
│  │    "Deploy completo con backup e rollback"               │ │
│  │    Tags: #deploy #production                              │ │
│  │    Variabili: $APP_NAME, $VERSION, $BACKUP_PATH          │ │
│  │    [Esegui] [Modifica] [Duplica] [Elimina]               │ │
│  └───────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────┘
```

### UI - Editor Procedura
```
┌─────────────────────────────────────────────────────────────────┐
│  Nuova Procedura                                         [X]   │
├─────────────────────────────────────────────────────────────────┤
│  Nome: [Check Server Health                              ]     │
│  Descrizione: [Verifica completa dello stato del server  ]     │
│  Categoria: [Maintenance ▼]  Tags: [maintenance, health]      │
│  Rischio: ○ Basso ● Medio ○ Alto                               │
├─────────────────────────────────────────────────────────────────┤
│  Variabili:                                                     │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │ Nome         │ Tipo     │ Default      │ Descrizione   │   │
│  │ LOG_LINES    │ number   │ 100          │ Righe log     │   │
│  │ CHECK_DISK   │ boolean  │ true         │ Check disco   │   │
│  │ [+ Aggiungi variabile]                                  │   │
│  └─────────────────────────────────────────────────────────┘   │
├─────────────────────────────────────────────────────────────────┤
│  Comandi:                                                       │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │ 1. [uptime                                            ] │   │
│  │    Descrizione: [Verifica uptime sistema             ] │   │
│  │    Richiede conferma: ☐                                 │   │
│  │                                                         │   │
│  │ 2. [free -h                                           ] │   │
│  │    Descrizione: [Memoria disponibile                 ] │   │
│  │    Richiede conferma: ☐                                 │   │
│  │                                                         │   │
│  │ 3. [df -h                                             ] │   │
│  │    Descrizione: [Spazio disco                        ] │   │
│  │    Condizione: if $CHECK_DISK                          │   │
│  │                                                         │   │
│  │ 4. [tail -n $LOG_LINES /var/log/syslog               ] │   │
│  │    Descrizione: [Ultimi log di sistema               ] │   │
│  │                                                         │   │
│  │ [+ Aggiungi comando]                                    │   │
│  └─────────────────────────────────────────────────────────┘   │
├─────────────────────────────────────────────────────────────────┤
│  [Annulla]                              [Salva] [Salva & Esegui]│
└─────────────────────────────────────────────────────────────────┘
```

### UI - Esecuzione Procedura
```
┌─────────────────────────────────────────────────────────────────┐
│  Esegui: Check Server Health                              [X]  │
├─────────────────────────────────────────────────────────────────┤
│  Server: [server-prod-1 ▼]                                      │
│                                                                 │
│  Variabili:                                                     │
│  LOG_LINES:  [100    ]                                         │
│  CHECK_DISK: [✓]                                               │
├─────────────────────────────────────────────────────────────────┤
│  Anteprima comandi:                                             │
│   1. uptime                                                     │
│   2. free -h                                                    │
│   3. df -h                                                      │
│   4. tail -n 100 /var/log/syslog                               │
├─────────────────────────────────────────────────────────────────┤
│  Modalità:                                                      │
│  ○ Esegui tutti automaticamente                                │
│  ● Esegui uno alla volta con conferma                          │
│  ○ Solo preview (non eseguire)                                 │
├─────────────────────────────────────────────────────────────────┤
│  [Annulla]                                      [Avvia Procedura]│
└─────────────────────────────────────────────────────────────────┘
```

---

## 7. API Endpoints Riassuntivi

### Multi-Execution
```
POST   /api/multi-exec/execute
GET    /api/multi-exec/jobs
GET    /api/multi-exec/jobs/:id
DELETE /api/multi-exec/jobs/:id
```

### Session Persistence
```
GET    /api/sessions/persistent
POST   /api/sessions/persistent
PUT    /api/sessions/persistent/:id
DELETE /api/sessions/persistent/:id
POST   /api/sessions/persistent/restore
```

### Session History
```
GET    /api/sessions/archive
GET    /api/sessions/archive/:id
GET    /api/sessions/archive/:id/commands
POST   /api/sessions/archive/:id/notes
DELETE /api/sessions/archive/:id
```

### AI Procedures
```
GET    /api/ai/history
GET    /api/ai/procedures
POST   /api/ai/procedures
GET    /api/ai/procedures/:id
PUT    /api/ai/procedures/:id
DELETE /api/ai/procedures/:id
POST   /api/ai/procedures/:id/execute
GET    /api/ai/procedures/:id/executions
POST   /api/ai/suggestions/:id/feedback
POST   /api/ai/suggestions/:id/save-as-procedure
```

---

## 8. Priorità Implementazione

### Fase 1 - Foundation (Settimana 1-2)
1. ✅ Schema database per sessioni persistenti
2. ✅ API persistenza sessioni
3. ✅ UI restore sessioni al login
4. ✅ Storico comandi per sessione

### Fase 2 - Multi-Execution (Settimana 3-4)
1. Schema database multi-exec
2. WebSocket events per parallel execution
3. UI selezione multipla sessioni
4. Vista risultati aggregata/split

### Fase 3 - AI Features (Settimana 5-6)
1. Schema database AI history/procedures
2. API CRUD procedure
3. UI storico AI
4. UI editor procedure
5. Esecuzione procedure con variabili

### Fase 4 - Advanced (Settimana 7-8)
1. Sessioni condivise multi-device
2. Supporto VLAN
3. Sync real-time tra dispositivi
4. Export/import procedure

---

## 9. Considerazioni Sicurezza

1. **Crittografia credenziali** - Già implementata (AES-256-GCM)
2. **Audit logging** - Estendere per multi-exec e procedure
3. **Rate limiting** - Per AI e multi-exec
4. **Permessi granulari** - Chi può eseguire procedure su quali server
5. **Validazione variabili** - Sanitizzare input nelle procedure
6. **Session hijacking** - Token per sessioni condivise
7. **VLAN isolation** - Verificare permessi rete

---

## 10. Note Implementative

### WebSocket Architecture
```
Client <-> Load Balancer <-> WS Server Pool
                               |
                          Redis PubSub
                               |
              ┌────────────────┴────────────────┐
              │                                 │
         SSH Session                       SSH Session
         (server 1)                       (server 2)
```

### State Management
- Usare Zustand o Jotai per stato client
- Redis per stato sessioni condivise
- PostgreSQL per persistenza

### Performance
- Lazy loading storico
- Pagination API
- WebSocket compression
- Connection pooling SSH
