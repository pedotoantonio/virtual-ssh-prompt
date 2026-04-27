-- Migration: Add SSH Tunneling Support
-- Version: 001
-- Date: 2026-02-25

-- ============================================================================
-- SSH TUNNELS
-- ============================================================================

-- Tunnel types
-- local: -L (local port forward)
-- remote: -R (remote port forward)
-- dynamic: -D (SOCKS proxy)

CREATE TABLE IF NOT EXISTS tunnels (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    description TEXT,

    -- Connection
    server_id INTEGER NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
    created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,

    -- Tunnel configuration
    tunnel_type VARCHAR(20) NOT NULL CHECK (tunnel_type IN ('local', 'remote', 'dynamic')),

    -- Local port forward (-L): local_port -> remote_host:remote_port
    -- Remote port forward (-R): remote_port -> local_host:local_port
    -- Dynamic SOCKS (-D): local_port as SOCKS proxy
    local_host VARCHAR(255) DEFAULT '127.0.0.1',
    local_port INTEGER NOT NULL,
    remote_host VARCHAR(255),
    remote_port INTEGER,

    -- Options
    auto_start BOOLEAN DEFAULT false, -- Start with session
    auto_reconnect BOOLEAN DEFAULT true,
    keep_alive BOOLEAN DEFAULT true,

    -- Tags and organization
    tags TEXT[] DEFAULT '{}',
    folder_id INTEGER REFERENCES session_folders(id) ON DELETE SET NULL,

    -- Metadata
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Active tunnel instances
CREATE TABLE IF NOT EXISTS tunnel_instances (
    id SERIAL PRIMARY KEY,
    tunnel_id INTEGER NOT NULL REFERENCES tunnels(id) ON DELETE CASCADE,
    session_id UUID REFERENCES sessions(id) ON DELETE SET NULL,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,

    -- Status
    status VARCHAR(20) NOT NULL DEFAULT 'starting' CHECK (status IN ('starting', 'active', 'error', 'closed')),
    error_message TEXT,

    -- Stats
    bytes_sent BIGINT DEFAULT 0,
    bytes_received BIGINT DEFAULT 0,
    connections_count INTEGER DEFAULT 0,

    -- Timestamps
    started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    last_activity_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    ended_at TIMESTAMP WITH TIME ZONE
);

-- Tunnel audit log
CREATE TABLE IF NOT EXISTS tunnel_audit (
    id SERIAL PRIMARY KEY,
    tunnel_id INTEGER NOT NULL REFERENCES tunnels(id) ON DELETE CASCADE,
    instance_id INTEGER REFERENCES tunnel_instances(id) ON DELETE SET NULL,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,

    action VARCHAR(50) NOT NULL, -- created, started, stopped, error, connection_opened, connection_closed
    details JSONB DEFAULT '{}',
    ip_address INET,

    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- ============================================================================
-- SESSION FOLDERS (for organizing sessions and tunnels)
-- ============================================================================

CREATE TABLE IF NOT EXISTS session_folders (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    icon VARCHAR(50) DEFAULT 'folder',
    color VARCHAR(20) DEFAULT '#6366f1',

    parent_id INTEGER REFERENCES session_folders(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,

    sort_order INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- ============================================================================
-- SERVER ENHANCEMENTS (folders, favorites, tags)
-- ============================================================================

-- Add folder_id and is_favorite to servers
ALTER TABLE servers
    ADD COLUMN IF NOT EXISTS folder_id INTEGER REFERENCES session_folders(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS is_favorite BOOLEAN DEFAULT false,
    ADD COLUMN IF NOT EXISTS sort_order INTEGER DEFAULT 0,
    ADD COLUMN IF NOT EXISTS last_connected_at TIMESTAMP WITH TIME ZONE;

-- ============================================================================
-- TERMINAL ENHANCEMENTS
-- ============================================================================

-- Terminal layouts (split views)
CREATE TABLE IF NOT EXISTS terminal_layouts (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,

    -- Layout definition (JSON structure for split panes)
    layout JSONB NOT NULL DEFAULT '{"type": "single"}',

    -- Associated servers/sessions
    server_ids INTEGER[] DEFAULT '{}',

    is_default BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Terminal session recordings
CREATE TABLE IF NOT EXISTS session_recordings (
    id SERIAL PRIMARY KEY,
    session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,

    -- Recording status
    status VARCHAR(20) DEFAULT 'recording' CHECK (status IN ('recording', 'completed', 'failed')),

    -- Storage
    file_path VARCHAR(512), -- Path to recording file
    file_size BIGINT DEFAULT 0,
    duration_seconds INTEGER DEFAULT 0,

    -- Metadata
    server_name VARCHAR(100),
    server_host VARCHAR(255),

    started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    ended_at TIMESTAMP WITH TIME ZONE
);

-- Search buffer history
CREATE TABLE IF NOT EXISTS terminal_search_history (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    search_term VARCHAR(255) NOT NULL,
    search_count INTEGER DEFAULT 1,
    last_used_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- ============================================================================
-- SSH KEY MANAGEMENT
-- ============================================================================

CREATE TABLE IF NOT EXISTS ssh_keys (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,

    name VARCHAR(100) NOT NULL,
    description TEXT,

    -- Key type (rsa, ed25519, ecdsa)
    key_type VARCHAR(20) NOT NULL DEFAULT 'ed25519',
    key_bits INTEGER, -- 2048, 4096 for RSA

    -- Encrypted key data
    public_key TEXT NOT NULL,
    encrypted_private_key TEXT NOT NULL, -- AES-256-GCM
    has_passphrase BOOLEAN DEFAULT false,

    -- Fingerprints
    fingerprint_md5 VARCHAR(64),
    fingerprint_sha256 VARCHAR(64) NOT NULL,

    -- Metadata
    tags TEXT[] DEFAULT '{}',
    expires_at TIMESTAMP WITH TIME ZONE, -- For key rotation alerts
    last_used_at TIMESTAMP WITH TIME ZONE,

    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Key-Server associations (which keys can be used with which servers)
CREATE TABLE IF NOT EXISTS ssh_key_servers (
    id SERIAL PRIMARY KEY,
    key_id INTEGER NOT NULL REFERENCES ssh_keys(id) ON DELETE CASCADE,
    server_id INTEGER NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(key_id, server_id)
);

-- ============================================================================
-- USER KEYBOARD SHORTCUTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS user_shortcuts (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,

    action VARCHAR(100) NOT NULL, -- new_tab, close_tab, split_horizontal, etc.
    shortcut VARCHAR(50) NOT NULL, -- Ctrl+T, Ctrl+W, etc.

    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, action)
);

-- Default shortcuts
INSERT INTO user_shortcuts (user_id, action, shortcut) VALUES
    (1, 'new_tab', 'Ctrl+T'),
    (1, 'close_tab', 'Ctrl+W'),
    (1, 'next_tab', 'Ctrl+Tab'),
    (1, 'prev_tab', 'Ctrl+Shift+Tab'),
    (1, 'split_horizontal', 'Ctrl+Shift+H'),
    (1, 'split_vertical', 'Ctrl+Shift+V'),
    (1, 'search_buffer', 'Ctrl+Shift+F'),
    (1, 'clear_terminal', 'Ctrl+L'),
    (1, 'toggle_file_manager', 'Ctrl+E'),
    (1, 'toggle_ai_panel', 'Ctrl+Space')
ON CONFLICT DO NOTHING;

-- ============================================================================
-- INDEXES
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_tunnels_server ON tunnels(server_id);
CREATE INDEX IF NOT EXISTS idx_tunnels_user ON tunnels(created_by);
CREATE INDEX IF NOT EXISTS idx_tunnels_folder ON tunnels(folder_id);
CREATE INDEX IF NOT EXISTS idx_tunnels_auto_start ON tunnels(auto_start) WHERE auto_start = true;

CREATE INDEX IF NOT EXISTS idx_tunnel_instances_tunnel ON tunnel_instances(tunnel_id);
CREATE INDEX IF NOT EXISTS idx_tunnel_instances_status ON tunnel_instances(status);
CREATE INDEX IF NOT EXISTS idx_tunnel_instances_user ON tunnel_instances(user_id);

CREATE INDEX IF NOT EXISTS idx_tunnel_audit_tunnel ON tunnel_audit(tunnel_id);
CREATE INDEX IF NOT EXISTS idx_tunnel_audit_user ON tunnel_audit(user_id);
CREATE INDEX IF NOT EXISTS idx_tunnel_audit_created ON tunnel_audit(created_at);

CREATE INDEX IF NOT EXISTS idx_session_folders_user ON session_folders(user_id);
CREATE INDEX IF NOT EXISTS idx_session_folders_parent ON session_folders(parent_id);

CREATE INDEX IF NOT EXISTS idx_servers_folder ON servers(folder_id);
CREATE INDEX IF NOT EXISTS idx_servers_favorite ON servers(is_favorite) WHERE is_favorite = true;
CREATE INDEX IF NOT EXISTS idx_servers_last_connected ON servers(last_connected_at);

CREATE INDEX IF NOT EXISTS idx_terminal_layouts_user ON terminal_layouts(user_id);
CREATE INDEX IF NOT EXISTS idx_session_recordings_session ON session_recordings(session_id);
CREATE INDEX IF NOT EXISTS idx_session_recordings_user ON session_recordings(user_id);

CREATE INDEX IF NOT EXISTS idx_ssh_keys_user ON ssh_keys(user_id);
CREATE INDEX IF NOT EXISTS idx_ssh_keys_fingerprint ON ssh_keys(fingerprint_sha256);
CREATE INDEX IF NOT EXISTS idx_ssh_key_servers_key ON ssh_key_servers(key_id);
CREATE INDEX IF NOT EXISTS idx_ssh_key_servers_server ON ssh_key_servers(server_id);

CREATE INDEX IF NOT EXISTS idx_user_shortcuts_user ON user_shortcuts(user_id);
