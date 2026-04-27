-- Migration: Session Persistence
-- Adds workspace_state table for saving terminal session state per user

-- Stato workspace per utente (auto-salvato)
CREATE TABLE IF NOT EXISTS workspace_state (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tabs JSONB NOT NULL DEFAULT '[]',
    layout JSONB NOT NULL DEFAULT '{"type": "terminal", "tabId": null}',
    active_tab_id VARCHAR(100),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id)
);

CREATE INDEX IF NOT EXISTS idx_workspace_state_user ON workspace_state(user_id);

-- Aggiunta tab_id alle sessioni per tracciamento
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS tab_id VARCHAR(100);
CREATE INDEX IF NOT EXISTS idx_sessions_tab ON sessions(tab_id);
