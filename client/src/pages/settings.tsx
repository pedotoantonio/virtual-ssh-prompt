/**
 * Settings Page
 */

import { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { authApi } from '@/lib/api';
import toast from 'react-hot-toast';
import {
  Key,
  User,
  Shield,
  Eye,
  EyeOff,
  Lock,
  CheckCircle,
  Smartphone,
  AlertTriangle,
  RefreshCw,
  X,
} from 'lucide-react';

export default function SettingsPage() {
  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold text-white">Settings</h2>
        <p className="text-gray-400 mt-1">
          Manage your account settings
        </p>
      </div>

      {/* Profile Section */}
      <ProfileSection />

      {/* Two-Factor Authentication */}
      <TwoFactorSection />

      {/* Change Password Section */}
      <ChangePasswordSection />
    </div>
  );
}

function ProfileSection() {
  const { user } = useAuth();

  return (
    <div className="bg-gray-800 rounded-xl border border-gray-700 p-6">
      <div className="flex items-center gap-3 mb-6">
        <div className="p-2 bg-cyan-500/10 rounded-lg">
          <User className="w-5 h-5 text-cyan-400" />
        </div>
        <h3 className="text-lg font-semibold text-white">Profile</h3>
      </div>

      <div className="space-y-4">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 bg-cyan-600 rounded-full flex items-center justify-center">
            <span className="text-2xl text-white font-medium">
              {user?.email?.charAt(0).toUpperCase()}
            </span>
          </div>
          <div>
            <p className="text-white font-medium">{user?.email}</p>
            <div className="flex items-center gap-1.5 mt-1">
              {user?.role === 'admin' ? (
                <>
                  <Shield className="w-4 h-4 text-purple-400" />
                  <span className="text-sm text-purple-400">Administrator</span>
                </>
              ) : (
                <>
                  <User className="w-4 h-4 text-cyan-400" />
                  <span className="text-sm text-cyan-400">Operator</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-gray-700">
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <span className="text-gray-400">Email</span>
              <p className="text-white mt-1">{user?.email}</p>
            </div>
            <div>
              <span className="text-gray-400">Account Created</span>
              <p className="text-white mt-1">
                {user?.created_at
                  ? new Date(user.created_at).toLocaleDateString()
                  : '-'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function TwoFactorSection() {
  const [mfaStatus, setMfaStatus] = useState<{ enabled: boolean; type: string | null } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [showSetup, setShowSetup] = useState(false);
  const [showDisable, setShowDisable] = useState(false);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [manualKey, setManualKey] = useState<string | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Fetch MFA status
  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const response = await authApi.me();
        setMfaStatus(response.mfa || { enabled: false, type: null });
      } catch (error) {
        console.error('Failed to fetch MFA status:', error);
      } finally {
        setIsLoading(false);
      }
    };
    fetchStatus();
  }, []);

  // Start TOTP setup
  const handleStartSetup = async () => {
    setIsSubmitting(true);
    try {
      const response = await authApi.setupTotp();
      setQrCode(response.qrCode);
      setManualKey(response.manualEntryKey);
      setShowSetup(true);
    } catch (error: any) {
      toast.error(error.message || 'Failed to start setup');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Verify and enable TOTP
  const handleVerifySetup = async () => {
    if (!verifyCode || verifyCode.length !== 6) {
      toast.error('Please enter a 6-digit code');
      return;
    }

    setIsSubmitting(true);
    try {
      await authApi.verifyTotp(verifyCode);
      toast.success('Two-factor authentication enabled!');
      setMfaStatus({ enabled: true, type: 'totp' });
      setShowSetup(false);
      setQrCode(null);
      setManualKey(null);
      setVerifyCode('');
    } catch (error: any) {
      toast.error(error.message || 'Invalid code. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Disable TOTP
  const handleDisable = async () => {
    if (!verifyCode || verifyCode.length !== 6) {
      toast.error('Please enter a 6-digit code');
      return;
    }

    setIsSubmitting(true);
    try {
      await authApi.disableTotp(verifyCode);
      toast.success('Two-factor authentication disabled');
      setMfaStatus({ enabled: false, type: null });
      setShowDisable(false);
      setVerifyCode('');
    } catch (error: any) {
      toast.error(error.message || 'Invalid code');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="bg-gray-800 rounded-xl border border-gray-700 p-6">
        <div className="flex items-center justify-center py-4">
          <RefreshCw className="w-6 h-6 text-cyan-400 animate-spin" />
        </div>
      </div>
    );
  }

  return (
    <div className="bg-gray-800 rounded-xl border border-gray-700 p-6">
      <div className="flex items-center gap-3 mb-6">
        <div className="p-2 bg-cyan-500/10 rounded-lg">
          <Shield className="w-5 h-5 text-cyan-400" />
        </div>
        <div>
          <h3 className="text-lg font-semibold text-white">Two-Factor Authentication</h3>
          <p className="text-sm text-gray-400">Add an extra layer of security to your account</p>
        </div>
      </div>

      {/* Status */}
      <div className="flex items-center justify-between p-4 bg-gray-900 rounded-lg">
        <div className="flex items-center gap-3">
          <Smartphone className="w-5 h-5 text-gray-400" />
          <div>
            <p className="text-white font-medium">Authenticator App</p>
            <p className="text-sm text-gray-400">
              {mfaStatus?.enabled && mfaStatus.type === 'totp'
                ? 'Enabled - Use Google Authenticator or similar app'
                : 'Not configured'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {mfaStatus?.enabled && mfaStatus.type === 'totp' ? (
            <>
              <span className="px-2 py-1 text-xs bg-green-500/20 text-green-400 rounded-full">Enabled</span>
              <button
                onClick={() => setShowDisable(true)}
                className="px-3 py-1.5 text-sm text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
              >
                Disable
              </button>
            </>
          ) : (
            <button
              onClick={handleStartSetup}
              disabled={isSubmitting}
              className="flex items-center gap-2 px-4 py-2 text-sm text-white bg-cyan-600 hover:bg-cyan-500 rounded-lg transition-colors disabled:opacity-50"
            >
              {isSubmitting && <RefreshCw className="w-4 h-4 animate-spin" />}
              Enable
            </button>
          )}
        </div>
      </div>

      {/* Setup Modal */}
      {showSetup && qrCode && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-lg w-full max-w-md mx-4 border border-gray-700">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-700">
              <h3 className="text-lg font-semibold text-white">Set Up Authenticator</h3>
              <button
                onClick={() => { setShowSetup(false); setQrCode(null); setManualKey(null); setVerifyCode(''); }}
                className="p-1 text-gray-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              {/* Step 1 */}
              <div>
                <div className="flex items-center gap-2 text-sm font-medium text-white mb-3">
                  <span className="w-6 h-6 bg-cyan-600 rounded-full flex items-center justify-center text-xs">1</span>
                  Scan QR Code
                </div>
                <div className="flex justify-center p-4 bg-white rounded-lg">
                  <img src={qrCode} alt="TOTP QR Code" className="w-48 h-48" />
                </div>
                <p className="mt-3 text-xs text-gray-400 text-center">
                  Scan this code with Google Authenticator, Authy, or any TOTP app
                </p>
              </div>

              {/* Manual Entry */}
              <div>
                <p className="text-xs text-gray-400 mb-2">Or enter this code manually:</p>
                <div className="p-3 bg-gray-900 rounded-lg font-mono text-sm text-cyan-400 text-center tracking-wider">
                  {manualKey}
                </div>
              </div>

              {/* Step 2 */}
              <div>
                <div className="flex items-center gap-2 text-sm font-medium text-white mb-3">
                  <span className="w-6 h-6 bg-cyan-600 rounded-full flex items-center justify-center text-xs">2</span>
                  Enter Verification Code
                </div>
                <input
                  type="text"
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  maxLength={6}
                  className="w-full px-4 py-3 bg-gray-900 border border-gray-600 rounded-lg text-white text-center text-2xl tracking-[0.5em] font-mono placeholder-gray-600 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <button
                onClick={handleVerifySetup}
                disabled={isSubmitting || verifyCode.length !== 6}
                className="w-full flex items-center justify-center gap-2 px-4 py-3 text-white bg-cyan-600 hover:bg-cyan-500 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmitting && <RefreshCw className="w-4 h-4 animate-spin" />}
                Verify and Enable
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Disable Modal */}
      {showDisable && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-lg w-full max-w-md mx-4 border border-gray-700">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-700">
              <h3 className="text-lg font-semibold text-white">Disable Two-Factor Authentication</h3>
              <button
                onClick={() => { setShowDisable(false); setVerifyCode(''); }}
                className="p-1 text-gray-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="p-4 bg-yellow-500/10 border border-yellow-500/30 rounded-lg flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-yellow-500 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm text-yellow-300">
                    Disabling two-factor authentication will make your account less secure.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  Enter code from your authenticator app
                </label>
                <input
                  type="text"
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  maxLength={6}
                  className="w-full px-4 py-3 bg-gray-900 border border-gray-600 rounded-lg text-white text-center text-2xl tracking-[0.5em] font-mono placeholder-gray-600 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => { setShowDisable(false); setVerifyCode(''); }}
                  className="flex-1 px-4 py-2 text-gray-300 bg-gray-700 hover:bg-gray-600 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleDisable}
                  disabled={isSubmitting || verifyCode.length !== 6}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2 text-white bg-red-600 hover:bg-red-500 rounded-lg transition-colors disabled:opacity-50"
                >
                  {isSubmitting && <RefreshCw className="w-4 h-4 animate-spin" />}
                  Disable
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ChangePasswordSection() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccess(false);

    if (newPassword !== confirmPassword) {
      toast.error('New passwords do not match');
      return;
    }

    if (newPassword.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }

    setIsLoading(true);

    try {
      await authApi.changePassword(currentPassword, newPassword);
      toast.success('Password changed successfully');
      setSuccess(true);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (error: any) {
      toast.error(error.message || 'Failed to change password');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="bg-gray-800 rounded-xl border border-gray-700 p-6">
      <div className="flex items-center gap-3 mb-6">
        <div className="p-2 bg-cyan-500/10 rounded-lg">
          <Key className="w-5 h-5 text-cyan-400" />
        </div>
        <h3 className="text-lg font-semibold text-white">Change Password</h3>
      </div>

      {success && (
        <div className="mb-4 p-3 bg-green-500/10 border border-green-500/30 rounded-lg flex items-center gap-2 text-green-400">
          <CheckCircle className="w-5 h-5" />
          <span>Password changed successfully</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Current Password */}
        <div>
          <label className="block text-sm font-medium text-gray-300 mb-1.5">
            Current Password
          </label>
          <div className="relative">
            <input
              type={showPasswords ? 'text' : 'password'}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
              className="w-full px-3 py-2 pr-10 bg-gray-900 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              placeholder="Enter current password"
            />
            <Lock className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
          </div>
        </div>

        {/* New Password */}
        <div>
          <label className="block text-sm font-medium text-gray-300 mb-1.5">
            New Password
          </label>
          <div className="relative">
            <input
              type={showPasswords ? 'text' : 'password'}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              minLength={8}
              className="w-full px-3 py-2 pr-10 bg-gray-900 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              placeholder="Enter new password"
            />
            <button
              type="button"
              onClick={() => setShowPasswords(!showPasswords)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-300"
            >
              {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <p className="mt-1 text-xs text-gray-500">
            Minimum 8 characters
          </p>
        </div>

        {/* Confirm Password */}
        <div>
          <label className="block text-sm font-medium text-gray-300 mb-1.5">
            Confirm New Password
          </label>
          <div className="relative">
            <input
              type={showPasswords ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              className="w-full px-3 py-2 pr-10 bg-gray-900 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              placeholder="Confirm new password"
            />
            {confirmPassword && (
              <div className="absolute right-3 top-1/2 -translate-y-1/2">
                {newPassword === confirmPassword ? (
                  <CheckCircle className="w-4 h-4 text-green-400" />
                ) : (
                  <span className="text-xs text-red-400">No match</span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Submit */}
        <div className="pt-4">
          <button
            type="submit"
            disabled={isLoading || !currentPassword || !newPassword || !confirmPassword}
            className="px-4 py-2 bg-cyan-600 hover:bg-cyan-700 disabled:bg-cyan-800 disabled:cursor-not-allowed text-white rounded-lg transition-colors flex items-center gap-2"
          >
            {isLoading ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Changing...
              </>
            ) : (
              <>
                <Key className="w-4 h-4" />
                Change Password
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
