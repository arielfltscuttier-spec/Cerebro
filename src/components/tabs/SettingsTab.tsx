import React from 'react';
import { motion } from 'motion/react';
import { Bell, LogOut, Mail, Plus, Radar } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { UserProfile } from '../../types';
import { CardWrapper } from '../ui/CardWrapper';
import { Button } from '../ui/Button';

interface SettingsTabProps {
  user: User;
  userProfile: UserProfile | null;
  isRegeneratingToken: boolean;
  browserNotificationsEnabled: boolean;
  browserNotificationPermission: NotificationPermission | 'unsupported';
  onToggleBrowserNotifications: () => Promise<void>;
  onRegenerateToken: () => void;
  onLogout: () => void;
  onNotify: (message: string, variant?: 'success' | 'error' | 'info') => void;
}

export const SettingsTab: React.FC<SettingsTabProps> = ({
  user,
  userProfile,
  isRegeneratingToken,
  browserNotificationsEnabled,
  browserNotificationPermission,
  onToggleBrowserNotifications,
  onRegenerateToken,
  onLogout,
  onNotify,
}) => {
  const copyToClipboard = async (value: string, successMsg: string) => {
    try {
      await navigator.clipboard.writeText(value);
      onNotify(successMsg, 'success');
    } catch {
      onNotify('No se pudo copiar al portapapeles.', 'error');
    }
  };

  return (
    <motion.div
      key="settings"
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="space-y-6 pb-10"
    >
      <CardWrapper title="Conexiones Maestro" subtitle="Sincronización en Tiempo Real">
        <div className="space-y-6">
          {/* Webhook Radar Section */}
          <div className="p-6 bg-white/5 rounded-3xl border border-white/5 border-dashed relative overflow-hidden group">
            <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
              <Radar size={120} className="text-indigo-400" />
            </div>

            <div className="relative z-10">
              <div className="flex items-center gap-3 mb-4">
                <div className="bg-indigo-600 p-2.5 rounded-2xl shadow-lg">
                  <Radar size={20} className="text-white" />
                </div>
                <div>
                  <h4 className="font-bold text-white text-lg italic">Radar Webhook (SMS/Apps)</h4>
                  <p className="text-xs text-slate-400 font-medium">
                    Conecta Tasker o MacroDroid para sincronizar tu S25 Ultra.
                  </p>
                </div>
              </div>

              <div className="bg-slate-950 p-4 rounded-2xl border border-white/5 mb-4">
                <p className="text-[10px] text-slate-500 font-black uppercase tracking-widest mb-2">
                  Tu Webhook URL Personal
                </p>
                <div className="flex items-center gap-2">
                  <code className="text-[11px] text-indigo-300 font-mono break-all flex-1">
                    {`${window.location.origin}/api/webhook/radar`}
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard(
                        `${window.location.origin}/api/webhook/radar`,
                        'URL de Webhook copiada.'
                      )
                    }
                    className="p-2 bg-white/5 hover:bg-white/10 rounded-xl transition-all"
                  >
                    <Plus size={16} />
                  </button>
                </div>
              </div>

              <div className="bg-slate-950 p-4 rounded-2xl border border-white/5">
                <p className="text-[10px] text-slate-500 font-black uppercase tracking-widest mb-2">
                  Tu Radar Token
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-lg font-black text-white tracking-widest break-all">
                    {userProfile?.radarToken || '••••••••'}
                  </p>
                  <button
                    type="button"
                    className="text-[10px] py-1 px-3 bg-white/5 hover:bg-white/10 rounded-lg text-slate-400"
                    onClick={() =>
                      copyToClipboard(userProfile?.radarToken || '', 'Token del Radar copiado.')
                    }
                  >
                    Copiar
                  </button>
                  <button
                    type="button"
                    disabled={isRegeneratingToken}
                    className="text-[10px] py-1 px-3 bg-white/5 hover:bg-white/10 rounded-lg text-slate-400 disabled:opacity-50"
                    onClick={onRegenerateToken}
                  >
                    {isRegeneratingToken ? 'Regenerando...' : 'Regenerar token'}
                  </button>
                </div>
              </div>

              <div className="mt-6 space-y-3">
                <p className="text-xs text-slate-400 leading-relaxed font-medium">
                  1. Instala **MacroDroid** o **Tasker** en tu Android.
                  <br />
                  2. Disparador: Notificación recibida de tus apps de banco.
                  <br />
                  3. Acción: Solicitud HTTP POST al URL de arriba.
                  <br />
                  4. Body (JSON):{' '}
                  <code className="text-indigo-400">{`{"text": "[notificación]", "token": "${userProfile?.radarToken}"}`}</code>
                </p>
              </div>
            </div>
          </div>

          {/* Email Webhook Section */}
          <div className="p-6 bg-white/5 rounded-3xl border border-white/5 border-dashed relative overflow-hidden group">
            <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
              <Mail size={120} className="text-rose-400" />
            </div>

            <div className="relative z-10">
              <div className="flex items-center gap-3 mb-4">
                <div className="bg-rose-600 p-2.5 rounded-2xl shadow-lg">
                  <Mail size={20} className="text-white" />
                </div>
                <div>
                  <h4 className="font-bold text-white text-lg italic">
                    Radar de Correos (Webhook)
                  </h4>
                  <p className="text-xs text-slate-400 font-medium">
                    Reenvía tus correos de banco para detección automática.
                  </p>
                </div>
              </div>

              <div className="bg-slate-950 p-4 rounded-2xl border border-white/5 mb-4">
                <p className="text-[10px] text-slate-500 font-black uppercase tracking-widest mb-2">
                  Email Webhook URL
                </p>
                <div className="flex items-center gap-2">
                  <code className="text-[11px] text-rose-300 font-mono break-all flex-1">
                    {`${window.location.origin}/api/webhook/email`}
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard(
                        `${window.location.origin}/api/webhook/email`,
                        'URL de Email Webhook copiada.'
                      )
                    }
                    className="p-2 bg-white/5 hover:bg-white/10 rounded-xl transition-all"
                  >
                    <Plus size={16} />
                  </button>
                </div>
              </div>

              <div className="mt-6 space-y-3">
                <p className="text-xs text-slate-400 leading-relaxed font-medium shadow-none">
                  1. Usa un servicio de reenvío automático o reenvía manualmente.
                  <br />
                  2. Destino: La URL de arriba (POST).
                  <br />
                  3. JSON Body:{' '}
                  <code className="text-rose-400">{`{"subject": "[asunto]", "body": "[cuerpo]", "token": "${userProfile?.radarToken}"}`}</code>
                </p>
              </div>
            </div>
          </div>

          {/* Browser Notifications Section */}
          <div className="p-6 bg-white/5 rounded-3xl border border-white/5 group">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="bg-indigo-600 p-2.5 rounded-2xl shadow-lg">
                  <Bell size={20} className="text-white" />
                </div>
                <div>
                  <h4 className="font-bold text-white text-lg">Notificaciones del Navegador</h4>
                  <p className="text-xs text-slate-400 font-medium">
                    Recibe un aviso diario al abrir la app por cada vencimiento de hoy o mañana.
                  </p>
                  {browserNotificationPermission === 'denied' && (
                    <p className="text-[11px] text-rose-400 font-semibold mt-1">
                      El permiso está bloqueado en tu navegador. Habilítalo desde la configuración
                      del sitio.
                    </p>
                  )}
                  {browserNotificationPermission === 'unsupported' && (
                    <p className="text-[11px] text-slate-500 font-semibold mt-1">
                      Este navegador no soporta notificaciones del sistema.
                    </p>
                  )}
                </div>
              </div>
              <Button
                variant={browserNotificationsEnabled ? 'success' : 'secondary'}
                disabled={browserNotificationPermission === 'unsupported'}
                onClick={onToggleBrowserNotifications}
                icon={Bell}
                className="font-bold uppercase tracking-widest text-[10px] shrink-0"
              >
                {browserNotificationsEnabled
                  ? 'Notificaciones activas'
                  : 'Activar notificaciones del navegador'}
              </Button>
            </div>
          </div>

          {/* Gmail Sync Section (Conectar Gmail button hidden until integration exists) */}
          <div className="p-6 bg-white/5 rounded-3xl border border-white/5 group">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="bg-rose-500 p-2.5 rounded-2xl shadow-lg">
                  <Mail size={20} className="text-white" />
                </div>
                <div>
                  <h4 className="font-bold text-white text-lg">Gmail Sync</h4>
                  <p className="text-xs text-slate-400 font-medium">
                    Lectura automática de correos de BNF e Itaú (próximamente).
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </CardWrapper>

      <CardWrapper title="Perfil Maestro">
        <div className="space-y-4">
          <div className="flex items-center gap-4 p-4 bg-white/5 rounded-2xl border border-white/5">
            <img
              src={user.photoURL || ''}
              className="w-16 h-16 rounded-3xl border-2 border-indigo-500/20"
              alt="Avatar"
            />
            <div>
              <h4 className="text-xl font-black text-white">{user.displayName}</h4>
              <p className="text-sm text-slate-500">{user.email}</p>
            </div>
          </div>
          <Button
            variant="danger"
            className="w-full py-4 font-bold uppercase tracking-widest text-xs"
            onClick={onLogout}
            icon={LogOut}
          >
            Cerrar Sesión del Maestro
          </Button>
        </div>
      </CardWrapper>
    </motion.div>
  );
};
