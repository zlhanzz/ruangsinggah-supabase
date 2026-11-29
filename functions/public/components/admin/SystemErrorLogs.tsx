import React, { useState, useEffect } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  RefreshCw,
  Terminal,
  Trash2,
  Clock,
  ShieldAlert
} from 'lucide-react';
import { supabase } from '../../supabase';
import { showToast, showConfirm } from '../../utils/uiFeedback';

interface ClientErrorLog {
  id: string;
  user_id?: string | null;
  source: string;
  severity: 'warning' | 'error' | 'critical';
  message: string;
  stack_trace?: string | null;
  route?: string | null;
  user_agent?: string | null;
  metadata?: Record<string, any> | null;
  resolved: boolean;
  resolved_at?: string | null;
  created_at: string;
}

const SystemErrorLogs: React.FC = () => {
  const [logs, setLogs] = useState<ClientErrorLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterTab, setFilterTab] = useState<'unresolved' | 'resolved' | 'all'>('unresolved');
  const [tableMissing, setTableMissing] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadLogs = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('client_error_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(150);

      if (error) {
        if (/relation .* does not exist|Could not find the table/i.test(error.message || '')) {
          setTableMissing(true);
          setLogs([]);
          return;
        }
        throw error;
      }

      setTableMissing(false);
      setLogs((data as ClientErrorLog[]) || []);
    } catch (err: any) {
      console.error('Failed to load error logs:', err);
      showToast.error('Gagal memuat log error sistem.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();
  }, []);

  const handleMarkResolved = async (id: string, resolved: boolean) => {
    try {
      const { error } = await supabase
        .from('client_error_logs')
        .update({
          resolved,
          resolved_at: resolved ? new Date().toISOString() : null
        })
        .eq('id', id);

      if (error) throw error;
      setLogs(prev => prev.map(l => l.id === id ? { ...l, resolved } : l));
      showToast.success(resolved ? 'Error ditandai selesai.' : 'Error dibuka kembali.');
    } catch (err: any) {
      showToast.error('Gagal memperbarui status log: ' + (err?.message || 'Unknown'));
    }
  };

  const handleClearResolved = async () => {
    const ok = await showConfirm({
      title: 'Bersihkan Log Selesai',
      message: 'Hapus seluruh log error yang sudah berstatus Selesai?',
      confirmText: 'Hapus Log Selesai',
      variant: 'danger'
    });
    if (!ok) return;

    try {
      const { error } = await supabase
        .from('client_error_logs')
        .delete()
        .eq('resolved', true);
      if (error) throw error;
      setLogs(prev => prev.filter(l => !l.resolved));
      showToast.success('Log error yang selesai telah dibersihkan.');
    } catch (err: any) {
      showToast.error('Gagal membersihkan log: ' + (err?.message || 'Unknown'));
    }
  };

  const filteredLogs = logs.filter(l => {
    if (filterTab === 'unresolved') return !l.resolved;
    if (filterTab === 'resolved') return l.resolved;
    return true;
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black text-gray-900 uppercase tracking-tight">Log Error Sistem (Telemetry)</h2>
          <p className="text-gray-500 text-sm mt-1">Pantau error runtime browser, kegagalan Snap pembayaran, dan unhandled rejection secara terpusat.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={loadLogs}
            disabled={loading}
            className="px-4 py-2.5 bg-white border border-gray-200 hover:bg-gray-50 rounded-xl text-xs font-black uppercase tracking-wider text-gray-700 flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
          {logs.some(l => l.resolved) && (
            <button
              onClick={handleClearResolved}
              className="px-4 py-2.5 bg-red-50 hover:bg-red-100 border border-red-200 rounded-xl text-xs font-black uppercase tracking-wider text-red-700 flex items-center gap-2 cursor-pointer"
            >
              <Trash2 size={14} />
              Hapus Selesai
            </button>
          )}
        </div>
      </div>

      {tableMissing && (
        <div className="p-5 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-3">
          <ShieldAlert size={20} className="text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-900 space-y-1">
            <p className="font-black uppercase tracking-wider">Tabel Telemetri Belum Dimigrasi</p>
            <p className="font-medium leading-relaxed">
              Jalankan skrip <code className="bg-amber-100 px-1.5 py-0.5 rounded font-bold">functions/public/MIGRATION_OPERATIONAL_COMMERCIAL.sql</code> di Supabase Dashboard SQL Editor untuk mengaktifkan penyimpanan log error produksi.
            </p>
          </div>
        </div>
      )}

      <div className="bg-white/80 p-1.5 rounded-2xl border border-gray-100 flex flex-wrap gap-1 w-fit shadow-sm">
        <button
          onClick={() => setFilterTab('unresolved')}
          className={`px-5 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${filterTab === 'unresolved' ? 'bg-orange-600 text-white shadow-md' : 'text-gray-500 hover:bg-gray-100'}`}
        >
          Aktif / Belum Ditangani ({logs.filter(l => !l.resolved).length})
        </button>
        <button
          onClick={() => setFilterTab('resolved')}
          className={`px-5 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${filterTab === 'resolved' ? 'bg-orange-600 text-white shadow-md' : 'text-gray-500 hover:bg-gray-100'}`}
        >
          Selesai ({logs.filter(l => l.resolved).length})
        </button>
        <button
          onClick={() => setFilterTab('all')}
          className={`px-5 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${filterTab === 'all' ? 'bg-orange-600 text-white shadow-md' : 'text-gray-500 hover:bg-gray-100'}`}
        >
          Semua ({logs.length})
        </button>
      </div>

      {loading ? (
        <div className="py-16 text-center text-xs font-black uppercase tracking-widest text-gray-400 animate-pulse">Memuat log telemetri...</div>
      ) : filteredLogs.length === 0 ? (
        <div className="bg-white rounded-3xl border border-gray-100 p-14 text-center space-y-3 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
            <CheckCircle2 size={24} />
          </div>
          <p className="text-sm font-black text-gray-800 uppercase tracking-tight">Tidak Ada Error Terdeteksi</p>
          <p className="text-xs font-medium text-gray-400">Sistem klien berjalan bersih pada kategori filter ini.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredLogs.map((log) => (
            <div key={log.id} className="bg-white border border-gray-100 rounded-2xl p-5 shadow-sm space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    log.severity === 'critical'
                      ? 'bg-red-100 text-red-700'
                      : log.severity === 'error'
                      ? 'bg-orange-100 text-orange-700'
                      : 'bg-amber-50 text-amber-700'
                  }`}>
                    <AlertOctagon size={18} />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-black uppercase tracking-wider">
                        {log.source}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider ${
                        log.severity === 'critical' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'
                      }`}>
                        {log.severity}
                      </span>
                      {log.route && (
                        <span className="text-[11px] font-bold text-gray-500 truncate max-w-xs">{log.route}</span>
                      )}
                    </div>
                    <p className="text-sm font-bold text-gray-900 break-words">{log.message}</p>
                    <p className="text-[11px] text-gray-400 font-semibold flex items-center gap-1.5">
                      <Clock size={12} />
                      {new Date(log.created_at).toLocaleString('id-ID')}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {log.stack_trace && (
                    <button
                      onClick={() => setExpandedId(expandedId === log.id ? null : log.id)}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 cursor-pointer"
                    >
                      <Terminal size={12} />
                      {expandedId === log.id ? 'Tutup Stack' : 'Stack'}
                    </button>
                  )}
                  <button
                    onClick={() => handleMarkResolved(log.id, !log.resolved)}
                    className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider cursor-pointer ${
                      log.resolved
                        ? 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                        : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    }`}
                  >
                    {log.resolved ? 'Buka Ulang' : 'Tandai Selesai'}
                  </button>
                </div>
              </div>

              {expandedId === log.id && log.stack_trace && (
                <pre className="p-3.5 bg-slate-900 text-slate-100 rounded-xl text-[11px] font-mono overflow-x-auto leading-relaxed">
                  {log.stack_trace}
                </pre>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default SystemErrorLogs;
