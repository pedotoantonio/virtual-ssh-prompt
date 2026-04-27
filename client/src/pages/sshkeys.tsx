/**
 * SSH Keys Management Page
 * Generate, import, and manage SSH keys
 */

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { sshkeysApi, SSHKeyData, SSHKeyGenerateData } from '@/lib/api';
import toast from 'react-hot-toast';
import {
  Key,
  Plus,
  Trash2,
  Download,
  Copy,
  Upload,
  Shield,
  Clock,
  X,
  Eye,
  EyeOff,
  RefreshCw,
  FileKey,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

export default function SSHKeysPage() {
  const queryClient = useQueryClient();
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [selectedKey, setSelectedKey] = useState<SSHKeyData | null>(null);
  const [generatedPrivateKey, setGeneratedPrivateKey] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['sshkeys'],
    queryFn: () => sshkeysApi.list(),
  });

  const keys = data?.keys || [];

  const deleteMutation = useMutation({
    mutationFn: sshkeysApi.delete,
    onSuccess: () => {
      toast.success('Key deleted');
      queryClient.invalidateQueries({ queryKey: ['sshkeys'] });
    },
    onError: (error: any) => {
      toast.error(error.message || 'Failed to delete key');
    },
  });

  const handleDelete = (key: SSHKeyData) => {
    if (confirm(`Delete SSH key "${key.name}"?`)) {
      deleteMutation.mutate(key.id);
    }
  };

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copied to clipboard`);
  };

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-gray-700">
        <div className="flex items-center gap-3">
          <Key className="w-6 h-6 text-cyan-400" />
          <h1 className="text-xl font-semibold text-white">SSH Keys</h1>
          <span className="px-2 py-0.5 text-xs bg-gray-700 text-gray-300 rounded-full">
            {keys.length} keys
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowImportModal(true)}
            className="flex items-center gap-2 px-3 py-2 text-sm text-gray-300 bg-gray-700 hover:bg-gray-600 rounded-lg transition-colors"
          >
            <Upload className="w-4 h-4" />
            Import Key
          </button>
          <button
            onClick={() => setShowGenerateModal(true)}
            className="flex items-center gap-2 px-4 py-2 text-sm text-white bg-cyan-600 hover:bg-cyan-500 rounded-lg transition-colors"
          >
            <Plus className="w-4 h-4" />
            Generate Key
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-6">
        {isLoading ? (
          <div className="flex items-center justify-center h-64">
            <RefreshCw className="w-8 h-8 text-cyan-500 animate-spin" />
          </div>
        ) : keys.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64 text-center">
            <div className="w-16 h-16 bg-cyan-600/20 rounded-2xl flex items-center justify-center mb-4">
              <Key className="w-8 h-8 text-cyan-400" />
            </div>
            <h3 className="text-lg font-medium text-white mb-2">No SSH Keys</h3>
            <p className="text-gray-400 mb-4 max-w-md">
              Generate a new SSH key pair or import an existing private key to get started.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setShowImportModal(true)}
                className="px-4 py-2 text-gray-300 bg-gray-700 hover:bg-gray-600 rounded-lg transition-colors"
              >
                Import Key
              </button>
              <button
                onClick={() => setShowGenerateModal(true)}
                className="px-4 py-2 text-white bg-cyan-600 hover:bg-cyan-500 rounded-lg transition-colors"
              >
                Generate Key
              </button>
            </div>
          </div>
        ) : (
          <div className="grid gap-4">
            {keys.map((key) => (
              <KeyCard
                key={key.id}
                sshKey={key}
                onDelete={() => handleDelete(key)}
                onCopy={copyToClipboard}
                onView={() => setSelectedKey(key)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Generate Modal */}
      {showGenerateModal && (
        <GenerateKeyModal
          onClose={() => {
            setShowGenerateModal(false);
            setGeneratedPrivateKey(null);
          }}
          onGenerated={(privateKey) => {
            setGeneratedPrivateKey(privateKey);
            queryClient.invalidateQueries({ queryKey: ['sshkeys'] });
          }}
          generatedPrivateKey={generatedPrivateKey}
        />
      )}

      {/* Import Modal */}
      {showImportModal && (
        <ImportKeyModal
          onClose={() => setShowImportModal(false)}
          onImported={() => {
            setShowImportModal(false);
            queryClient.invalidateQueries({ queryKey: ['sshkeys'] });
          }}
        />
      )}

      {/* Key Details Modal */}
      {selectedKey && (
        <KeyDetailsModal
          sshKey={selectedKey}
          onClose={() => setSelectedKey(null)}
          onCopy={copyToClipboard}
        />
      )}
    </div>
  );
}

// Key Card Component
interface KeyCardProps {
  sshKey: SSHKeyData;
  onDelete: () => void;
  onCopy: (text: string, label: string) => void;
  onView: () => void;
}

function KeyCard({ sshKey, onDelete, onCopy, onView }: KeyCardProps) {
  const isExpired = sshKey.expires_at && new Date(sshKey.expires_at) < new Date();

  return (
    <div className="bg-gray-800 rounded-lg border border-gray-700 p-4 hover:border-gray-600 transition-colors">
      <div className="flex items-start justify-between">
        <div className="flex items-start gap-3">
          <div className="p-2 bg-cyan-500/20 rounded-lg">
            <FileKey className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-medium text-white">{sshKey.name}</h3>
              <span className={`px-2 py-0.5 text-xs rounded-full uppercase ${
                sshKey.key_type === 'ed25519' ? 'bg-green-500/20 text-green-400' :
                sshKey.key_type === 'ecdsa' ? 'bg-blue-500/20 text-blue-400' :
                'bg-purple-500/20 text-purple-400'
              }`}>
                {sshKey.key_type}
                {sshKey.key_bits && ` ${sshKey.key_bits}`}
              </span>
              {sshKey.has_passphrase && (
                <span className="px-2 py-0.5 text-xs bg-yellow-500/20 text-yellow-400 rounded-full flex items-center gap-1">
                  <Shield className="w-3 h-3" />
                  Encrypted
                </span>
              )}
              {isExpired && (
                <span className="px-2 py-0.5 text-xs bg-red-500/20 text-red-400 rounded-full flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  Expired
                </span>
              )}
            </div>
            {sshKey.description && (
              <p className="text-sm text-gray-400 mt-1">{sshKey.description}</p>
            )}
            <div className="flex items-center gap-3 mt-2 text-xs text-gray-500">
              <span className="flex items-center gap-1">
                <Key className="w-3 h-3" />
                {sshKey.fingerprint_sha256.substring(0, 30)}...
              </span>
              <span className="flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {new Date(sshKey.created_at).toLocaleDateString()}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => onCopy(sshKey.public_key, 'Public key')}
            className="p-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded transition-colors"
            title="Copy Public Key"
          >
            <Copy className="w-4 h-4" />
          </button>
          <button
            onClick={onView}
            className="p-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded transition-colors"
            title="View Details"
          >
            <Eye className="w-4 h-4" />
          </button>
          <a
            href={sshkeysApi.downloadUrl(sshKey.id)}
            className="p-2 text-gray-400 hover:text-cyan-400 hover:bg-gray-700 rounded transition-colors"
            title="Download Private Key"
          >
            <Download className="w-4 h-4" />
          </a>
          <button
            onClick={onDelete}
            className="p-2 text-gray-400 hover:text-red-400 hover:bg-gray-700 rounded transition-colors"
            title="Delete"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

// Generate Key Modal
interface GenerateKeyModalProps {
  onClose: () => void;
  onGenerated: (privateKey: string) => void;
  generatedPrivateKey: string | null;
}

function GenerateKeyModal({ onClose, onGenerated, generatedPrivateKey }: GenerateKeyModalProps) {
  const [formData, setFormData] = useState<SSHKeyGenerateData>({
    name: '',
    description: '',
    keyType: 'ed25519',
    keyBits: 4096,
    passphrase: '',
    comment: '',
  });
  const [showPassphrase, setShowPassphrase] = useState(false);

  const generateMutation = useMutation({
    mutationFn: sshkeysApi.generate,
    onSuccess: (data) => {
      toast.success('Key generated successfully');
      onGenerated(data.privateKey);
    },
    onError: (error: any) => {
      toast.error(error.message || 'Failed to generate key');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name) {
      toast.error('Key name is required');
      return;
    }
    generateMutation.mutate(formData);
  };

  const copyPrivateKey = () => {
    if (generatedPrivateKey) {
      navigator.clipboard.writeText(generatedPrivateKey);
      toast.success('Private key copied to clipboard');
    }
  };

  const downloadPrivateKey = () => {
    if (generatedPrivateKey) {
      const blob = new Blob([generatedPrivateKey], { type: 'application/x-pem-file' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${formData.name || 'id'}_${formData.keyType}.pem`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
  };

  if (generatedPrivateKey) {
    return (
      <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
        <div className="bg-gray-800 rounded-lg w-full max-w-2xl mx-4 border border-gray-700">
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-700">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-green-400" />
              <h2 className="text-lg font-semibold text-white">Key Generated Successfully</h2>
            </div>
            <button onClick={onClose} className="p-1 text-gray-400 hover:text-white">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-6">
            <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-lg p-4 mb-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-yellow-500 flex-shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-medium text-yellow-400">Save Your Private Key</h4>
                  <p className="text-sm text-yellow-300/80 mt-1">
                    This is the only time you will see your private key. Copy or download it now and store it securely.
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-gray-900 rounded-lg p-4 font-mono text-xs text-gray-300 overflow-x-auto max-h-64 overflow-y-auto">
              <pre>{generatedPrivateKey}</pre>
            </div>

            <div className="flex justify-end gap-2 mt-4">
              <button
                onClick={copyPrivateKey}
                className="flex items-center gap-2 px-4 py-2 text-gray-300 bg-gray-700 hover:bg-gray-600 rounded-lg"
              >
                <Copy className="w-4 h-4" />
                Copy
              </button>
              <button
                onClick={downloadPrivateKey}
                className="flex items-center gap-2 px-4 py-2 text-white bg-cyan-600 hover:bg-cyan-500 rounded-lg"
              >
                <Download className="w-4 h-4" />
                Download
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-gray-800 rounded-lg w-full max-w-md mx-4 border border-gray-700">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-700">
          <h2 className="text-lg font-semibold text-white">Generate SSH Key</h2>
          <button onClick={onClose} className="p-1 text-gray-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Name *</label>
            <input
              type="text"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="My SSH Key"
              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Description</label>
            <input
              type="text"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Optional description"
              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Key Type</label>
            <select
              value={formData.keyType}
              onChange={(e) => setFormData({ ...formData, keyType: e.target.value as any })}
              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-cyan-500"
            >
              <option value="ed25519">ED25519 (Recommended)</option>
              <option value="ecdsa">ECDSA (P-256)</option>
              <option value="rsa">RSA</option>
            </select>
          </div>

          {formData.keyType === 'rsa' && (
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">Key Size</label>
              <select
                value={formData.keyBits}
                onChange={(e) => setFormData({ ...formData, keyBits: parseInt(e.target.value) })}
                className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="2048">2048 bits</option>
                <option value="4096">4096 bits (Recommended)</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Passphrase (Optional)</label>
            <div className="relative">
              <input
                type={showPassphrase ? 'text' : 'password'}
                value={formData.passphrase}
                onChange={(e) => setFormData({ ...formData, passphrase: e.target.value })}
                placeholder="Leave empty for no passphrase"
                className="w-full px-3 py-2 pr-10 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:border-cyan-500"
              />
              <button
                type="button"
                onClick={() => setShowPassphrase(!showPassphrase)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white"
              >
                {showPassphrase ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Comment</label>
            <input
              type="text"
              value={formData.comment}
              onChange={(e) => setFormData({ ...formData, comment: e.target.value })}
              placeholder="user@hostname"
              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="flex justify-end gap-2 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-gray-300 bg-gray-700 hover:bg-gray-600 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={generateMutation.isPending}
              className="flex items-center gap-2 px-4 py-2 text-white bg-cyan-600 hover:bg-cyan-500 rounded-lg disabled:opacity-50"
            >
              {generateMutation.isPending && <RefreshCw className="w-4 h-4 animate-spin" />}
              Generate Key
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// Import Key Modal
interface ImportKeyModalProps {
  onClose: () => void;
  onImported: () => void;
}

function ImportKeyModal({ onClose, onImported }: ImportKeyModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [privateKey, setPrivateKey] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);

  const importMutation = useMutation({
    mutationFn: sshkeysApi.import,
    onSuccess: () => {
      toast.success('Key imported successfully');
      onImported();
    },
    onError: (error: any) => {
      toast.error(error.message || 'Failed to import key');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !privateKey) {
      toast.error('Name and private key are required');
      return;
    }
    importMutation.mutate({ name, description, privateKey, passphrase });
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-gray-800 rounded-lg w-full max-w-lg mx-4 border border-gray-700">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-700">
          <h2 className="text-lg font-semibold text-white">Import SSH Key</h2>
          <button onClick={onClose} className="p-1 text-gray-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Name *</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="My Imported Key"
              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description"
              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Private Key *</label>
            <textarea
              value={privateKey}
              onChange={(e) => setPrivateKey(e.target.value)}
              placeholder="-----BEGIN OPENSSH PRIVATE KEY-----&#10;...&#10;-----END OPENSSH PRIVATE KEY-----"
              rows={8}
              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:border-cyan-500 font-mono text-xs"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Passphrase (if encrypted)</label>
            <div className="relative">
              <input
                type={showPassphrase ? 'text' : 'password'}
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Leave empty if no passphrase"
                className="w-full px-3 py-2 pr-10 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:border-cyan-500"
              />
              <button
                type="button"
                onClick={() => setShowPassphrase(!showPassphrase)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white"
              >
                {showPassphrase ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-gray-300 bg-gray-700 hover:bg-gray-600 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={importMutation.isPending}
              className="flex items-center gap-2 px-4 py-2 text-white bg-cyan-600 hover:bg-cyan-500 rounded-lg disabled:opacity-50"
            >
              {importMutation.isPending && <RefreshCw className="w-4 h-4 animate-spin" />}
              Import Key
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// Key Details Modal
interface KeyDetailsModalProps {
  sshKey: SSHKeyData;
  onClose: () => void;
  onCopy: (text: string, label: string) => void;
}

function KeyDetailsModal({ sshKey, onClose, onCopy }: KeyDetailsModalProps) {
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-gray-800 rounded-lg w-full max-w-2xl mx-4 border border-gray-700">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-700">
          <h2 className="text-lg font-semibold text-white">{sshKey.name}</h2>
          <button onClick={onClose} className="p-1 text-gray-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-400 mb-1">Key Type</label>
              <div className="text-white">{sshKey.key_type.toUpperCase()} {sshKey.key_bits && `(${sshKey.key_bits} bits)`}</div>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-400 mb-1">Created</label>
              <div className="text-white">{new Date(sshKey.created_at).toLocaleString()}</div>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-400 mb-1">Passphrase Protected</label>
              <div className="text-white">{sshKey.has_passphrase ? 'Yes' : 'No'}</div>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-400 mb-1">Expires</label>
              <div className="text-white">{sshKey.expires_at ? new Date(sshKey.expires_at).toLocaleString() : 'Never'}</div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-400 mb-1">Fingerprint (SHA256)</label>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-sm text-cyan-400 bg-gray-900 px-3 py-2 rounded font-mono break-all">
                {sshKey.fingerprint_sha256}
              </code>
              <button
                onClick={() => onCopy(sshKey.fingerprint_sha256, 'Fingerprint')}
                className="p-2 text-gray-400 hover:text-white"
              >
                <Copy className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-400 mb-1">Public Key</label>
            <div className="flex items-start gap-2">
              <code className="flex-1 text-xs text-gray-300 bg-gray-900 px-3 py-2 rounded font-mono break-all max-h-32 overflow-y-auto">
                {sshKey.public_key}
              </code>
              <button
                onClick={() => onCopy(sshKey.public_key, 'Public key')}
                className="p-2 text-gray-400 hover:text-white flex-shrink-0"
              >
                <Copy className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-4">
            <a
              href={sshkeysApi.downloadUrl(sshKey.id)}
              className="flex items-center gap-2 px-4 py-2 text-white bg-cyan-600 hover:bg-cyan-500 rounded-lg"
            >
              <Download className="w-4 h-4" />
              Download Private Key
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
