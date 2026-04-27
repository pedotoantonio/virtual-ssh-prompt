-- Virtual SSH Prompt Database Schema
-- PostgreSQL 14+

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Users table
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'operator' CHECK (role IN ('admin', 'operator')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Servers table
CREATE TABLE IF NOT EXISTS servers (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    host VARCHAR(255) NOT NULL,
    port INTEGER NOT NULL DEFAULT 22,
    username VARCHAR(100) NOT NULL,
    tags TEXT[] DEFAULT '{}',
    note TEXT,
    base_directory VARCHAR(512), -- SFTP chroot path
    jump_host_id INTEGER REFERENCES servers(id) ON DELETE SET NULL,
    created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Server credentials (encrypted)
CREATE TABLE IF NOT EXISTS server_credentials (
    id SERIAL PRIMARY KEY,
    server_id INTEGER NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
    type VARCHAR(20) NOT NULL CHECK (type IN ('key', 'password')),
    encrypted_blob TEXT NOT NULL, -- AES-256-GCM encrypted data
    passphrase_blob TEXT, -- Encrypted passphrase for keys
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(server_id) -- One credential per server
);

-- User-Server access mapping (RBAC)
CREATE TABLE IF NOT EXISTS user_server_access (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    server_id INTEGER NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, server_id)
);

-- Snippets (command templates)
CREATE TABLE IF NOT EXISTS snippets (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    command_template TEXT NOT NULL,
    scope VARCHAR(20) NOT NULL DEFAULT 'global' CHECK (scope IN ('global', 'server')),
    server_id INTEGER REFERENCES servers(id) ON DELETE CASCADE,
    created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- SSH Sessions
CREATE TABLE IF NOT EXISTS sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    server_id INTEGER NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
    started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    ended_at TIMESTAMP WITH TIME ZONE,
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed', 'error', 'timeout')),
    last_activity_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Audit command logs
CREATE TABLE IF NOT EXISTS audit_commands (
    id SERIAL PRIMARY KEY,
    session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    ts TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    command_masked TEXT NOT NULL
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_servers_created_by ON servers(created_by);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_server_id ON sessions(server_id);
CREATE INDEX IF NOT EXISTS idx_sessions_status ON sessions(status);
CREATE INDEX IF NOT EXISTS idx_audit_session_id ON audit_commands(session_id);
CREATE INDEX IF NOT EXISTS idx_audit_ts ON audit_commands(ts);
CREATE INDEX IF NOT EXISTS idx_user_server_access_user ON user_server_access(user_id);
CREATE INDEX IF NOT EXISTS idx_snippets_server ON snippets(server_id);

-- AI Audit Log Table
CREATE TABLE IF NOT EXISTS ai_audit (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    server_id INTEGER NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
    session_id UUID REFERENCES sessions(id) ON DELETE SET NULL,
    ts TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    goal_text TEXT NOT NULL,
    context_summary TEXT,
    provider VARCHAR(50) NOT NULL DEFAULT 'openai',
    model VARCHAR(100),
    commands_proposed JSONB NOT NULL DEFAULT '[]',
    risk_levels JSONB NOT NULL DEFAULT '[]',
    commands_executed JSONB DEFAULT '[]',
    execution_status VARCHAR(50) DEFAULT 'pending' CHECK (execution_status IN ('pending', 'partial', 'completed', 'cancelled')),
    tokens_used INTEGER,
    response_time_ms INTEGER,
    error_message TEXT
);

CREATE INDEX IF NOT EXISTS idx_ai_audit_user_id ON ai_audit(user_id);
CREATE INDEX IF NOT EXISTS idx_ai_audit_server_id ON ai_audit(server_id);
CREATE INDEX IF NOT EXISTS idx_ai_audit_ts ON ai_audit(ts);
CREATE INDEX IF NOT EXISTS idx_ai_audit_session_id ON ai_audit(session_id);

-- ============================================================================
-- SECURITY ENHANCEMENTS
-- ============================================================================

-- MFA settings per user
CREATE TABLE IF NOT EXISTS user_mfa (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    mfa_enabled BOOLEAN NOT NULL DEFAULT false,
    mfa_type VARCHAR(20) DEFAULT 'email_otp' CHECK (mfa_type IN ('email_otp', 'totp')),
    totp_secret TEXT, -- Encrypted TOTP secret if using authenticator
    backup_codes TEXT[], -- Array of hashed backup codes
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id)
);

-- OTP verification codes
CREATE TABLE IF NOT EXISTS otp_codes (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash VARCHAR(255) NOT NULL, -- bcrypt hashed
    purpose VARCHAR(20) NOT NULL CHECK (purpose IN ('login', 'password_reset', 'mfa_setup')),
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    used_at TIMESTAMP WITH TIME ZONE,
    ip_address INET,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enhanced session management with IP binding
CREATE TABLE IF NOT EXISTS user_sessions (
    id VARCHAR(255) PRIMARY KEY, -- session ID
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ip_address INET NOT NULL,
    user_agent TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    last_activity_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    is_valid BOOLEAN DEFAULT true
);

-- SSH host keys for verification (TOFU - Trust On First Use)
CREATE TABLE IF NOT EXISTS known_hosts (
    id SERIAL PRIMARY KEY,
    server_id INTEGER NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
    host_key_type VARCHAR(50) NOT NULL, -- ssh-rsa, ecdsa-sha2-nistp256, etc.
    host_key TEXT NOT NULL, -- Base64-encoded public key
    fingerprint VARCHAR(255) NOT NULL,
    first_seen_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    last_verified_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    verified_by INTEGER REFERENCES users(id),
    UNIQUE(server_id, host_key_type)
);

-- Audit log integrity with hash chain
CREATE TABLE IF NOT EXISTS audit_log_integrity (
    id SERIAL PRIMARY KEY,
    audit_type VARCHAR(50) NOT NULL, -- 'command', 'ai', 'auth'
    record_id INTEGER NOT NULL,
    previous_hash VARCHAR(64), -- SHA-256 of previous record
    current_hash VARCHAR(64) NOT NULL, -- SHA-256 of current record + previous_hash
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Security indexes
CREATE INDEX IF NOT EXISTS idx_otp_codes_user ON otp_codes(user_id);
CREATE INDEX IF NOT EXISTS idx_otp_codes_expires ON otp_codes(expires_at);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_valid ON user_sessions(is_valid) WHERE is_valid = true;
CREATE INDEX IF NOT EXISTS idx_known_hosts_server ON known_hosts(server_id);
CREATE INDEX IF NOT EXISTS idx_audit_integrity_type ON audit_log_integrity(audit_type, record_id);

-- ============================================================================
-- PASSWORD VAULT
-- ============================================================================

-- Password vault categories
CREATE TABLE IF NOT EXISTS vault_categories (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    icon VARCHAR(50) DEFAULT 'folder',
    color VARCHAR(20) DEFAULT '#6366f1',
    parent_id INTEGER REFERENCES vault_categories(id) ON DELETE CASCADE,
    sort_order INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Password vault entries
CREATE TABLE IF NOT EXISTS vault_entries (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category_id INTEGER REFERENCES vault_categories(id) ON DELETE SET NULL,
    title VARCHAR(255) NOT NULL,
    username VARCHAR(255),
    encrypted_password TEXT NOT NULL, -- AES-256-GCM with user-derived key (format: salt|iv:authTag:ciphertext)
    url VARCHAR(512),
    notes TEXT, -- Encrypted
    custom_fields JSONB DEFAULT '{}', -- Encrypted JSON
    tags TEXT[] DEFAULT '{}',
    favorite BOOLEAN DEFAULT false,
    last_used_at TIMESTAMP WITH TIME ZONE,
    expires_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Vault user settings
CREATE TABLE IF NOT EXISTS vault_settings (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    auto_lock_timeout INTEGER DEFAULT 300, -- 5 minutes in seconds
    clipboard_clear_timeout INTEGER DEFAULT 30, -- 30 seconds
    password_generator_length INTEGER DEFAULT 20,
    password_generator_options JSONB DEFAULT '{"uppercase": true, "lowercase": true, "numbers": true, "symbols": true}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id)
);

-- Vault session tracking (for auto-lock)
CREATE TABLE IF NOT EXISTS vault_sessions (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    unlocked_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    last_activity_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    locked_at TIMESTAMP WITH TIME ZONE,
    ip_address INET,
    is_active BOOLEAN DEFAULT true
);

-- Vault indexes
CREATE INDEX IF NOT EXISTS idx_vault_entries_user ON vault_entries(user_id);
CREATE INDEX IF NOT EXISTS idx_vault_entries_category ON vault_entries(category_id);
CREATE INDEX IF NOT EXISTS idx_vault_entries_title ON vault_entries(user_id, title);
CREATE INDEX IF NOT EXISTS idx_vault_entries_favorite ON vault_entries(user_id, favorite) WHERE favorite = true;
CREATE INDEX IF NOT EXISTS idx_vault_categories_user ON vault_categories(user_id);
CREATE INDEX IF NOT EXISTS idx_vault_sessions_user ON vault_sessions(user_id);

-- ============================================================================
-- AI PROCEDURES
-- ============================================================================

-- Procedure templates (playbooks)
CREATE TABLE IF NOT EXISTS procedure_templates (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    steps JSONB NOT NULL DEFAULT '[]', -- Array of step definitions
    variables JSONB DEFAULT '{}', -- Variable definitions with defaults
    tags TEXT[] DEFAULT '{}',
    is_public BOOLEAN DEFAULT false, -- Shared with all users
    created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Procedure executions
CREATE TABLE IF NOT EXISTS procedure_executions (
    id SERIAL PRIMARY KEY,
    template_id INTEGER REFERENCES procedure_templates(id) ON DELETE SET NULL,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    server_id INTEGER NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
    session_id UUID REFERENCES sessions(id) ON DELETE SET NULL,
    name VARCHAR(100) NOT NULL, -- Snapshot of template name
    steps JSONB NOT NULL, -- Resolved steps with values
    current_step INTEGER DEFAULT 0,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'paused', 'completed', 'failed', 'cancelled')),
    variables JSONB DEFAULT '{}', -- Resolved variable values
    step_results JSONB DEFAULT '[]', -- Results for each step
    started_at TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Procedure indexes
CREATE INDEX IF NOT EXISTS idx_procedure_templates_user ON procedure_templates(created_by);
CREATE INDEX IF NOT EXISTS idx_procedure_templates_public ON procedure_templates(is_public) WHERE is_public = true;
CREATE INDEX IF NOT EXISTS idx_procedure_executions_user ON procedure_executions(user_id);
CREATE INDEX IF NOT EXISTS idx_procedure_executions_status ON procedure_executions(status);
CREATE INDEX IF NOT EXISTS idx_procedure_executions_server ON procedure_executions(server_id);

-- ============================================================================
-- TERMINAL ENHANCEMENTS
-- ============================================================================

-- Session bookmarks
CREATE TABLE IF NOT EXISTS session_bookmarks (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    server_id INTEGER NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    initial_commands TEXT[], -- Commands to run on connect
    working_directory VARCHAR(512),
    environment JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Terminal themes per user
CREATE TABLE IF NOT EXISTS user_preferences (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    terminal_theme VARCHAR(50) DEFAULT 'tokyo-night',
    terminal_font_size INTEGER DEFAULT 14,
    terminal_cursor_style VARCHAR(20) DEFAULT 'block',
    file_manager_sync_enabled BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id)
);

-- Bookmark indexes
CREATE INDEX IF NOT EXISTS idx_session_bookmarks_user ON session_bookmarks(user_id);
CREATE INDEX IF NOT EXISTS idx_session_bookmarks_server ON session_bookmarks(server_id);
