-- Migration: Multi-Execution Commands
-- Execute commands across multiple SSH sessions simultaneously

-- Multi-exec jobs
CREATE TABLE IF NOT EXISTS multi_exec_jobs (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(255),
    command TEXT NOT NULL,
    session_ids TEXT[] NOT NULL, -- Array of session IDs to execute on
    server_ids INTEGER[] NOT NULL, -- Array of server IDs for reference
    status VARCHAR(50) DEFAULT 'pending', -- pending, running, completed, failed, cancelled
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    started_at TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    timeout_ms INTEGER DEFAULT 30000
);

CREATE INDEX IF NOT EXISTS idx_multi_exec_jobs_user ON multi_exec_jobs(user_id);
CREATE INDEX IF NOT EXISTS idx_multi_exec_jobs_status ON multi_exec_jobs(status);

-- Results per session
CREATE TABLE IF NOT EXISTS multi_exec_results (
    id SERIAL PRIMARY KEY,
    job_id INTEGER NOT NULL REFERENCES multi_exec_jobs(id) ON DELETE CASCADE,
    session_id VARCHAR(100) NOT NULL,
    server_id INTEGER REFERENCES servers(id),
    server_name VARCHAR(255),
    output TEXT,
    exit_code INTEGER,
    status VARCHAR(50) DEFAULT 'pending', -- pending, running, completed, failed, timeout
    started_at TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    error_message TEXT
);

CREATE INDEX IF NOT EXISTS idx_multi_exec_results_job ON multi_exec_results(job_id);
CREATE INDEX IF NOT EXISTS idx_multi_exec_results_session ON multi_exec_results(session_id);
