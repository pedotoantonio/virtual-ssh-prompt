# Virtual SSH Prompt

A modern web-based SSH terminal with multi-tab support, SFTP file management, and audit logging.

**Live URL:** https://antoniopedoto.it/ssh/

## Features

- **Multi-tab Terminal Sessions**: Connect to multiple servers simultaneously
- **SFTP File Manager**: Browse, upload, download, rename, and delete files
- **Command Snippets**: Save and reuse command templates with variables
- **Audit Logging**: Track all session activity and commands
- **Role-Based Access Control**: Admin and Operator roles
- **Jump Host Support**: Connect through bastion/jump servers
- **Encrypted Credentials**: AES-256-GCM encryption for stored credentials
- **Real-time Terminal**: WebSocket-based terminal with xterm.js

## Tech Stack

### Backend
- Node.js + Express
- PostgreSQL
- ssh2 (SSH/SFTP connections)
- WebSocket (ws)
- bcrypt + express-session

### Frontend
- React 18 + TypeScript
- Vite
- xterm.js
- TailwindCSS
- React Query

## Prerequisites

- Node.js 18+
- PostgreSQL 14+
- npm or yarn

## Installation

### 1. Clone and Setup

```bash
cd /path/to/virtual-ssh-prompt
```

### 2. Database Setup

```bash
# Create database
sudo -u postgres createdb ssh_prompt

# Create user (optional)
sudo -u postgres psql -c "CREATE USER ssh_prompt_user WITH PASSWORD 'your_password';"
sudo -u postgres psql -c "GRANT ALL PRIVILEGES ON DATABASE ssh_prompt TO ssh_prompt_user;"

# Run migrations
cd server
npm install
npm run migrate
```

### 3. Server Configuration

Create `/server/.env`:

```env
# Database
DATABASE_URL=postgresql://ssh_prompt_user:your_password@localhost:5432/ssh_prompt

# Session
SESSION_SECRET=your-super-secure-session-secret-min-32-chars

# Encryption (for storing SSH credentials)
ENCRYPTION_KEY=your-32-char-encryption-key-here

# Server
PORT=5000
NODE_ENV=production
```

Generate secrets:
```bash
# Generate SESSION_SECRET
openssl rand -base64 32

# Generate ENCRYPTION_KEY (must be exactly 32 characters)
openssl rand -hex 16
```

### 4. Create Admin User

```bash
cd server
npm run seed
# This creates: admin@example.com / admin123
```

### 5. Install Dependencies

```bash
# Server
cd server
npm install

# Client
cd ../client
npm install
```

### 6. Build Client

```bash
cd client
npm run build
```

### 7. Start Server

Development:
```bash
cd server
npm run dev
```

Production:
```bash
cd server
npm start
```

## Systemd Service (Production)

Create `/etc/systemd/system/virtual-ssh-prompt.service`:

```ini
[Unit]
Description=Virtual SSH Prompt
After=network.target postgresql.service

[Service]
Type=simple
User=www-data
WorkingDirectory=/path/to/virtual-ssh-prompt/server
ExecStart=/usr/bin/node dist/index.js
Restart=on-failure
RestartSec=10
StandardOutput=syslog
StandardError=syslog
SyslogIdentifier=virtual-ssh-prompt
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable virtual-ssh-prompt
sudo systemctl start virtual-ssh-prompt
```

## Nginx Configuration

```nginx
server {
    listen 80;
    server_name ssh.example.com;
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl http2;
    server_name ssh.example.com;

    ssl_certificate /etc/letsencrypt/live/ssh.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/ssh.example.com/privkey.pem;

    # Client app
    location / {
        root /path/to/virtual-ssh-prompt/client/dist;
        try_files $uri $uri/ /index.html;
    }

    # API
    location /api/ {
        proxy_pass http://127.0.0.1:5000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }

    # WebSocket
    location /ws/ {
        proxy_pass http://127.0.0.1:5000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_read_timeout 86400;
    }
}
```

## Usage

### Adding Servers

1. Login as admin
2. Go to Servers page
3. Click "Add Server"
4. Enter connection details (host, port, username)
5. Add SSH private key or password
6. (Optional) Configure jump host and tags

### Terminal Sessions

1. Go to Terminal page
2. Click "+" to add a new tab
3. Select a server to connect
4. Terminal opens automatically
5. Use the file manager icon to browse files

### Snippets

Create reusable command templates:

```
docker logs {{container}} --tail {{lines}}
```

Variables in `{{}}` will be prompted before execution.

### User Roles

- **Admin**: Full access to all servers, user management, server configuration
- **Operator**: Access only to assigned servers

## Security Considerations

1. **Use HTTPS**: Always deploy behind HTTPS
2. **Strong Secrets**: Use strong, random secrets for SESSION_SECRET and ENCRYPTION_KEY
3. **Firewall**: Only expose port 443, keep backend ports (5000, 5432) internal
4. **Updates**: Keep Node.js and dependencies updated
5. **Audit Logs**: Regularly review session and command logs

## API Endpoints

### Authentication
- `POST /api/auth/login` - Login
- `POST /api/auth/logout` - Logout
- `GET /api/auth/me` - Get current user
- `POST /api/auth/change-password` - Change password

### Servers
- `GET /api/servers` - List servers
- `POST /api/servers` - Create server
- `PUT /api/servers/:id` - Update server
- `DELETE /api/servers/:id` - Delete server

### Snippets
- `GET /api/snippets` - List snippets
- `POST /api/snippets` - Create snippet
- `PUT /api/snippets/:id` - Update snippet
- `DELETE /api/snippets/:id` - Delete snippet
- `POST /api/snippets/:id/expand` - Expand template

### SFTP
- `GET /api/sftp/:sessionId/list` - List directory
- `POST /api/sftp/:sessionId/mkdir` - Create directory
- `POST /api/sftp/:sessionId/rename` - Rename file/folder
- `POST /api/sftp/:sessionId/delete` - Delete file/folder
- `POST /api/sftp/:sessionId/upload` - Upload file
- `GET /api/sftp/:sessionId/download` - Download file

### Sessions
- `GET /api/sessions` - List sessions
- `GET /api/sessions/:id` - Get session with commands
- `GET /api/sessions/stats/overview` - Get statistics

### Users (Admin)
- `GET /api/users` - List users
- `POST /api/users` - Create user
- `PUT /api/users/:id` - Update user
- `DELETE /api/users/:id` - Delete user
- `PUT /api/users/:id/servers` - Update server access

## WebSocket Protocol

Connect to `/ws/terminal` for terminal sessions.

### Messages (Client -> Server)

```json
{ "type": "connect", "serverId": 1, "cols": 80, "rows": 24 }
{ "type": "input", "sessionId": "uuid", "data": "ls -la\r" }
{ "type": "resize", "sessionId": "uuid", "cols": 120, "rows": 40 }
{ "type": "disconnect", "sessionId": "uuid" }
```

### Messages (Server -> Client)

```json
{ "type": "status", "sessionId": "uuid", "data": "connected" }
{ "type": "output", "sessionId": "uuid", "data": "terminal output" }
{ "type": "error", "sessionId": "uuid", "error": "Connection failed" }
```

## License

MIT
