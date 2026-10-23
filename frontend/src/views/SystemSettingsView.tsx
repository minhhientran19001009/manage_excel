import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  FileKey2,
  Loader2,
  Mail,
  Save,
  Send,
  ShieldCheck,
  TestTube2,
  Upload,
  XCircle,
} from 'lucide-react';

import { api } from '../api';

type TestResult = { success: boolean; message: string };
type ConfigResponse = {
  admin_email: string;
  oauth_client_id: string;
  drive_root_folder_id: string;
  apps_script_url: string;
  apps_script_timeout_seconds: number;
  service_account_email: string;
  smtp_host: string;
  smtp_port: number;
  smtp_use_tls: boolean;
  smtp_email: string;
  default_from_email: string;
  has_apps_script_token: boolean;
  has_service_account: boolean;
  has_smtp_app_password: boolean;
  is_active: boolean;
  last_test_success: boolean;
  last_tested_at: string | null;
  last_test_result: Record<string, TestResult>;
  updated_at: string | null;
};

const emptyConfig: ConfigResponse = {
  admin_email: '', oauth_client_id: '',
  drive_root_folder_id: '', apps_script_url: '', apps_script_timeout_seconds: 90,
  service_account_email: '', smtp_host: 'smtp.gmail.com', smtp_port: 587,
  smtp_use_tls: true, smtp_email: '', default_from_email: '',
  has_apps_script_token: false, has_service_account: false,
  has_smtp_app_password: false, is_active: false, last_test_success: false,
  last_tested_at: null, last_test_result: {}, updated_at: null,
};

export default function SystemSettingsView() {
  const [config, setConfig] = useState<ConfigResponse>(emptyConfig);
  const [appsScriptToken, setAppsScriptToken] = useState('');
  const [serviceAccountJson, setServiceAccountJson] = useState('');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState<'save' | 'test' | 'activate' | 'email' | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const load = async () => {
    try {
      const data = await api.get('/system-settings/google/');
      setConfig(data);
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message || 'Không tải được cấu hình hệ thống.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const update = (field: keyof ConfigResponse, value: any) => {
    setConfig(previous => ({ ...previous, [field]: value }));
  };

  const save = async () => {
    setWorking('save');
    setMessage(null);
    try {
      const payload: Record<string, any> = {
        admin_email: config.admin_email,
        oauth_client_id: config.oauth_client_id,
        drive_root_folder_id: config.drive_root_folder_id,
        apps_script_url: config.apps_script_url,
        apps_script_timeout_seconds: config.apps_script_timeout_seconds,
        smtp_host: config.smtp_host,
        smtp_port: config.smtp_port,
        smtp_use_tls: config.smtp_use_tls,
        smtp_email: config.smtp_email,
        default_from_email: config.default_from_email || config.smtp_email,
      };
      if (appsScriptToken) payload.apps_script_token = appsScriptToken;
      if (serviceAccountJson) payload.service_account_json = serviceAccountJson;
      if (smtpPassword) payload.smtp_app_password = smtpPassword;

      const data = await api.put('/system-settings/google/', payload);
      setConfig(data);
      setAppsScriptToken('');
      setServiceAccountJson('');
      setSmtpPassword('');
      setMessage({ type: 'success', text: 'Đã lưu bản nháp. Hãy kiểm tra kết nối trước khi kích hoạt.' });
    } catch (error: any) {
      const details = error.data && typeof error.data === 'object'
        ? Object.values(error.data).flat().join(' ')
        : '';
      setMessage({ type: 'error', text: details || error.message || 'Không lưu được cấu hình.' });
    } finally {
      setWorking(null);
    }
  };

  const testConnection = async () => {
    setWorking('test');
    setMessage(null);
    try {
      const result = await api.post('/system-settings/google/test/');
      setConfig(previous => ({
        ...previous,
        last_test_success: result.success,
        last_test_result: result.results,
      }));
      setMessage({ type: 'success', text: 'Tất cả kết nối Google và SMTP đều hoạt động.' });
      await load();
    } catch (error: any) {
      const results = error.data?.results || {};
      setConfig(previous => ({ ...previous, last_test_success: false, last_test_result: results }));
      setMessage({ type: 'error', text: 'Có cấu hình chưa kết nối được. Xem chi tiết bên dưới.' });
    } finally {
      setWorking(null);
    }
  };

  const activate = async () => {
    setWorking('activate');
    setMessage(null);
    try {
      const data = await api.post('/system-settings/google/activate/');
      setConfig(data);
      setMessage({ type: 'success', text: 'Đã kích hoạt cấu hình Google cho toàn hệ thống.' });
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message || 'Không thể kích hoạt cấu hình.' });
    } finally {
      setWorking(null);
    }
  };

  const sendTestEmail = async () => {
    setWorking('email');
    setMessage(null);
    try {
      const result = await api.post('/system-settings/google/test-email/', { recipient: config.admin_email });
      setMessage({ type: 'success', text: result.detail });
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message || 'Không gửi được email thử.' });
    } finally {
      setWorking(null);
    }
  };

  const handleServiceAccountFile = async (file?: File) => {
    if (!file) return;
    try {
      const text = await file.text();
      JSON.parse(text);
      setServiceAccountJson(text);
      setMessage({ type: 'success', text: `Đã chọn tệp ${file.name}. Bấm Lưu bản nháp để ghi nhận.` });
    } catch {
      setServiceAccountJson('');
      setMessage({ type: 'error', text: 'Tệp được chọn không phải JSON hợp lệ.' });
    }
  };

  if (loading) {
    return <div className="system-settings-loading"><Loader2 className="animate-spin" size={30} /> Đang tải cấu hình...</div>;
  }

  const busy = working !== null;

  return (
    <div className="system-settings-page">
      <div className="system-settings-heading">
        <div>
          <h2>Cấu hình hệ thống</h2>
          <p>Quản lý Google OAuth, Drive, Apps Script và email của hệ thống.</p>
        </div>
      </div>

      {message && <div className={`settings-message ${message.type}`}>{message.text}</div>}

      <section className="settings-section">
        <div className="settings-section-title"><ShieldCheck size={20} /><div><h3>Tài khoản Google vận hành</h3><p>Gmail này quản lý Drive, Apps Script và gửi thông báo; không thay đổi tài khoản đăng nhập admin.</p></div></div>
        <div className="settings-grid">
          <label><span>Gmail quản lý Google</span><input value={config.admin_email} onChange={e => update('admin_email', e.target.value)} placeholder="google.manager@gmail.com" /></label>
          <label><span>Google OAuth Client ID</span><input value={config.oauth_client_id} onChange={e => update('oauth_client_id', e.target.value)} placeholder="...apps.googleusercontent.com" /></label>
        </div>
      </section>

      <section className="settings-section">
        <div className="settings-section-title"><Cloud size={20} /><div><h3>Google Drive, Sheets và Apps Script</h3><p>Cấu hình tài khoản tự động tạo và quản lý file báo cáo.</p></div></div>
        <div className="settings-grid">
          <label className="wide"><span>Link hoặc ID thư mục Drive gốc</span><input value={config.drive_root_folder_id} onChange={e => update('drive_root_folder_id', e.target.value)} placeholder="https://drive.google.com/drive/folders/..." /></label>
          <label className="wide"><span>Apps Script Web App URL</span><input value={config.apps_script_url} onChange={e => update('apps_script_url', e.target.value)} placeholder="https://script.google.com/macros/s/.../exec" /></label>
          <label><span>Apps Script token {config.has_apps_script_token && <em>Đã lưu</em>}</span><input type="password" value={appsScriptToken} onChange={e => setAppsScriptToken(e.target.value)} placeholder={config.has_apps_script_token ? 'Để trống để giữ nguyên' : 'Nhập token'} /></label>
          <label><span>Timeout Apps Script (giây)</span><input type="number" min={10} max={300} value={config.apps_script_timeout_seconds} onChange={e => update('apps_script_timeout_seconds', Number(e.target.value))} /></label>
          <label className="wide"><span>Service Account JSON {config.has_service_account && <em>Đã lưu · {config.service_account_email}</em>}</span><span className="settings-file-input"><Upload size={17} /><input type="file" accept="application/json,.json" onChange={e => void handleServiceAccountFile(e.target.files?.[0])} /><b>{serviceAccountJson ? 'Đã chọn tệp mới' : 'Chọn tệp JSON'}</b></span></label>
        </div>
      </section>

      <section className="settings-section">
        <div className="settings-section-title"><Mail size={20} /><div><h3>Email thông báo</h3><p>Sử dụng Gmail App Password, không dùng mật khẩu Gmail thông thường.</p></div></div>
        <div className="settings-grid">
          <label><span>SMTP host</span><input value={config.smtp_host} onChange={e => update('smtp_host', e.target.value)} /></label>
          <label><span>SMTP port</span><input type="number" value={config.smtp_port} onChange={e => update('smtp_port', Number(e.target.value))} /></label>
          <label><span>Gmail gửi thông báo</span><input value={config.smtp_email} onChange={e => update('smtp_email', e.target.value)} placeholder="admin@gmail.com" /></label>
          <label><span>Gmail App Password {config.has_smtp_app_password && <em>Đã lưu</em>}</span><input type="password" value={smtpPassword} onChange={e => setSmtpPassword(e.target.value)} placeholder={config.has_smtp_app_password ? 'Để trống để giữ nguyên' : 'Nhập App Password'} /></label>
          <label className="wide"><span>Email hiển thị người gửi</span><input value={config.default_from_email} onChange={e => update('default_from_email', e.target.value)} placeholder={config.smtp_email || 'admin@gmail.com'} /></label>
        </div>
      </section>

      {Object.keys(config.last_test_result || {}).length > 0 && (
        <section className="settings-test-results">
          {Object.entries(config.last_test_result).map(([key, result]) => (
            <div key={key} className={result.success ? 'ok' : 'failed'}>
              {result.success ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
              <span><strong>{key === 'oauth' ? 'OAuth' : key === 'drive' ? 'Drive/Sheets' : key === 'apps_script' ? 'Apps Script' : 'SMTP'}</strong>{result.message}</span>
            </div>
          ))}
        </section>
      )}

      <div className="settings-actions">
        <button className="btn btn-secondary" onClick={sendTestEmail} disabled={busy || !config.has_smtp_app_password}><Send size={17} />{working === 'email' ? 'Đang gửi...' : 'Gửi email thử'}</button>
        <button className="btn btn-secondary" onClick={testConnection} disabled={busy || !config.has_service_account}><TestTube2 size={17} />{working === 'test' ? 'Đang kiểm tra...' : 'Kiểm tra kết nối'}</button>
        <button className="btn btn-secondary" onClick={activate} disabled={busy || !config.last_test_success || config.is_active}><CheckCircle2 size={17} />{working === 'activate' ? 'Đang kích hoạt...' : 'Kích hoạt'}</button>
        <button className="btn btn-primary" onClick={save} disabled={busy}><Save size={17} />{working === 'save' ? 'Đang lưu...' : 'Lưu bản nháp'}</button>
      </div>
      <div className="settings-security-note"><FileKey2 size={17} />Token, App Password và Service Account JSON được mã hóa; hệ thống không hiển thị lại sau khi lưu.</div>
      <div className="settings-security-note">Tài khoản quản trị hệ thống vẫn đăng nhập riêng bằng admin@gmail.com.</div>
    </div>
  );
}
