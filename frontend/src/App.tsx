import React, { useState, useEffect, useCallback, createContext, useContext } from 'react';
import { 
  BrowserRouter, 
  Routes, 
  Route, 
  Navigate, 
  Link, 
  useLocation, 
  useNavigate 
} from 'react-router-dom';
import { 
  LayoutDashboard, 
  Building2, 
  Users, 
  LogOut, 
  Plus, 
  Edit2, 
  Trash2, 
  Search, 
  Filter, 
  Lock, 
  User as UserIcon, 
  Loader2, 
  AlertTriangle,
  FolderTree,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  ChevronsRight,
  ChevronsLeft,
  FileSpreadsheet,
  FileText,
  Clock,
  Bell,
  X,
  Upload,
  Download,
  FileUp,
  ShieldCheck,
  Calendar,
  AlertOctagon,
  FolderOpen,
  ExternalLink,
  RefreshCw,
  Settings
} from 'lucide-react';
import { api, BASE_URL } from './api';

import ReportsView from './views/ReportsView';
import ReportBatchDetailView from './views/ReportBatchDetailView';
import DocumentsView from './views/DocumentsView';
import PendingAssignmentsPopup from './components/PendingAssignmentsPopup';
import SystemSettingsView from './views/SystemSettingsView';
import { getBatchStatusMeta, getBatchCounts } from './utils/batchStatus';


// --- Auth Context ---
interface User {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  role: string;
  organization: number | null;
  organization_name: string | null;
  phone_number: string;
  is_active: boolean;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  googleLogin: (credential: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

// --- Auth Provider ---
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = async () => {
    try {
      const data = await api.get('/users/me/');
      setUser(data);
    } catch (err) {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Lấy CSRF token trước tiên, sau đó lấy thông tin user
    const initAuth = async () => {
      try {
        await api.get('/auth/csrf/');
        await refreshUser();
      } catch (err) {
        setUser(null);
        setLoading(false);
      }
    };
    initAuth();
  }, []);

  const login = async (username: string, password: string) => {
    setLoading(true);
    try {
      const userData = await api.post('/auth/login/', { username, password });
      setUser(userData);
      // Reset cờ popup để luôn hiển thị lại sau mỗi lần đăng nhập
      sessionStorage.removeItem('pending_popup_dismissed');
    } catch (err) {
      setUser(null);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const googleLogin = useCallback(async (credential: string) => {
    setLoading(true);
    try {
      const userData = await api.post('/auth/google/', { credential });
      setUser(userData);
      sessionStorage.removeItem('pending_popup_dismissed');
    } catch (err) {
      setUser(null);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = async () => {
    setLoading(true);
    try {
      await api.post('/auth/logout/');
      (window as any).google?.accounts?.id?.disableAutoSelect?.();
      setUser(null);
      sessionStorage.removeItem('pending_popup_dismissed');
    } catch (err) {
      console.error('Logout failed', err);
    } finally {
      setLoading(false);
    }
  };

  const value = { user, loading, login, googleLogin, logout, refreshUser };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// --- Protected Route Wrapper ---
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div style={{ display: 'flex', height: '100vh', width: '100vw', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '16px' }}>
        <Loader2 className="animate-spin" size={40} color="var(--primary)" />
        <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>Đang tải cấu hình hệ thống...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}

// --- Admin Route Wrapper ---
function AdminRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div style={{ display: 'flex', height: '100vh', width: '100vw', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '16px' }}>
        <Loader2 className="animate-spin" size={40} color="var(--primary)" />
        <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>Đang tải cấu hình hệ thống...</p>
      </div>
    );
  }

  if (!user || (user.role !== 'ADMIN' && user.role !== 'SUB_ADMIN')) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

function SuperAdminRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Loader2 className="animate-spin" size={32} />;
  if (!user || user.role !== 'ADMIN') return <Navigate to="/" replace />;
  return <>{children}</>;
}

// --- Notification type config ---
const NOTIFICATION_TYPE_CONFIG: Record<string, { icon: string; color: string }> = {
  ASSIGNMENT_CREATED: { icon: '📋', color: '#3b82f6' },
  SUBMISSION_SUBMITTED: { icon: '📤', color: '#f59e0b' },
  SUBMISSION_APPROVED: { icon: '✅', color: '#10b981' },
  REVISION_REQUIRED: { icon: '🔄', color: '#ef4444' },
  CAMPAIGN_EXPIRING: { icon: '⏰', color: '#f97316' },
  REPORT_EXPIRING: { icon: '⏰', color: '#f97316' },
};

// --- Layout component ---
function Layout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  // Notification state
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showNotifPopover, setShowNotifPopover] = useState(false);

  const fetchNotifications = async () => {
    try {
      const [notifData, countData] = await Promise.all([
        api.get('/notifications/?limit=10'),
        api.get('/notifications/unread_count/'),
      ]);
      setNotifications(notifData.results || notifData || []);
      setUnreadCount(countData.unread_count || 0);
    } catch (err) {
      // Silently fail - notifications are non-critical
    }
  };

  useEffect(() => {
    if (user) {
      fetchNotifications();
      // Poll every 30 seconds
      const interval = setInterval(fetchNotifications, 30000);
      return () => clearInterval(interval);
    }
  }, [user]);

  // Close popover on location change
  useEffect(() => {
    setShowNotifPopover(false);
  }, [location.pathname]);

  const handleMarkAllRead = async () => {
    try {
      await api.post('/notifications/mark_all_read/');
      setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
      setUnreadCount(0);
    } catch (err) {
      console.error('Failed to mark all read', err);
    }
  };

  const handleNotificationClick = async (notif: any) => {
    // Mark as read
    if (!notif.is_read) {
      try {
        await api.post(`/notifications/${notif.id}/mark_read/`);
        setNotifications(prev => prev.map(n => n.id === notif.id ? { ...n, is_read: true } : n));
        setUnreadCount(prev => Math.max(0, prev - 1));
      } catch (err) {
        console.error('Failed to mark read', err);
      }
    }
    // Navigate to link
    if (notif.link) {
      setShowNotifPopover(false);
      navigate(notif.link);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const menuItems = [
    { path: '/', label: 'Tổng quan', icon: LayoutDashboard },
    { path: '/reports', label: 'Báo cáo theo đơn vị', icon: FileSpreadsheet },
    { path: '/documents', label: 'Kho tài liệu', icon: FolderOpen },
  ];

  if (user?.role === 'ADMIN') {
    menuItems.push(
      { path: '/organizations', label: 'Đơn vị hành chính', icon: Building2 },
      { path: '/users', label: 'Cán bộ / Tài khoản', icon: Users },
      { path: '/system-settings', label: 'Cấu hình hệ thống', icon: Settings }
    );
  } else if (user?.role === 'SUB_ADMIN') {
    menuItems.push(
      { path: '/users', label: 'Cán bộ / Tài khoản', icon: Users }
    );
  }

  return (
    <div className="admin-layout">
      {/* Sidebar */}
      <aside className="sidebar">
        <div className="sidebar-brand">
          <FolderTree size={24} style={{ marginRight: '8px', color: '#38bdf8' }} />
          DANGO EXCEL
        </div>
        <ul className="sidebar-menu">
          {menuItems.map((item) => {
            const isActive = location.pathname === item.path || 
              (item.path !== '/' && location.pathname.startsWith(item.path));
            const Icon = item.icon;
            return (
              <li key={item.path} className={`sidebar-item ${isActive ? 'active' : ''}`}>
                <Link to={item.path}>
                  <Icon size={18} />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="sidebar-footer">
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: '12px', color: '#64748b' }}>Đang đăng nhập:</span>
            <span style={{ fontSize: '14px', fontWeight: 600, color: '#f8fafc', maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user?.username}
            </span>
          </div>
          <button className="btn-logout" onClick={handleLogout} title="Đăng xuất">
            <LogOut size={16} />
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="main-content">
        <header className="main-header">
          <div className="header-title">
            <h1>Hệ Thống Thu Thập Biểu Mẫu Động</h1>
          </div>
          <div className="header-user">
            {/* Notification Bell */}
            <div style={{ position: 'relative', marginRight: '16px' }}>
              <button
                onClick={() => setShowNotifPopover(!showNotifPopover)}
                style={{
                  position: 'relative', background: 'none', border: 'none',
                  cursor: 'pointer', padding: '8px', borderRadius: 'var(--radius-sm)',
                  color: 'var(--text-main)', transition: 'all 0.2s',
                  backgroundColor: showNotifPopover ? 'var(--bg-app)' : 'transparent',
                }}
                title="Thông báo"
              >
                <Bell size={20} />
                {unreadCount > 0 && (
                  <span style={{
                    position: 'absolute', top: '2px', right: '2px',
                    backgroundColor: '#ef4444', color: 'white',
                    fontSize: '10px', fontWeight: 700,
                    minWidth: '16px', height: '16px',
                    borderRadius: '8px', display: 'flex',
                    alignItems: 'center', justifyContent: 'center',
                    padding: '0 4px', lineHeight: 1,
                  }}>
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {/* Notification Popover */}
              {showNotifPopover && (
                <>
                  {/* Backdrop */}
                  <div
                    style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 99 }}
                    onClick={() => setShowNotifPopover(false)}
                  />
                  <div style={{
                    position: 'absolute', top: '100%', right: 0,
                    marginTop: '8px', width: '380px',
                    backgroundColor: 'var(--bg-card)', borderRadius: 'var(--radius-md)',
                    boxShadow: '0 20px 60px rgba(0,0,0,0.15), 0 4px 16px rgba(0,0,0,0.08)',
                    border: '1px solid var(--border-color)',
                    zIndex: 100, overflow: 'hidden',
                  }}>
                    {/* Header */}
                    <div style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                      padding: '14px 16px', borderBottom: '1px solid var(--border-color)',
                      backgroundColor: 'var(--bg-app)',
                    }}>
                      <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-title)' }}>
                        Thông báo {unreadCount > 0 && `(${unreadCount} mới)`}
                      </span>
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                        {unreadCount > 0 && (
                          <button
                            onClick={handleMarkAllRead}
                            style={{
                              background: 'none', border: 'none', cursor: 'pointer',
                              fontSize: '12px', color: 'var(--primary)', fontWeight: 600,
                              padding: '4px 8px', borderRadius: 'var(--radius-sm)',
                            }}
                          >
                            Đọc tất cả
                          </button>
                        )}
                        <button
                          onClick={() => setShowNotifPopover(false)}
                          style={{
                            background: 'none', border: 'none', cursor: 'pointer',
                            color: 'var(--text-muted)', padding: '2px',
                          }}
                        >
                          <X size={16} />
                        </button>
                      </div>
                    </div>

                    {/* Notification List */}
                    <div style={{ maxHeight: '400px', overflowY: 'auto' }}>
                      {notifications.length === 0 ? (
                        <div style={{
                          padding: '40px 20px', textAlign: 'center',
                          color: 'var(--text-muted)', fontSize: '13px',
                        }}>
                          <Bell size={28} style={{ marginBottom: '8px', opacity: 0.4 }} />
                          <div>Chưa có thông báo nào</div>
                        </div>
                      ) : (
                        notifications.slice(0, 10).map((notif: any) => {
                          const typeConfig = NOTIFICATION_TYPE_CONFIG[notif.notification_type] || { icon: '📢', color: '#6b7280' };
                          return (
                            <div
                              key={notif.id}
                              onClick={() => handleNotificationClick(notif)}
                              style={{
                                display: 'flex', gap: '12px', padding: '12px 16px',
                                cursor: 'pointer', transition: 'background-color 0.15s',
                                backgroundColor: notif.is_read ? 'transparent' : 'rgba(59, 130, 246, 0.04)',
                                borderBottom: '1px solid var(--border-color)',
                                borderLeft: notif.is_read ? '3px solid transparent' : `3px solid ${typeConfig.color}`,
                              }}
                              onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--bg-app)'}
                              onMouseLeave={(e) => e.currentTarget.style.backgroundColor = notif.is_read ? 'transparent' : 'rgba(59, 130, 246, 0.04)'}
                            >
                              <div style={{
                                width: '36px', height: '36px', borderRadius: '50%',
                                backgroundColor: `${typeConfig.color}15`,
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                flexShrink: 0, fontSize: '16px',
                              }}>
                                {typeConfig.icon}
                              </div>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{
                                  fontSize: '13px', fontWeight: notif.is_read ? 400 : 600,
                                  color: 'var(--text-title)', marginBottom: '2px',
                                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                                }}>
                                  {notif.title}
                                </div>
                                <div style={{
                                  fontSize: '12px', color: 'var(--text-muted)',
                                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                                }}>
                                  {notif.message}
                                </div>
                                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', opacity: 0.7 }}>
                                  {notif.time_ago}
                                </div>
                              </div>
                              {!notif.is_read && (
                                <div style={{
                                  width: '8px', height: '8px', borderRadius: '50%',
                                  backgroundColor: typeConfig.color, flexShrink: 0,
                                  marginTop: '6px',
                                }} />
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="user-info">
              <div className="user-name">{user?.first_name} {user?.last_name || user?.username}</div>
              <div className="user-role">
                <span className={`badge ${user?.role === 'ADMIN' ? 'badge-primary' : user?.role === 'SUB_ADMIN' ? 'badge-info' : 'badge-success'}`} style={user?.role === 'SUB_ADMIN' ? { backgroundColor: '#7c3aed', color: '#fff' } : undefined}>
                  {user?.role === 'ADMIN' ? 'Quản trị cấp cao' : user?.role === 'SUB_ADMIN' ? 'Quản trị phụ' : 'Cán bộ'}
                </span>
              </div>
            </div>
          </div>
        </header>
        <div className="content-body">
          <Routes>
            <Route path="/" element={<DashboardView />} />
            <Route path="/organizations" element={
              <AdminRoute>
                <OrganizationsView />
              </AdminRoute>
            } />
            <Route path="/users" element={
              <AdminRoute>
                <UsersView />
              </AdminRoute>
            } />
            <Route path="/reports" element={<ReportsView />} />
            <Route path="/reports/:id" element={<AdminRoute><ReportBatchDetailView /></AdminRoute>} />
            <Route path="/documents" element={<DocumentsView />} />
            <Route path="/system-settings" element={<SuperAdminRoute><SystemSettingsView /></SuperAdminRoute>} />
          </Routes>
        </div>
      </main>
      <PendingAssignmentsPopup user={user} />
    </div>
  );
}

// --- Login View ---
function LoginView() {
  const { login, googleLogin, user } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);
  const googleButtonRef = React.useRef<HTMLDivElement>(null);
  const renderedGoogleClientId = React.useRef<string | null>(null);
  
  const navigate = useNavigate();
  const location = useLocation();

  const from = location.state?.from?.pathname || '/';

  useEffect(() => {
    if (user) {
      navigate(from, { replace: true });
    }
  }, [user, navigate, from]);

  useEffect(() => {
    api.get('/auth/google/config/')
      .then((config) => setGoogleClientId(config.enabled ? config.client_id : ''))
      .catch(() => setGoogleClientId(''));
  }, []);

  useEffect(() => {
    if (!googleClientId) return;

    const renderGoogleButton = () => {
      const google = (window as any).google;
      const buttonHost = googleButtonRef.current;
      if (!google?.accounts?.id || !buttonHost) return;

      // GIS can fire the script load callback more than once in development
      // (React StrictMode also replays effects). Do not tear down and recreate
      // the iframe: doing so is the visible "jump" users see on the button.
      if (renderedGoogleClientId.current === googleClientId && buttonHost.childElementCount > 0) {
        return;
      }

      google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (response: { credential?: string }) => {
          if (!response.credential) {
            setError('Google không trả về thông tin đăng nhập hợp lệ.');
            return;
          }
          setError('');
          setSubmitting(true);
          try {
            await googleLogin(response.credential);
          } catch (err: any) {
            setError(err.message || 'Đăng nhập bằng Google thất bại.');
          } finally {
            setSubmitting(false);
          }
        },
      });
      buttonHost.replaceChildren();
      google.accounts.id.renderButton(buttonHost, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: 'signin_with',
        shape: 'rectangular',
        logo_alignment: 'left',
        width: 360,
        locale: 'vi',
      });
      renderedGoogleClientId.current = googleClientId;
    };

    if ((window as any).google?.accounts?.id) {
      renderGoogleButton();
      return;
    }

    let script = document.querySelector<HTMLScriptElement>('script[data-google-identity]');
    if (!script) {
      script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client?hl=vi';
      script.async = true;
      script.defer = true;
      script.dataset.googleIdentity = 'true';
      document.head.appendChild(script);
    }
    script.addEventListener('load', renderGoogleButton);
    return () => script?.removeEventListener('load', renderGoogleButton);
  }, [googleClientId, googleLogin]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username || !password) {
      setError('Vui lòng nhập tên đăng nhập và mật khẩu.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await login(username, password);
      navigate(from, { replace: true });
    } catch (err: any) {
      setError(err.message || 'Đăng nhập thất bại. Vui lòng kiểm tra lại thông tin.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-header">
          <div className="login-logo">Dango Excel</div>
          <div className="login-subtitle">Hệ thống biểu mẫu động hành chính công</div>
        </div>
        
        {error && <div className="login-alert">{error}</div>}

        <div style={{ marginBottom: '20px' }}>
          <div style={{ fontSize: '14px', fontWeight: 600, textAlign: 'center', marginBottom: '12px' }}>
            Đăng nhập bằng tài khoản Google đã được cấp quyền
          </div>
          <div className="google-signin-slot">
            {googleClientId !== '' ? (
              <div className="google-signin-stage">
                {/* Static shell prevents Google iframe font/layout changes from
                    being visible. The transparent iframe above it still handles
                    the click and returns the credential. */}
                <div className="google-signin-visual" aria-hidden="true">
                  <span className="google-logo" aria-hidden="true">G</span>
                  <span>Đăng nhập bằng Google</span>
                </div>
                {googleClientId && <div ref={googleButtonRef} className="google-signin-host" />}
              </div>
            ) : (
              <div className="login-alert" style={{ marginBottom: 0 }}>
                Đăng nhập Google chưa được cấu hình. Vui lòng liên hệ quản trị viên.
              </div>
            )}
          </div>
          <div style={{ marginTop: '10px', color: 'var(--text-muted)', fontSize: '12px', textAlign: 'center', lineHeight: 1.5 }}>
            Hãy chọn đúng email đã được khai báo trong danh sách tài khoản hệ thống.
          </div>
        </div>

        <details style={{ borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
          <summary style={{ cursor: 'pointer', color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center' }}>
            Đăng nhập dành cho quản trị viên
          </summary>
          <form onSubmit={handleSubmit} style={{ marginTop: '18px' }}>
            <div className="form-group">
              <label className="form-label" htmlFor="username">Tên đăng nhập quản trị</label>
              <div style={{ position: 'relative' }}>
                <UserIcon size={18} style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--text-muted)' }} />
                <input
                  id="username"
                  className="form-control"
                  type="text"
                  placeholder="Nhập tên đăng nhập..."
                  style={{ paddingLeft: '40px' }}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  disabled={submitting}
                  autoComplete="username"
                />
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: '24px' }}>
              <label className="form-label" htmlFor="password">Mật khẩu</label>
              <div style={{ position: 'relative' }}>
                <Lock size={18} style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--text-muted)' }} />
                <input
                  id="password"
                  className="form-control"
                  type="password"
                  placeholder="Nhập mật khẩu..."
                  style={{ paddingLeft: '40px' }}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={submitting}
                  autoComplete="current-password"
                />
              </div>
            </div>

            <button
              className="btn btn-primary"
              type="submit"
              style={{ width: '100%', padding: '12px', display: 'flex', gap: '8px' }}
              disabled={submitting}
            >
              {submitting ? <Loader2 className="animate-spin" size={18} /> : 'Đăng nhập quản trị'}
            </button>
          </form>
        </details>
      </div>
    </div>
  );
}

// --- Dashboard View ---
function DashboardView() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN' || user?.role === 'SUB_ADMIN';
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [batches, setBatches] = useState<any[]>([]);
  const [organizationCount, setOrganizationCount] = useState(0);
  const [officerCount, setOfficerCount] = useState(0);
  const [myReports, setMyReports] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'COMPLETED'>('ALL');
  const [adminBatchTab, setAdminBatchTab] = useState<'all' | 'active' | 'ended'>('all');

  const loadDashboard = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      if (isAdmin) {
        const [batchData, setupData] = await Promise.all([
          api.get('/report-batches/'),
          api.get('/report-batches/setup-data/'),
        ]);
        setBatches(batchData.results || batchData || []);
        setOrganizationCount((setupData.organizations || []).length);
        setOfficerCount((setupData.users || []).length);
      } else {
        const data = await api.get('/organization-reports/');
        setMyReports(data.results || data || []);
      }
    } catch (err: any) {
      setError(err.message || 'Không thể tải dữ liệu tổng quan.');
    } finally {
      if (isRefresh) setRefreshing(false);
      else setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const formatDate = (val?: string | null) => {
    if (!val) return '—';
    const d = new Date(val);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getDeadlineStatus = (report: any) => {
    if (report.status === 'COMPLETED') {
      return { type: 'completed', label: 'Đã hoàn thành' };
    }
    if (!report.end_date) {
      return { type: 'normal', label: 'Chưa đặt hạn' };
    }
    const end = new Date(report.end_date);
    const now = new Date();
    const diffMs = end.getTime() - now.getTime();
    const diffHours = diffMs / (1000 * 60 * 60);
    const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

    if (diffMs < 0) {
      const overdueDays = Math.abs(diffDays) || 1;
      return { type: 'overdue', label: `Quá hạn ${overdueDays} ngày` };
    }
    if (diffHours <= 24) {
      return { type: 'urgent', label: 'Hạn hôm nay' };
    }
    if (diffDays <= 3) {
      return { type: 'warning', label: `Còn ${diffDays} ngày` };
    }
    return { type: 'normal', label: `Còn ${diffDays} ngày` };
  };

  if (loading) {
    return <div style={{ display: 'flex', padding: '100px 0', alignItems: 'center', justifyContent: 'center' }}><Loader2 className="animate-spin" size={32} color="var(--primary)" /></div>;
  }

  if (!isAdmin) {
    const completed = myReports.filter(item => item.status === 'COMPLETED').length;
    const pending = myReports.length - completed;
    const completionPercent = myReports.length > 0 ? Math.round((completed / myReports.length) * 100) : 0;

    const filteredReports = myReports.filter(item => {
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch = !q || 
        (item.batch_title || '').toLowerCase().includes(q) ||
        (item.organization_name || '').toLowerCase().includes(q) ||
        (item.batch_code || '').toLowerCase().includes(q);
      
      if (!matchesSearch) return false;
      if (statusFilter === 'COMPLETED') return item.status === 'COMPLETED';
      if (statusFilter === 'PENDING') return item.status !== 'COMPLETED';
      return true;
    });

    return (
      <div className="officer-dashboard">
        <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <div>
            <h2>Tổng quan</h2>
            <p>Báo cáo được giao cho Gmail của bạn.</p>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button 
              type="button" 
              className="btn btn-secondary btn-sm"
              onClick={() => loadDashboard(true)}
              disabled={refreshing}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              title="Đồng bộ lại trạng thái mới nhất"
            >
              <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
              <span>{refreshing ? 'Đang tải...' : 'Làm mới'}</span>
            </button>
            <Link to="/reports" className="btn btn-primary btn-sm">
              <FileSpreadsheet size={14} /> Xem danh sách
            </Link>
          </div>
        </div>

        {error && <div className="login-alert" style={{ margin: '16px 0' }}>{error}</div>}

        {/* 2. STAT CARDS */}
        <div className="officer-stats-grid">
          <div className="officer-stat-card card-total">
            <div className="officer-stat-top">
              <span className="officer-stat-title">Báo cáo được giao</span>
              <div className="officer-stat-icon icon-blue">
                <FileSpreadsheet size={22} />
              </div>
            </div>
            <div className="officer-stat-number">{myReports.length}</div>
            <div className="officer-stat-sub">Phân quyền trực tiếp qua Google Sheets</div>
          </div>

          <div className="officer-stat-card card-pending">
            <div className="officer-stat-top">
              <span className="officer-stat-title">Đang thực hiện</span>
              <div className="officer-stat-icon icon-amber">
                <Clock size={22} />
              </div>
            </div>
            <div className="officer-stat-number" style={{ color: pending > 0 ? '#d97706' : 'var(--text-title)' }}>
              {pending}
            </div>
            <div className="officer-stat-sub">
              {pending > 0 ? (
                <span style={{ color: '#d97706', fontWeight: 500 }}>Cần nhập số liệu hoặc xác nhận</span>
              ) : (
                <span style={{ color: '#059669' }}>Không có báo cáo tồn đọng</span>
              )}
            </div>
          </div>

          <div className="officer-stat-card card-completed">
            <div className="officer-stat-top">
              <span className="officer-stat-title">Đã hoàn thành</span>
              <div className="officer-stat-icon icon-green">
                <CheckCircle2 size={22} />
              </div>
            </div>
            <div className="officer-stat-number-row">
              <span className="officer-stat-number" style={{ color: 'var(--success)' }}>{completed}</span>
              {myReports.length > 0 && (
                <span className="officer-stat-percent">{completionPercent}% hoàn tất</span>
              )}
            </div>
            <div className="officer-progress-track">
              <div 
                className="officer-progress-bar" 
                style={{ width: `${completionPercent}%` }}
              />
            </div>
          </div>
        </div>

        {/* 3. ASSIGNED REPORTS SECTION */}
        <div className="officer-section-container">
          <div className="officer-section-header">
            <div>
              <h3 className="officer-section-heading">Báo cáo cần thực hiện</h3>
              <p className="officer-section-desc">Mở trực tiếp file Google Sheets của đơn vị để nhập số liệu</p>
            </div>
            <div className="officer-section-tools">
              <div className="officer-tabs">
                <button 
                  type="button" 
                  className={`officer-tab ${statusFilter === 'ALL' ? 'active' : ''}`}
                  onClick={() => setStatusFilter('ALL')}
                >
                  Tất cả ({myReports.length})
                </button>
                <button 
                  type="button" 
                  className={`officer-tab ${statusFilter === 'PENDING' ? 'active' : ''}`}
                  onClick={() => setStatusFilter('PENDING')}
                >
                  Cần làm ({pending})
                </button>
                <button 
                  type="button" 
                  className={`officer-tab ${statusFilter === 'COMPLETED' ? 'active' : ''}`}
                  onClick={() => setStatusFilter('COMPLETED')}
                >
                  Đã xong ({completed})
                </button>
              </div>
              <div className="officer-search-input-wrap">
                <Search size={14} className="officer-search-icon" />
                <input 
                  type="search" 
                  placeholder="Tìm theo tên đợt báo cáo..." 
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="officer-search-input"
                />
              </div>
            </div>
          </div>

          {filteredReports.length === 0 ? (
            <div className="officer-empty-box">
              <FileSpreadsheet size={44} style={{ color: 'var(--text-muted)', opacity: 0.5, marginBottom: 12 }} />
              <h4 style={{ margin: '0 0 6px 0', color: 'var(--text-title)' }}>
                {myReports.length === 0 ? 'Chưa có báo cáo nào được phân công' : 'Không tìm thấy báo cáo phù hợp'}
              </h4>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                {myReports.length === 0 
                  ? 'Khi quản trị viên phân quyền báo cáo cho Gmail của bạn, file biểu mẫu sẽ hiển thị tại đây.'
                  : 'Hãy thử thay đổi từ khóa tìm kiếm hoặc tab trạng thái lọc.'}
              </p>
            </div>
          ) : (
            <div className="officer-report-card-list">
              {filteredReports.map(report => {
                const deadline = getDeadlineStatus(report);
                const isCompleted = report.status === 'COMPLETED';

                return (
                  <div key={report.id} className={`officer-report-row ${isCompleted ? 'completed' : ''}`}>
                    <div className="officer-report-info-col">
                      <div className="officer-report-title-line">
                        <span className="officer-batch-code-badge">
                          {report.batch_code || `ĐỢT #${report.batch}`}
                        </span>
                        <h4 className="officer-batch-title">{report.batch_title || `Đợt báo cáo #${report.batch}`}</h4>
                        {isCompleted ? (
                          <span className="officer-status-badge badge-done">
                            <CheckCircle2 size={13} /> Đã hoàn thành
                          </span>
                        ) : report.status === 'IN_PROGRESS' ? (
                          <span className="officer-status-badge badge-progress">
                            <Clock size={13} /> Đang nhập số liệu
                          </span>
                        ) : report.status === 'OVERDUE' ? (
                          <span className="officer-status-badge badge-overdue">
                            <AlertTriangle size={13} /> Quá hạn
                          </span>
                        ) : (
                          <span className="officer-status-badge badge-ready">
                            Chưa nhập số liệu
                          </span>
                        )}
                      </div>

                      <div className="officer-report-details-grid">
                        <div className="officer-detail-item">
                          <Building2 size={13} />
                          <span>Đơn vị: <strong>{report.organization_name}</strong></span>
                        </div>
                        <div className="officer-detail-item">
                          <Calendar size={13} />
                          <span>
                            Hạn hoàn thành: <strong>{formatDate(report.end_date)}</strong>
                            {report.end_date && !isCompleted && (
                              <span className={`officer-deadline-chip chip-${deadline.type}`}>
                                {deadline.label}
                              </span>
                            )}
                          </span>
                        </div>
                        {report.completed_at && (
                          <div className="officer-detail-item" style={{ color: 'var(--success)' }}>
                            <CheckCircle2 size={13} />
                            <span>Xác nhận: {formatDate(report.completed_at)}</span>
                          </div>
                        )}
                        {report.last_synced_at && (
                          <div className="officer-detail-item text-muted">
                            <Clock size={13} />
                            <span>Đồng bộ: {formatDate(report.last_synced_at)}</span>
                          </div>
                        )}
                      </div>

                      {report.sync_error && (
                        <div className="officer-error-bar">
                          <AlertTriangle size={13} />
                          <span>Lỗi đồng bộ: {report.sync_error}</span>
                        </div>
                      )}
                    </div>

                    <div className="officer-report-cta-col">
                      {report.spreadsheet_url ? (
                        <a 
                          href={report.spreadsheet_url} 
                          target="_blank" 
                          rel="noreferrer" 
                          className="btn btn-primary officer-sheet-action-btn"
                          title="Mở Google Sheets để nhập số liệu"
                        >
                          <FileSpreadsheet size={16} />
                          <span>Mở Google Sheets</span>
                          <ExternalLink size={14} />
                        </a>
                      ) : (
                        <span className="officer-pending-tag">
                          <Loader2 className="animate-spin" size={13} />
                          Đang chuẩn bị file...
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  const reports = batches.flatMap(batch => batch.organization_reports || []);
  const completedReports = reports.filter(report => report.status === 'COMPLETED').length;
  const pendingReports = reports.filter(report => !['COMPLETED', 'OVERDUE'].includes(report.status)).length;
  const adminCounts = getBatchCounts(batches);

  const displayedBatches = batches.filter(batch => {
    if (adminBatchTab === 'all') return true;
    const meta = getBatchStatusMeta(batch);
    return meta.category === adminBatchTab;
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Tổng quan</h2>
          <p>Theo dõi tiến độ báo cáo và mức độ nộp biểu mẫu của các đơn vị hành chính.</p>
        </div>
      </div>
      {error && <div className="login-alert">{error}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 20, marginBottom: 28 }}>
        <div className="card">
          <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>Đợt báo cáo</div>
          <div style={{ fontSize: 30, fontWeight: 700 }}>{batches.length}</div>
        </div>
        <div className="card">
          <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>Đơn vị hành chính</div>
          <div style={{ fontSize: 30, fontWeight: 700 }}>{organizationCount}</div>
        </div>
        <div className="card">
          <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>Cán bộ có Gmail</div>
          <div style={{ fontSize: 30, fontWeight: 700 }}>{officerCount}</div>
        </div>
        <div className="card">
          <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>Đã hoàn thành</div>
          <div style={{ fontSize: 30, fontWeight: 700, color: 'var(--success)' }}>
            {completedReports}/{reports.length}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header" style={{ flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h3 className="card-title">Các đợt báo cáo gần đây</h3>
            <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>
              {pendingReports} đơn vị đang thực hiện
            </span>
          </div>

          {/* Quick Tabs: Tất cả / Đang làm / Đã kết thúc */}
          <div className="batch-filter-tabs">
            <button
              type="button"
              className={`batch-filter-tab ${adminBatchTab === 'all' ? 'active' : ''}`}
              onClick={() => setAdminBatchTab('all')}
              style={{ padding: '4px 10px', fontSize: '12px' }}
            >
              <span>Tất cả</span>
              <span className="batch-tab-badge badge-all">{adminCounts.all}</span>
            </button>
            <button
              type="button"
              className={`batch-filter-tab ${adminBatchTab === 'active' ? 'active' : ''}`}
              onClick={() => setAdminBatchTab('active')}
              style={{ padding: '4px 10px', fontSize: '12px' }}
            >
              <span>Đang thực hiện</span>
              <span className="batch-tab-badge badge-active">{adminCounts.active}</span>
            </button>
            <button
              type="button"
              className={`batch-filter-tab ${adminBatchTab === 'ended' ? 'active' : ''}`}
              onClick={() => setAdminBatchTab('ended')}
              style={{ padding: '4px 10px', fontSize: '12px' }}
            >
              <span>Đã kết thúc</span>
              <span className="batch-tab-badge badge-ended">{adminCounts.ended}</span>
            </button>
          </div>
        </div>

        {batches.length ? (
          <div className="table-container">
            <table className="table">
              <thead>
                <tr>
                  <th style={{ width: '28%' }}>Đợt báo cáo</th>
                  <th style={{ width: '18%' }}>Trạng thái</th>
                  <th style={{ width: '22%' }}>Hạn hoàn thành</th>
                  <th style={{ width: '10%' }}>Đơn vị</th>
                  <th style={{ width: '12%' }}>Hoàn thành</th>
                  <th style={{ width: '10%', textAlign: 'right' }}></th>
                </tr>
              </thead>
              <tbody>
                {displayedBatches.slice(0, 10).map(batch => {
                  const meta = getBatchStatusMeta(batch);
                  return (
                    <tr key={batch.id} className={`batch-table-row row-${meta.category}`}>
                      <td>
                        <strong style={{ fontSize: '14px', color: 'var(--text-title)' }}>{batch.title}</strong>
                        <br />
                        <small style={{ color: 'var(--text-muted)', fontSize: '11px' }}>{batch.code}</small>
                      </td>
                      <td>
                        <span className={`batch-status-badge ${meta.badgeClass}`}>
                          <span
                            className={`batch-status-dot ${meta.key === 'ACTIVE' ? 'pulse' : ''}`}
                            style={{ backgroundColor: meta.dotColor }}
                          />
                          {meta.label}
                        </span>
                      </td>
                      <td>
                        <div style={{ fontSize: '13px' }}>
                          <div>{new Date(batch.end_date).toLocaleString('vi-VN')}</div>
                          {meta.category === 'active' && meta.deadlineLabel && (
                            <div style={{ marginTop: 2 }}>
                              <span className={`officer-deadline-chip chip-${meta.deadlineType}`}>
                                {meta.deadlineLabel}
                              </span>
                            </div>
                          )}
                        </div>
                      </td>
                      <td>{batch.reports_count}</td>
                      <td>
                        {batch.reports_count > 0 ? (
                          <div className="batch-progress-box" style={{ minWidth: 90 }}>
                            <div className="batch-progress-text">
                              <span><strong>{batch.completed_count}</strong>/{batch.reports_count}</span>
                              <span>{meta.progressPercent}%</span>
                            </div>
                            <div className="batch-progress-track">
                              <div
                                className="batch-progress-fill"
                                style={{
                                  width: `${meta.progressPercent}%`,
                                  backgroundColor: meta.borderColor,
                                }}
                              />
                            </div>
                          </div>
                        ) : (
                          <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>0/0</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <Link
                          to={batch.reports_count > 0 ? `/reports/${batch.id}` : '/reports'}
                          className="btn btn-secondary btn-sm"
                        >
                          Xem tiến độ
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: 36, color: 'var(--text-muted)' }}>
            Chưa có đợt báo cáo. Hãy tạo đợt đầu tiên từ file Google Sheet tổng.
          </div>
        )}
      </div>
    </div>
  );
}

// Kept outside the active route temporarily while legacy report data remains
// in the backup. It no longer receives traffic or calls from the application.
export function LegacyDashboardView() {
  const { user } = useAuth();
  const navigate = useNavigate();
  
  const [activeCampaigns, setActiveCampaigns] = useState<any[]>([]);
  const [myAssignments, setMyAssignments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCampaignId, setSelectedCampaignId] = useState<number | null>(null);

  const isExternalSheetAssignment = (asm: any) => {
    const detail = asm?.campaign_form_detail;
    return detail?.is_external_sheet || detail?.form_template_code?.startsWith('EXT_SHEET_');
  };

  const getAssignmentFormTitle = (asm: any) => {
    const title = asm?.campaign_form_detail?.form_template_title || '';
    if (!isExternalSheetAssignment(asm)) return title;
    return title
      .replace(/^Google Sheet có sẵn\s*-\s*/i, '')
      .replace(/\s*-\s*\d{4,}$/g, '')
      .trim() || title;
  };

  // Group assignments by campaign
  const groupedCampaigns = React.useMemo(() => {
    const campaignsMap = new Map<number, {
      id: number;
      title: string;
      end_date: string;
      assignments: any[];
    }>();

    myAssignments.forEach(asm => {
      const detail = asm.campaign_form_detail;
      if (!detail) return;
      if (!campaignsMap.has(detail.campaign_id)) {
        campaignsMap.set(detail.campaign_id, {
          id: detail.campaign_id,
          title: detail.campaign_title,
          end_date: detail.end_date,
          assignments: []
        });
      }
      campaignsMap.get(detail.campaign_id)!.assignments.push(asm);
    });

    return Array.from(campaignsMap.values());
  }, [myAssignments]);

  // Dashboard Summary & Late Stats State
  const [summary, setSummary] = useState({
    orgs_count: 0,
    users_count: 0,
    sub_admins_count: 0,
    admins_count: 0,
    templates_count: 0,
    campaigns_count: 0
  });

  const [timeRange, setTimeRange] = useState('all');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [lateStats, setLateStats] = useState<any>(null);
  const [loadingLateStats, setLoadingLateStats] = useState(false);

  const fetchLateReportStats = async (range: string, start?: string, end?: string) => {
    setLoadingLateStats(true);
    try {
      let url = `/assignments/late_report_stats/?time_range=${range}`;
      if (range === 'custom') {
        if (start) url += `&start_date=${start}`;
        if (end) url += `&end_date=${end}`;
      }
      const data = await api.get(url);
      setLateStats(data);
    } catch (err) {
      console.error('Failed to fetch late report stats', err);
    } finally {
      setLoadingLateStats(false);
    }
  };

  useEffect(() => {
    const fetchDashboardData = async () => {
      setLoading(true);
      try {
        if (user?.role === 'ADMIN' || user?.role === 'SUB_ADMIN') {
          // Lấy summary tổng thể & active campaigns
          const [summaryData, campaignsData] = await Promise.all([
            api.get('/assignments/dashboard_summary/'),
            api.get('/campaigns/?limit=5')
          ]);
          setSummary(summaryData);
          setActiveCampaigns(campaignsData.results || campaignsData || []);
          // Lấy thống kê nộp chậm/không nộp
          fetchLateReportStats(timeRange, customStartDate, customEndDate);
        } else {
          // Lấy assignments của Cán bộ (User)
          const assignmentsData = await api.get('/assignments/my_assignments/');
          setMyAssignments(assignmentsData.results || assignmentsData || []);
        }
      } catch (err) {
        console.error('Failed to fetch dashboard data', err);
      } finally {
        setLoading(false);
      }
    };
    fetchDashboardData();
  }, [user]);

  const handleTimeRangeChange = (newRange: string) => {
    setTimeRange(newRange);
    if (newRange !== 'custom') {
      fetchLateReportStats(newRange);
    }
  };

  const handleApplyCustomDate = (e: React.FormEvent) => {
    e.preventDefault();
    if (timeRange === 'custom') {
      fetchLateReportStats('custom', customStartDate, customEndDate);
    }
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', padding: '100px 0', alignItems: 'center', justifyContent: 'center' }}>
        <Loader2 className="animate-spin" size={32} color="var(--primary)" />
      </div>
    );
  }

  // --- Render cho Admin & Sub-Admin ---
  if (user?.role === 'ADMIN' || user?.role === 'SUB_ADMIN') {
    return (
      <div>
        {/* Metric Cards Top */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '20px', marginBottom: '32px' }}>
          <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '20px' }}>
            <div style={{ padding: '12px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--primary-light)', color: 'var(--primary)' }}>
              <Building2 size={24} />
            </div>
            <div>
              <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>Cơ quan Đơn vị</div>
              <div style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-title)' }}>{summary.orgs_count}</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Đơn vị hành chính</div>
            </div>
          </div>

          <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '20px' }}>
            <div style={{ padding: '12px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--success-light)', color: 'var(--success)' }}>
              <Users size={24} />
            </div>
            <div>
              <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>Cán bộ Thực hiện</div>
              <div style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-title)' }}>{summary.users_count}</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Tài khoản nộp báo cáo</div>
            </div>
          </div>

          <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '20px' }}>
            <div style={{ padding: '12px', borderRadius: 'var(--radius-sm)', backgroundColor: '#f3e8ff', color: '#7c3aed' }}>
              <ShieldCheck size={24} />
            </div>
            <div>
              <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>Quản trị viên phụ</div>
              <div style={{ fontSize: '24px', fontWeight: 700, color: '#7c3aed' }}>{summary.sub_admins_count}</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Quản lý phân hệ</div>
            </div>
          </div>

          <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '20px' }}>
            <div style={{ padding: '12px', borderRadius: 'var(--radius-sm)', backgroundColor: '#faf5ff', color: '#6b21a8' }}>
              <FolderTree size={24} />
            </div>
            <div>
              <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>Đợt báo cáo</div>
              <div style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-title)' }}>{summary.campaigns_count}</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Folder tổng</div>
            </div>
          </div>
        </div>

        {/* Active Campaigns list */}
        <div className="card" style={{ marginBottom: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <FolderTree size={20} color="var(--primary)" />
              Các Đợt Báo Cáo Gần Đây
            </h2>
            <Link to="/campaigns" className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: '13px' }}>
              Quản lý đợt
            </Link>
          </div>

          {activeCampaigns.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '30px', color: 'var(--text-muted)', backgroundColor: 'var(--bg-app)', borderRadius: 'var(--radius-sm)' }}>
              Chưa có đợt báo cáo (Folder tổng) nào được tạo.
            </div>
          ) : (
            <div className="table-container" style={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)' }}>
              <table className="table" style={{ fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>Tên đợt báo cáo (Folder)</th>
                    <th>Thời hạn Deadline</th>
                    <th>Trạng thái</th>
                    <th>Xem chi tiết</th>
                  </tr>
                </thead>
                <tbody>
                  {activeCampaigns.map(cp => {
                    const isExpired = new Date() > new Date(cp.end_date);
                    return (
                      <tr key={cp.id}>
                        <td style={{ fontWeight: 600, color: 'var(--text-title)' }}>{cp.title}</td>
                        <td>{new Date(cp.end_date).toLocaleString('vi-VN')}</td>
                        <td>
                          <span className={`badge ${isExpired ? 'badge-danger' : 'badge-success'}`}>
                            {isExpired ? 'Đã khoá (Hết hạn)' : 'Đang thu thập'}
                          </span>
                        </td>
                        <td>
                          <button 
                            className="btn btn-secondary" 
                            style={{ padding: '4px 10px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}
                            onClick={() => navigate(`/campaigns/${cp.id}`)}
                          >
                            Chi tiết <ChevronRight size={12} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Late / Uncompleted Reports Tracking Section */}
        <div className="card" style={{ marginBottom: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
            <div>
              <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#b91c1c', marginBottom: '4px' }}>
                <AlertOctagon size={20} color="#dc2626" />
                Thống Kê Cán Bộ Thường Xuyên Chậm / Không Nộp Báo Cáo
              </h2>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                Tự động tổng hợp và xếp hạng các cán bộ nộp báo cáo quá thời hạn hoặc không hoàn thành
              </div>
            </div>

            {/* Time Filter Controls */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Calendar size={15} style={{ color: 'var(--text-muted)' }} />
                <select
                  className="form-control"
                  style={{ width: '180px', padding: '6px 10px', fontSize: '13px' }}
                  value={timeRange}
                  onChange={(e) => handleTimeRangeChange(e.target.value)}
                >
                  <option value="all">Toàn bộ thời gian (Tất cả)</option>
                  <option value="30d">30 ngày gần nhất</option>
                  <option value="90d">3 tháng gần nhất</option>
                  <option value="180d">6 tháng gần nhất</option>
                  <option value="365d">1 năm gần nhất</option>
                  <option value="custom">Tùy chọn khoảng ngày</option>
                </select>
              </div>

              {timeRange === 'custom' && (
                <form onSubmit={handleApplyCustomDate} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <input
                    type="date"
                    className="form-control"
                    style={{ width: '135px', padding: '5px 8px', fontSize: '12px' }}
                    value={customStartDate}
                    onChange={(e) => setCustomStartDate(e.target.value)}
                    required
                  />
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>đến</span>
                  <input
                    type="date"
                    className="form-control"
                    style={{ width: '135px', padding: '5px 8px', fontSize: '12px' }}
                    value={customEndDate}
                    onChange={(e) => setCustomEndDate(e.target.value)}
                    required
                  />
                  <button type="submit" className="btn btn-primary" style={{ padding: '6px 12px', fontSize: '12px' }} disabled={loadingLateStats}>
                    Lọc
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Quick Summary Pill Badges */}
          <div style={{ display: 'flex', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
            <div style={{ padding: '8px 14px', borderRadius: 'var(--radius-sm)', backgroundColor: '#fef2f2', border: '1px solid #fecaca', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '12px', color: '#991b1b', fontWeight: 500 }}>Cán bộ vi phạm hạn nộp:</span>
              <span style={{ fontSize: '14px', fontWeight: 700, color: '#dc2626' }}>{lateStats?.total_violators || 0}</span>
            </div>
            <div style={{ padding: '8px 14px', borderRadius: 'var(--radius-sm)', backgroundColor: '#fff1f2', border: '1px solid #ffe4e6', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '12px', color: '#be123c', fontWeight: 500 }}>Tổng lượt Không nộp:</span>
              <span style={{ fontSize: '14px', fontWeight: 700, color: '#e11d48' }}>{lateStats?.total_uncompleted || 0}</span>
            </div>
            <div style={{ padding: '8px 14px', borderRadius: 'var(--radius-sm)', backgroundColor: '#fffbeb', border: '1px solid #fef3c7', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '12px', color: '#92400e', fontWeight: 500 }}>Tổng lượt Nộp trễ:</span>
              <span style={{ fontSize: '14px', fontWeight: 700, color: '#d97706' }}>{lateStats?.total_late || 0}</span>
            </div>
          </div>

          {loadingLateStats ? (
            <div style={{ display: 'flex', padding: '40px 0', alignItems: 'center', justifyContent: 'center', gap: '8px', color: 'var(--text-muted)' }}>
              <Loader2 className="animate-spin" size={20} color="var(--primary)" />
              <span style={{ fontSize: '13px' }}>Đang tổng hợp dữ liệu vi phạm thời hạn...</span>
            </div>
          ) : !lateStats?.violators || lateStats.violators.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '36px 20px', backgroundColor: '#f0fdf4', borderRadius: 'var(--radius-sm)', border: '1px solid #bbf7d0', color: '#166534' }}>
              <CheckCircle2 size={32} style={{ marginBottom: '8px', color: '#16a34a' }} />
              <div style={{ fontWeight: 600, fontSize: '14px' }}>Tuyệt vời! Không có cán bộ nào vi phạm hạn nộp báo cáo trong khoảng thời gian này.</div>
              <div style={{ fontSize: '12px', opacity: 0.8, marginTop: '4px' }}>Tất cả các báo cáo đều được nộp đúng hạn hoặc các đợt chưa đến hạn kết thúc.</div>
            </div>
          ) : (
            <div className="table-container" style={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)' }}>
              <table className="table" style={{ fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th style={{ width: '40px', textAlign: 'center' }}>#</th>
                    <th>Cán bộ thực hiện</th>
                    <th>Đơn vị công tác</th>
                    <th style={{ textAlign: 'center' }}>Tổng phân công</th>
                    <th style={{ textAlign: 'center' }}>Không nộp</th>
                    <th style={{ textAlign: 'center' }}>Nộp trễ</th>
                    <th style={{ width: '180px' }}>Tỷ lệ vi phạm</th>
                  </tr>
                </thead>
                <tbody>
                  {lateStats.violators.map((v: any, idx: number) => {
                    const isHighRisk = v.violation_rate >= 50;
                    const isMediumRisk = v.violation_rate >= 20 && v.violation_rate < 50;
                    const barColor = isHighRisk ? '#dc2626' : isMediumRisk ? '#f59e0b' : '#10b981';

                    return (
                      <tr key={v.user_id}>
                        <td style={{ textAlign: 'center', fontWeight: 600, color: idx < 3 ? '#dc2626' : 'var(--text-muted)' }}>
                          {idx + 1}
                        </td>
                        <td>
                          <div style={{ fontWeight: 600, color: 'var(--text-title)' }}>{v.full_name}</div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Email Google: {v.email || v.username}</div>
                        </td>
                        <td>
                          <span style={{ color: 'var(--text-main)' }}>{v.organization_name}</span>
                        </td>
                        <td style={{ textAlign: 'center', fontWeight: 600 }}>{v.total_assigned}</td>
                        <td style={{ textAlign: 'center' }}>
                          {v.uncompleted_count > 0 ? (
                            <span className="badge badge-danger" style={{ fontWeight: 700 }}>{v.uncompleted_count}</span>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>0</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          {v.late_count > 0 ? (
                            <span className="badge" style={{ backgroundColor: '#fed7aa', color: '#9a3412', fontWeight: 700 }}>{v.late_count}</span>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>0</span>
                          )}
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <div style={{ flex: 1, height: '8px', backgroundColor: '#e2e8f0', borderRadius: '4px', overflow: 'hidden' }}>
                              <div 
                                style={{ 
                                  height: '100%', 
                                  width: `${Math.min(v.violation_rate, 100)}%`, 
                                  backgroundColor: barColor, 
                                  borderRadius: '4px' 
                                }} 
                              />
                            </div>
                            <span style={{ fontSize: '12px', fontWeight: 700, minWidth: '42px', color: barColor }}>
                              {v.violation_rate}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  const selectedCampaign = groupedCampaigns.find(c => c.id === selectedCampaignId);

  // --- Render cho Cán bộ địa phương (USER) ---
  return (
    <div>
      <div className="card" style={{ marginBottom: '24px', background: 'linear-gradient(135deg, #1e3a8a 0%, #3b82f6 100%)', color: 'white' }}>
        <h2 style={{ fontSize: '22px', fontWeight: 700, marginBottom: '8px' }}>Xin chào, {user?.first_name} {user?.last_name}!</h2>
        <p style={{ opacity: 0.9, fontSize: '14px', maxWidth: '600px', lineHeight: '1.6' }}>
          Chào mừng bạn đến với hệ thống báo cáo biểu mẫu. Hãy thực hiện đầy đủ các nhiệm vụ nhập liệu được giao bên dưới và bấm nút "Nộp báo cáo" trước thời hạn quy định.
        </p>
      </div>

      {selectedCampaignId === null ? (
        <div className="card">
          <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '20px' }}>
            <FileText size={20} color="var(--primary)" />
            Các đợt báo cáo được giao ({groupedCampaigns.length})
          </h2>

          {groupedCampaigns.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)', backgroundColor: 'var(--bg-app)', borderRadius: 'var(--radius-sm)' }}>
              <CheckCircle2 size={32} style={{ marginBottom: '12px', color: 'var(--success)' }} />
              <div>Tuyệt vời! Hiện tại bạn không có nhiệm vụ báo cáo biểu mẫu nào cần thực hiện.</div>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '20px' }}>
              {groupedCampaigns.map(campaign => {
                const total = campaign.assignments.length;
                const submitted = campaign.assignments.filter(a => a.status === 'SUBMITTED' || a.status === 'APPROVED').length;
                const isAllSubmitted = total > 0 && submitted === total;
                const isExpired = new Date() > new Date(campaign.end_date);
                
                return (
                  <div 
                    key={campaign.id} 
                    className="card" 
                    style={{ 
                      display: 'flex', 
                      flexDirection: 'column', 
                      justifyContent: 'space-between', 
                      height: '100%', 
                      borderLeft: `4px solid ${isAllSubmitted ? 'var(--success)' : isExpired ? 'var(--danger)' : 'var(--primary)'}`,
                      cursor: 'pointer',
                      transition: 'transform 0.2s, box-shadow 0.2s',
                      padding: '20px'
                    }}
                    onClick={() => setSelectedCampaignId(campaign.id)}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.transform = 'translateY(-4px)';
                      e.currentTarget.style.boxShadow = '0 8px 16px rgba(0,0,0,0.1)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.transform = 'none';
                      e.currentTarget.style.boxShadow = 'none';
                    }}
                  >
                    <div>
                      <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-title)', marginBottom: '12px', lineHeight: 1.4 }}>
                        {campaign.title}
                      </h3>
                      
                      <div style={{ backgroundColor: 'var(--bg-app)', padding: '12px', borderRadius: 'var(--radius-sm)', marginBottom: '12px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '6px' }}>
                          <span style={{ color: 'var(--text-muted)' }}>Thời hạn:</span>
                          <span style={{ fontWeight: 600, color: isExpired ? 'var(--danger)' : 'var(--text-title)' }}>
                            {new Date(campaign.end_date).toLocaleString('vi-VN')}
                          </span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                          <span style={{ color: 'var(--text-muted)' }}>Tiến độ:</span>
                          <span style={{ fontWeight: 600, color: isAllSubmitted ? 'var(--success)' : 'var(--text-title)' }}>
                            {submitted}/{total} biểu mẫu
                          </span>
                        </div>
                      </div>

                      {/* Progress bar */}
                      <div style={{ width: '100%', height: '6px', backgroundColor: '#e2e8f0', borderRadius: '3px', overflow: 'hidden', marginBottom: '16px' }}>
                        <div style={{ 
                          width: `${(submitted / total) * 100}%`, 
                          height: '100%', 
                          backgroundColor: isAllSubmitted ? 'var(--success)' : 'var(--primary)',
                          transition: 'width 0.3s ease'
                        }} />
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--border-color)', paddingTop: '12px', fontSize: '13px', color: 'var(--primary)', fontWeight: 500 }}>
                      <span>Xem danh sách file cần điền</span>
                      <ChevronRight size={16} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div>
          <button 
            className="btn btn-secondary" 
            style={{ marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 16px' }}
            onClick={() => setSelectedCampaignId(null)}
          >
            <ChevronLeft size={16} />
            Quay lại danh sách đợt báo cáo
          </button>

          <div className="card" style={{ marginBottom: '24px' }}>
            <h2 style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-title)', marginBottom: '8px' }}>
              {selectedCampaign?.title}
            </h2>
            <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap', fontSize: '14px', color: 'var(--text-muted)' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Clock size={16} />
                Hạn nộp: <strong style={{ color: new Date() > new Date(selectedCampaign?.end_date || '') ? 'var(--danger)' : 'var(--text-title)' }}>
                  {new Date(selectedCampaign?.end_date || '').toLocaleString('vi-VN')}
                </strong>
              </span>
              <span>
                Tiến độ: <strong>{selectedCampaign?.assignments.filter(a => a.status === 'SUBMITTED' || a.status === 'APPROVED').length}/{selectedCampaign?.assignments.length}</strong> biểu mẫu đã nộp
              </span>
            </div>
          </div>

          <div className="card">
            <h3 className="card-title" style={{ marginBottom: '20px' }}>Danh sách biểu mẫu cần điền trong đợt</h3>
            <div className="table-container" style={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)' }}>
              <table className="table" style={{ fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>Tên biểu mẫu cần điền</th>
                    <th>Trạng thái</th>
                    <th style={{ width: '150px', textAlign: 'center' }}>Hành động</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedCampaign?.assignments.map(asm => {
                    const isExpired = new Date() > new Date(selectedCampaign?.end_date || 0);
                    const isUncompleted = asm.status === 'UNCOMPLETED' || (isExpired && asm.status !== 'SUBMITTED' && asm.status !== 'APPROVED');
                    return (
                      <tr key={asm.id}>
                        <td style={{ fontWeight: 600, color: 'var(--text-title)' }}>{getAssignmentFormTitle(asm)}</td>
                        <td>
                          <span className={`badge ${
                            asm.status === 'APPROVED' ? 'badge-success' :
                            asm.status === 'SUBMITTED' ? 'badge-info' :
                            asm.status === 'REVISION_REQUIRED' ? 'badge-warning' :
                            isUncompleted ? 'badge-danger' :
                            'badge-secondary'
                          }`}>
                            {
                              asm.status === 'APPROVED' ? 'Đã nộp báo cáo' :
                              asm.status === 'SUBMITTED' ? 'Đã nộp báo cáo' :
                              asm.status === 'REVISION_REQUIRED' ? 'Yêu cầu sửa đổi' :
                              isUncompleted ? '✕ Không hoàn thành (Quá hạn)' :
                              'Đang điền (Nháp)'
                            }
                          </span>
                          {asm.status === 'REVISION_REQUIRED' && asm.comment && (
                            <div style={{ fontSize: '11px', color: 'var(--danger)', marginTop: '4px', fontStyle: 'italic', maxWidth: '300px', whiteSpace: 'normal', wordBreak: 'break-word' }}>
                              Lý do: {asm.comment}
                            </div>
                          )}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <button 
                            className={`btn ${asm.status === 'APPROVED' || asm.status === 'SUBMITTED' || isExpired || isUncompleted ? 'btn-secondary' : 'btn-primary'}`} 
                            style={{ padding: '6px 14px', fontSize: '12px', width: '100%' }}
                            onClick={() => navigate(`/fill-form/${asm.id}`)}
                          >
                            {isUncompleted ? 'Xem (Đã khóa)' :
                             asm.status === 'APPROVED' || asm.status === 'SUBMITTED' ? 'Xem lại số liệu' : 
                             'Nhập liệu ngay'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// --- Organizations View (Danh sách đơn vị hành chính đơn giản) ---
interface Org {
  id: number;
  name: string;
  code: string;
  address?: string;
  parent: number | null;
  parent_name: string | null;
}

function OrganizationsView() {
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [loading, setLoading] = useState(true);

  // Search & Pagination State
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [totalCount, setTotalCount] = useState(0);
  
  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingOrg, setEditingOrg] = useState<Org | null>(null);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Alert and confirm modal states
  const [alertModal, setAlertModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    type: 'success' | 'error' | 'warning';
  }>({
    isOpen: false,
    title: '',
    message: '',
    type: 'success'
  });

  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {}
  });

  // Excel Import Modal State
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState('');
  const [importResult, setImportResult] = useState<{
    detail: string;
    errors?: string[];
    created_count?: number;
    updated_count?: number;
    skipped_count?: number;
  } | null>(null);

  const fetchOrgs = async (page = currentPage, size = pageSize, query = search) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.append('page', page.toString());
      params.append('page_size', size.toString());
      if (query.trim()) {
        params.append('search', query.trim());
      }
      const data = await api.get(`/organizations/?${params.toString()}`);
      if (Array.isArray(data)) {
        setOrgs(data);
        setTotalCount(data.length);
      } else if (data && Array.isArray(data.results)) {
        setOrgs(data.results);
        setTotalCount(data.count ?? data.results.length);
      }
    } catch (err) {
      console.error('Error fetching organizations:', err);
    } finally {
      setLoading(false);
    }
  };

  // Debounce search and reload when search/pageSize changes
  useEffect(() => {
    const timer = setTimeout(() => {
      setCurrentPage(1);
      fetchOrgs(1, pageSize, search);
    }, 250);
    return () => clearTimeout(timer);
  }, [search, pageSize]);

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const startIndex = totalCount === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const endIndex = Math.min(currentPage * pageSize, totalCount);

  const handlePageChange = (newPage: number) => {
    if (newPage >= 1 && newPage <= totalPages && newPage !== currentPage) {
      setCurrentPage(newPage);
      fetchOrgs(newPage, pageSize, search);
    }
  };

  const handlePageSizeChange = (newSize: number) => {
    setPageSize(newSize);
    setCurrentPage(1);
    fetchOrgs(1, newSize, search);
  };

  const getPageNumbers = () => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    if (currentPage <= 4) {
      return [1, 2, 3, 4, 5, '...', totalPages];
    }
    if (currentPage >= totalPages - 3) {
      return [1, '...', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    }
    return [1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages];
  };

  const openAddModal = () => {
    setEditingOrg(null);
    setName('');
    setAddress('');
    setError('');
    setModalOpen(true);
  };

  const openImportModal = () => {
    setImportFile(null);
    setImportError('');
    setImportResult(null);
    setImportModalOpen(true);
  };

  const handleDownloadTemplate = () => {
    window.open(`${BASE_URL}/organizations/download_template/`, '_blank');
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importFile) {
      setImportError('Vui lòng chọn một tệp Excel (.xlsx).');
      return;
    }

    setImporting(true);
    setImportError('');
    setImportResult(null);

    const formData = new FormData();
    formData.append('file', importFile);

    try {
      const res = await api.post('/organizations/import_excel/', formData);
      setImportResult(res);
      fetchOrgs(currentPage, pageSize, search);
    } catch (err: any) {
      setImportError(err.data?.detail || err.message || 'Không thể nhập dữ liệu từ tệp Excel.');
    } finally {
      setImporting(false);
    }
  };

  const openEditModal = (org: Org) => {
    setEditingOrg(org);
    setName(org.name);
    setAddress(org.address || '');
    setError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name) {
      setError('Vui lòng nhập tên đơn vị.');
      return;
    }

    setSubmitting(true);
    setError('');
    const payload = {
      name,
      address,
    };

    try {
      if (editingOrg) {
        await api.put(`/organizations/${editingOrg.id}/`, payload);
      } else {
        await api.post('/organizations/', payload);
      }
      setModalOpen(false);
      fetchOrgs(currentPage, pageSize, search);
    } catch (err: any) {
      setError(err.message || 'Thao tác thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = (id: number) => {
    setConfirmModal({
      isOpen: true,
      title: 'Xác nhận xóa đơn vị',
      message: 'Bạn có chắc chắn muốn xóa đơn vị này? Mọi liên kết người dùng có thể bị ảnh hưởng.',
      onConfirm: async () => {
        setConfirmModal(prev => ({ ...prev, isOpen: false }));
        try {
          await api.delete(`/organizations/${id}/`);
          fetchOrgs(currentPage, pageSize, search);
        } catch (err: any) {
          setAlertModal({
            isOpen: true,
            title: 'Lỗi',
            message: err.message || 'Không thể xóa đơn vị.',
            type: 'error'
          });
        }
      }
    });
  };

  return (
    <div>
      <div className="card-header">
        <h2 className="card-title">Danh sách Đơn vị Hành chính</h2>
        <div style={{ display: 'flex', gap: '10px' }}>
          <button className="btn btn-secondary" onClick={openImportModal}>
            <FileSpreadsheet size={16} />
            Nhập từ Excel
          </button>
          <button className="btn btn-primary" onClick={openAddModal}>
            <Plus size={16} />
            Thêm đơn vị mới
          </button>
        </div>
      </div>

      {/* Search & Stats Bar */}
      <div className="card" style={{ padding: '14px 18px', display: 'flex', gap: '14px', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: '260px' }}>
          <Search size={18} style={{ position: 'absolute', left: '12px', top: '10px', color: 'var(--text-muted)' }} />
          <input
            type="text"
            className="form-control"
            placeholder="Tìm kiếm theo tên hoặc mã đơn vị..."
            style={{ paddingLeft: '38px', paddingRight: search ? '36px' : '12px' }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              style={{
                position: 'absolute',
                right: '10px',
                top: '9px',
                background: 'transparent',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center'
              }}
              title="Xóa tìm kiếm"
            >
              <X size={16} />
            </button>
          )}
        </div>
        <div style={{ fontSize: '13px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px' }}>
          Tổng số: <span style={{ fontWeight: 600, color: 'var(--text-title)' }}>{totalCount}</span> đơn vị
        </div>
      </div>

      {loading ? (
        <div style={{ display: 'flex', padding: '60px 0', alignItems: 'center', justifyContent: 'center' }}>
          <Loader2 className="animate-spin" size={28} color="var(--primary)" />
        </div>
      ) : orgs.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
          <AlertTriangle size={32} style={{ marginBottom: '12px', color: 'var(--warning)' }} />
          {search ? (
            <div>
              <div>Không tìm thấy đơn vị nào khớp với từ khóa <strong>"{search}"</strong>.</div>
              <button 
                className="btn btn-secondary" 
                style={{ marginTop: '14px', fontSize: '13px' }}
                onClick={() => setSearch('')}
              >
                Xóa bộ lọc tìm kiếm
              </button>
            </div>
          ) : (
            <div>Chưa có đơn vị nào được tạo lập trong hệ thống. Hãy thêm đơn vị đầu tiên hoặc nhập bằng file Excel.</div>
          )}
        </div>
      ) : (
        <>
          <div className="table-container">
            <table className="table">
              <thead>
                <tr>
                  <th>Tên Đơn Vị</th>
                  <th>Địa Chỉ</th>
                  <th>Mã Đơn Vị</th>
                  <th style={{ width: '120px', textAlign: 'center' }}>Hành động</th>
                </tr>
              </thead>
              <tbody>
                {orgs.map(node => (
                  <tr key={node.id}>
                    <td>
                      <span style={{ fontWeight: 600, color: 'var(--text-title)' }}>
                        {node.name}
                      </span>
                    </td>
                    <td>
                      <span style={{ fontSize: '13px', color: 'var(--text-main)' }}>
                        {node.address || '—'}
                      </span>
                    </td>
                    <td>
                      <code style={{ fontSize: '12px', backgroundColor: 'var(--bg-app)', padding: '2px 6px', borderRadius: '4px' }}>
                        {node.code || '—'}
                      </code>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <div className="action-buttons" style={{ justifyContent: 'center' }}>
                        <button className="btn-icon-action edit" onClick={() => openEditModal(node)} title="Chỉnh sửa">
                          <Edit2 size={14} />
                        </button>
                        <button className="btn-icon-action delete" onClick={() => handleDelete(node.id)} title="Xóa">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          <div className="pagination-wrapper">
            <div className="pagination-left">
              <span>
                Hiển thị <strong style={{ color: 'var(--text-title)' }}>{startIndex} – {endIndex}</strong> trong tổng số <strong style={{ color: 'var(--text-title)' }}>{totalCount}</strong> đơn vị
              </span>
              <div className="pagination-select-wrapper">
                <select
                  className="pagination-select"
                  value={pageSize}
                  onChange={(e) => handlePageSizeChange(Number(e.target.value))}
                >
                  <option value={10}>10 / trang</option>
                  <option value={20}>20 / trang</option>
                  <option value={50}>50 / trang</option>
                  <option value={100}>100 / trang</option>
                </select>
              </div>
            </div>

            {totalPages > 1 && (
              <div className="pagination-pages">
                <button
                  type="button"
                  className="pagination-btn"
                  onClick={() => handlePageChange(1)}
                  disabled={currentPage === 1}
                  title="Trang đầu"
                >
                  <ChevronsLeft size={16} />
                </button>
                <button
                  type="button"
                  className="pagination-btn"
                  onClick={() => handlePageChange(currentPage - 1)}
                  disabled={currentPage === 1}
                  title="Trang trước"
                >
                  <ChevronLeft size={16} />
                </button>

                {getPageNumbers().map((pageItem, index) =>
                  pageItem === '...' ? (
                    <span key={`ellipsis-${index}`} className="pagination-ellipsis">
                      …
                    </span>
                  ) : (
                    <button
                      type="button"
                      key={`page-${pageItem}`}
                      className={`pagination-btn ${currentPage === pageItem ? 'active' : ''}`}
                      onClick={() => handlePageChange(pageItem as number)}
                    >
                      {pageItem}
                    </button>
                  )
                )}

                <button
                  type="button"
                  className="pagination-btn"
                  onClick={() => handlePageChange(currentPage + 1)}
                  disabled={currentPage === totalPages}
                  title="Trang sau"
                >
                  <ChevronRight size={16} />
                </button>
                <button
                  type="button"
                  className="pagination-btn"
                  onClick={() => handlePageChange(totalPages)}
                  disabled={currentPage === totalPages}
                  title="Trang cuối"
                >
                  <ChevronsRight size={16} />
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h3 className="modal-title">{editingOrg ? 'Chỉnh Sửa Đơn Vị' : 'Thêm Đơn Vị Mới'}</h3>
              <button className="btn-close" onClick={() => setModalOpen(false)}>×</button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                {error && <div className="login-alert" style={{ marginBottom: '16px' }}>{error}</div>}
                
                <div className="form-group" style={{ marginBottom: '16px' }}>
                  <label className="form-label">Tên đơn vị *</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Ví dụ: Sở Công Thương, Chi cục Thuế..."
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={submitting}
                    required
                  />
                </div>
                
                <div className="form-group">
                  <label className="form-label">Địa chỉ</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Ví dụ: Số 123 Đường Y, Phường Z..."
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    disabled={submitting}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={submitting}>
                  Hủy bỏ
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? <Loader2 className="animate-spin" size={16} /> : 'Lưu lại'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Excel Import Modal */}
      {importModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '560px', maxHeight: 'calc(100vh - 40px)', display: 'flex', flexDirection: 'column' }}>
            <form onSubmit={handleImportSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden' }}>
              <div className="modal-header">
                <h3 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <FileSpreadsheet size={20} color="var(--primary)" />
                  Nhập Đơn Vị Hành Chính từ File Excel
                </h3>
                <button type="button" className="btn-close" onClick={() => setImportModalOpen(false)}>×</button>
              </div>
              <div className="modal-body" style={{ flex: 1, overflowY: 'auto', minHeight: 0, padding: '24px' }}>
                <div style={{ backgroundColor: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 'var(--radius-sm)', padding: '14px 16px', marginBottom: '20px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 600, color: '#0369a1', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Download size={15} />
                    Bước 1: Tải file Excel mẫu chuẩn
                  </div>
                  <div style={{ fontSize: '12px', color: '#0284c7', marginBottom: '10px' }}>
                    Tải về file Excel mẫu đã chuẩn hóa cấu hình 2 cột: Mã đơn vị, Tên đơn vị.
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '12px', padding: '6px 12px', display: 'flex', gap: '6px', backgroundColor: 'white' }}
                    onClick={handleDownloadTemplate}
                  >
                    <Download size={14} />
                    Tải file mẫu Excel (.xlsx)
                  </button>
                </div>

                <div style={{ marginBottom: '16px' }}>
                  <label className="form-label" style={{ fontWeight: 600 }}>Bước 2: Chọn tệp Excel để nhập dữ liệu *</label>
                  <div style={{ border: '2px dashed var(--border-color)', borderRadius: 'var(--radius-sm)', padding: '24px 16px', textAlign: 'center', backgroundColor: 'var(--bg-app)' }}>
                    <FileUp size={32} color="var(--primary)" style={{ marginBottom: '8px', opacity: 0.8 }} />
                    <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-title)', marginBottom: '4px' }}>
                      {importFile ? importFile.name : 'Nhấn để chọn tệp Excel từ máy tính của bạn'}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      {importFile ? `${(importFile.size / 1024).toFixed(1)} KB` : 'Định dạng hỗ trợ: .xlsx, .xls'}
                    </div>
                    <input
                      type="file"
                      accept=".xlsx, .xls"
                      style={{ display: 'block', marginTop: '12px', margin: '12px auto 0' }}
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          setImportFile(e.target.files[0]);
                          setImportError('');
                        }
                      }}
                      disabled={importing}
                    />
                  </div>
                </div>

                {importError && (
                  <div className="login-alert" style={{ marginBottom: '16px', backgroundColor: '#fef2f2', color: '#991b1b', border: '1px solid #fee2e2' }}>
                    {importError}
                  </div>
                )}

                {importResult && (
                  <div style={{ backgroundColor: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 'var(--radius-sm)', padding: '14px 16px', marginBottom: '16px' }}>
                    <div style={{ fontSize: '14px', fontWeight: 600, color: '#047857', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <CheckCircle2 size={18} />
                      {importResult.detail}
                    </div>
                    {importResult.errors && importResult.errors.length > 0 && (
                      <div style={{ marginTop: '8px', fontSize: '12px', color: '#b91c1c' }}>
                        <strong>Cảnh báo / Lỗi một số dòng:</strong>
                        <ul style={{ margin: '4px 0 0 16px', padding: 0 }}>
                          {importResult.errors.map((errStr, idx) => (
                            <li key={idx}>{errStr}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setImportModalOpen(false)} disabled={importing}>
                  {importResult ? 'Đóng' : 'Hủy bỏ'}
                </button>
                {!importResult && (
                  <button type="submit" className="btn btn-primary" disabled={importing || !importFile} style={{ display: 'flex', gap: '6px' }}>
                    {importing ? <Loader2 className="animate-spin" size={16} /> : <Upload size={16} />}
                    {importing ? 'Đang tải lên...' : 'Tải lên & Nhập dữ liệu'}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Alert Notification Modal */}
      {alertModal.isOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '450px' }}>
            <div className="modal-header">
              <h3 className="modal-title" style={{ 
                color: alertModal.type === 'error' ? 'var(--danger)' : 
                       alertModal.type === 'success' ? 'var(--success)' : 'var(--warning)',
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}>
                {alertModal.type === 'error' ? <AlertTriangle size={20} /> : <CheckCircle2 size={20} />}
                {alertModal.title}
              </h3>
              <button className="btn-close" onClick={() => setAlertModal({ ...alertModal, isOpen: false })}>×</button>
            </div>
            <div className="modal-body" style={{ padding: '20px' }}>
              <p style={{ fontSize: '14px', lineHeight: '1.6', color: 'var(--text-main)', whiteSpace: 'pre-line' }}>
                {alertModal.message}
              </p>
            </div>
            <div className="modal-footer">
              <button 
                type="button" 
                className={alertModal.type === 'error' ? 'btn btn-danger' : 'btn btn-primary'}
                onClick={() => setAlertModal({ ...alertModal, isOpen: false })}
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Action Modal */}
      {confirmModal.isOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '460px' }}>
            <div style={{ padding: '32px', textAlign: 'center' }}>
              <div style={{
                width: '56px', height: '56px', borderRadius: '50%',
                backgroundColor: '#fef2f2', display: 'flex', alignItems: 'center',
                justifyContent: 'center', margin: '0 auto 20px'
              }}>
                <AlertTriangle size={28} color="var(--danger)" />
              </div>
              <h3 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-title)', marginBottom: '12px' }}>
                {confirmModal.title}
              </h3>
              <p style={{ fontSize: '14px', color: 'var(--text-muted)', marginBottom: '24px', lineHeight: 1.6 }}>
                {confirmModal.message}
              </p>
              <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
                <button
                  className="btn btn-secondary"
                  style={{ padding: '10px 28px', fontSize: '14px' }}
                  onClick={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
                >
                  Hủy bỏ
                </button>
                <button
                  className="btn btn-primary"
                  style={{
                    padding: '10px 28px', fontSize: '14px',
                    backgroundColor: 'var(--danger)', borderColor: 'var(--danger)'
                  }}
                  onClick={confirmModal.onConfirm}
                >
                  Xác nhận
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// --- Users View (Danh sách tài khoản & CRUD) ---
function UsersView() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Search, Filter & Pagination
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [orgFilter, setOrgFilter] = useState('');

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  
  // Form fields
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [userRole, setUserRole] = useState<'USER' | 'SUB_ADMIN' | 'ADMIN'>('USER');
  const [organization, setOrganization] = useState<string>('');
  const [password, setPassword] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Alert and confirm modal states
  const [alertModal, setAlertModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    type: 'success' | 'error' | 'warning';
  }>({
    isOpen: false,
    title: '',
    message: '',
    type: 'success'
  });

  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {}
  });

  // Excel Import Modal State
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState('');
  const [importResult, setImportResult] = useState<{
    detail: string;
    errors?: string[];
    warnings?: string[];
    created_count?: number;
    updated_count?: number;
    skipped_count?: number;
  } | null>(null);

  const openImportModal = () => {
    setImportFile(null);
    setImportError('');
    setImportResult(null);
    setImportModalOpen(true);
  };

  const handleDownloadTemplate = () => {
    window.open(`${BASE_URL}/users/download_template/`, '_blank');
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importFile) {
      setImportError('Vui lòng chọn một tệp Excel (.xlsx).');
      return;
    }

    setImporting(true);
    setImportError('');
    setImportResult(null);

    const formData = new FormData();
    formData.append('file', importFile);

    try {
      const res = await api.post('/users/import_excel/', formData);
      setImportResult(res);
      fetchData();
    } catch (err: any) {
      setImportError(err.data?.detail || err.message || 'Không thể nhập dữ liệu tài khoản từ tệp Excel.');
    } finally {
      setImporting(false);
    }
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      const orgsData = await api.get('/organizations/?limit=1000');
      setOrgs(orgsData.results || orgsData);
      
      // Xây dựng query params lọc
      let usersPath = '/users/?limit=100';
      if (search) usersPath += `&search=${encodeURIComponent(search)}`;
      if (roleFilter) usersPath += `&role=${roleFilter}`;
      if (orgFilter) usersPath += `&organization=${orgFilter}`;
      
      const usersData = await api.get(usersPath);
      setUsers(usersData.results || usersData);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [search, roleFilter, orgFilter]);

  const openAddModal = () => {
    setEditingUser(null);
    setUsername('');
    setEmail('');
    setFirstName('');
    setUserRole('USER');
    setOrganization('');
    setPassword('');
    setIsActive(true);
    setError('');
    setModalOpen(true);
  };

  const openEditModal = (targetUser: User) => {
    setEditingUser(targetUser);
    setUsername(targetUser.username);
    setEmail(targetUser.email);
    setFirstName(`${targetUser.first_name} ${targetUser.last_name || ''}`.trim());
    setUserRole((targetUser.role as any) || 'USER');
    setOrganization(targetUser.organization ? targetUser.organization.toString() : '');
    setPassword(''); // Mật khẩu để trống, chỉ nhập khi muốn đổi mật khẩu
    setIsActive(targetUser.is_active);
    setError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedEmail = email.trim().toLowerCase();
    const targetRole = currentUser?.role === 'ADMIN' ? userRole : (editingUser?.role || 'USER');
    if (!normalizedEmail) {
      setError('Vui lòng nhập email Google của cán bộ.');
      return;
    }
    if (targetRole === 'USER' && !organization) {
      setError('Vui lòng chọn đơn vị công tác cho cán bộ.');
      return;
    }
    if (targetRole !== 'USER' && !username.trim()) {
      setError('Vui lòng nhập tên đăng nhập cho tài khoản quản trị.');
      return;
    }
    if (targetRole !== 'USER' && !editingUser && !password) {
      setError('Vui lòng nhập mật khẩu cho tài khoản quản trị mới.');
      return;
    }

    setSubmitting(true);
    setError('');

    const payload: any = {
      username: targetRole === 'USER' ? normalizedEmail : username.trim(),
      email: normalizedEmail,
      first_name: firstName,
      last_name: '',
      role: targetRole,
      organization: organization ? parseInt(organization) : null,
      is_active: isActive
    };

    if (password) {
      payload.password = password;
    }

    try {
      if (editingUser) {
        await api.put(`/users/${editingUser.id}/`, payload);
      } else {
        await api.post('/users/', payload);
      }
      setModalOpen(false);
      fetchData();
    } catch (err: any) {
      setError(err.message || 'Thao tác thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = (id: number) => {
    if (currentUser?.id === id) {
      setAlertModal({
        isOpen: true,
        title: 'Cảnh báo',
        message: 'Bạn không thể tự xóa tài khoản của chính mình.',
        type: 'warning'
      });
      return;
    }
    setConfirmModal({
      isOpen: true,
      title: 'Xác nhận xóa tài khoản',
      message: 'Bạn có chắc chắn muốn xóa tài khoản này?',
      onConfirm: async () => {
        setConfirmModal(prev => ({ ...prev, isOpen: false }));
        try {
          await api.delete(`/users/${id}/`);
          fetchData();
        } catch (err: any) {
          setAlertModal({
            isOpen: true,
            title: 'Lỗi',
            message: err.message || 'Không thể xóa người dùng.',
            type: 'error'
          });
        }
      }
    });
  };

  return (
    <div>
      <div className="card-header">
        <h2 className="card-title">Danh sách Tài khoản Người dùng</h2>
        <div style={{ display: 'flex', gap: '10px' }}>
          <button className="btn btn-secondary" onClick={openImportModal}>
            <FileSpreadsheet size={16} />
            Nhập từ Excel
          </button>
          <button className="btn btn-primary" onClick={openAddModal}>
            <Plus size={16} />
            Tạo tài khoản mới
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="card" style={{ padding: '16px', display: 'flex', gap: '16px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '20px' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: '240px' }}>
          <Search size={18} style={{ position: 'absolute', left: '12px', top: '11px', color: 'var(--text-muted)' }} />
          <input
            type="text"
            className="form-control"
            placeholder="Tìm kiếm Gmail, họ tên..."
            style={{ paddingLeft: '40px' }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <Filter size={16} style={{ color: 'var(--text-muted)' }} />
          {currentUser?.role === 'ADMIN' && (
            <select 
              className="form-control" 
              style={{ width: '190px', padding: '8px 12px' }}
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="">Tất cả vai trò</option>
              <option value="ADMIN">Quản trị cấp cao</option>
              <option value="SUB_ADMIN">Quản trị phụ</option>
              <option value="USER">Cán bộ</option>
            </select>
          )}

          <select 
            className="form-control" 
            style={{ width: '220px', padding: '8px 12px' }}
            value={orgFilter}
            onChange={(e) => setOrgFilter(e.target.value)}
          >
            <option value="">Tất cả đơn vị</option>
            {orgs.map(o => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div style={{ display: 'flex', padding: '60px 0', alignItems: 'center', justifyContent: 'center' }}>
          <Loader2 className="animate-spin" size={28} color="var(--primary)" />
        </div>
      ) : users.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
          <AlertTriangle size={32} style={{ marginBottom: '12px', color: 'var(--warning)' }} />
          <div>Không tìm thấy tài khoản người dùng nào khớp với bộ lọc.</div>
        </div>
      ) : (
        <div className="table-container">
          <table className="table">
            <thead>
              <tr>
                <th>Email đăng nhập Google</th>
                <th>Họ và tên</th>
                <th>Đơn Vị Công Tác</th>
                <th>Vai Trò</th>
                <th>Trạng thái</th>
                <th style={{ width: '100px' }}>Hành động</th>
              </tr>
            </thead>
            <tbody>
              {users.map(u => (
                <tr key={u.id}>
                  <td style={{ fontWeight: 600, color: 'var(--text-title)' }}>{u.email}</td>
                  <td>{u.first_name} {u.last_name}</td>
                  <td>
                    {u.organization_name || (
                      <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>Không có</span>
                    )}
                  </td>
                  <td>
                    {u.role === 'ADMIN' ? (
                      <span className="badge badge-primary">Quản trị cấp cao</span>
                    ) : u.role === 'SUB_ADMIN' ? (
                      <span className="badge" style={{ backgroundColor: '#7c3aed', color: '#fff' }}>Quản trị phụ</span>
                    ) : (
                      <span className="badge badge-success">Cán bộ</span>
                    )}
                  </td>
                  <td>
                    <span className={`badge ${u.is_active ? 'badge-success' : 'badge-danger'}`}>
                      {u.is_active ? 'Hoạt động' : 'Khóa'}
                    </span>
                  </td>
                  <td>
                    <div className="action-buttons">
                      {(currentUser?.role === 'ADMIN' || (currentUser?.role === 'SUB_ADMIN' && u.role === 'USER')) && (
                        <>
                          <button className="btn-icon-action edit" onClick={() => openEditModal(u)} title="Chỉnh sửa">
                            <Edit2 size={14} />
                          </button>
                          <button 
                            className="btn-icon-action delete" 
                            onClick={() => handleDelete(u.id)} 
                            title="Xóa"
                            disabled={currentUser?.id === u.id}
                            style={{ opacity: currentUser?.id === u.id ? 0.3 : 1, cursor: currentUser?.id === u.id ? 'not-allowed' : 'pointer' }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add / Edit User Modal */}
      {modalOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '650px' }}>
            <div className="modal-header">
              <h3 className="modal-title">{editingUser ? 'Chỉnh Sửa Tài Khoản' : 'Tạo Tài Khoản Mới'}</h3>
              <button className="btn-close" onClick={() => setModalOpen(false)}>×</button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                {error && <div className="login-alert" style={{ gridColumn: 'span 2', marginBottom: '8px' }}>{error}</div>}
                
                <div className="form-group">
                  <label className="form-label">Email Google *</label>
                  <input
                    type="email"
                    className="form-control"
                    placeholder="Ví dụ: canbo@gmail.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={submitting}
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Họ và tên *</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Ví dụ: Nguyễn Văn An"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    disabled={submitting}
                    required
                  />
                </div>

                {userRole !== 'USER' && currentUser?.role === 'ADMIN' && (
                  <>
                    <div className="form-group">
                      <label className="form-label">Tên đăng nhập quản trị *</label>
                      <input
                        type="text"
                        className="form-control"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        disabled={submitting}
                        required
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Mật khẩu {editingUser && '(để trống nếu giữ nguyên)'}</label>
                      <input
                        type="password"
                        className="form-control"
                        placeholder="Tối thiểu 6 ký tự..."
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        disabled={submitting}
                        required={!editingUser}
                        autoComplete="new-password"
                      />
                    </div>
                  </>
                )}

                <div className="form-group">
                  <label className="form-label">Đơn vị công tác {userRole === 'USER' && '*'}</label>
                  <select
                    className="form-control"
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    disabled={submitting}
                    required={userRole === 'USER'}
                  >
                    <option value="">-- Chọn đơn vị --</option>
                    {orgs.map(o => (
                      <option key={o.id} value={o.id}>{o.name}</option>
                    ))}
                  </select>
                </div>

                {currentUser?.role === 'ADMIN' && (
                  <div className="form-group" style={{ gridColumn: 'span 2' }}>
                    <label className="form-label">Vai trò tài khoản *</label>
                    <select
                      className="form-control"
                      value={userRole}
                      onChange={(e) => setUserRole(e.target.value as any)}
                      disabled={submitting || (editingUser?.id === currentUser?.id)}
                    >
                      <option value="USER">Cán bộ (Điền và nộp báo cáo)</option>
                      <option value="SUB_ADMIN">Quản trị viên phụ (Quản lý đợt báo cáo & cán bộ)</option>
                      <option value="ADMIN">Quản trị viên cấp cao (Toàn quyền hệ thống)</option>
                    </select>
                  </div>
                )}

                <div className="form-group" style={{ gridColumn: 'span 2', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <input
                    type="checkbox"
                    id="isActive"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    disabled={submitting || (editingUser?.id === currentUser?.id)}
                    style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                  />
                  <label htmlFor="isActive" style={{ fontSize: '14px', fontWeight: 500, cursor: 'pointer' }}>
                    Cho phép tài khoản hoạt động trong hệ thống
                  </label>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={submitting}>
                  Hủy bỏ
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? <Loader2 className="animate-spin" size={16} /> : 'Lưu lại'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* User Excel Import Modal */}
      {importModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '560px', maxHeight: 'calc(100vh - 40px)', display: 'flex', flexDirection: 'column' }}>
            <form onSubmit={handleImportSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden' }}>
              <div className="modal-header">
                <h3 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <FileSpreadsheet size={20} color="var(--primary)" />
                  Nhập Danh Sách Cán Bộ từ File Excel
                </h3>
                <button type="button" className="btn-close" onClick={() => setImportModalOpen(false)}>×</button>
              </div>
              <div className="modal-body" style={{ flex: 1, overflowY: 'auto', minHeight: 0, padding: '24px' }}>
                <div style={{ backgroundColor: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 'var(--radius-sm)', padding: '14px 16px', marginBottom: '20px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 600, color: '#0369a1', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Download size={15} />
                    Bước 1: Tải file Excel mẫu chuẩn
                  </div>
                  <div style={{ fontSize: '12px', color: '#0284c7', marginBottom: '10px' }}>
                    Tải file mẫu gồm: <strong>Họ và tên, Email Google, Mã đơn vị</strong>. Cán bộ sẽ đăng nhập bằng đúng tài khoản Google này, không sử dụng mật khẩu riêng của hệ thống.
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '12px', padding: '6px 12px', display: 'flex', gap: '6px', backgroundColor: 'white' }}
                    onClick={handleDownloadTemplate}
                  >
                    <Download size={14} />
                    Tải file mẫu Excel cán bộ (.xlsx)
                  </button>
                </div>

                <div style={{ marginBottom: '16px' }}>
                  <label className="form-label" style={{ fontWeight: 600 }}>Bước 2: Chọn tệp Excel để nhập dữ liệu *</label>
                  <div style={{ border: '2px dashed var(--border-color)', borderRadius: 'var(--radius-sm)', padding: '24px 16px', textAlign: 'center', backgroundColor: 'var(--bg-app)' }}>
                    <FileUp size={32} color="var(--primary)" style={{ marginBottom: '8px', opacity: 0.8 }} />
                    <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-title)', marginBottom: '4px' }}>
                      {importFile ? importFile.name : 'Nhấn để chọn tệp Excel từ máy tính của bạn'}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      {importFile ? `${(importFile.size / 1024).toFixed(1)} KB` : 'Định dạng hỗ trợ: .xlsx'}
                    </div>
                    <input
                      type="file"
                      accept=".xlsx"
                      style={{ display: 'block', marginTop: '12px', margin: '12px auto 0' }}
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          setImportFile(e.target.files[0]);
                          setImportError('');
                        }
                      }}
                      disabled={importing}
                    />
                  </div>
                </div>

                {importError && (
                  <div className="login-alert" style={{ marginBottom: '16px', backgroundColor: '#fef2f2', color: '#991b1b', border: '1px solid #fee2e2' }}>
                    {importError}
                  </div>
                )}

                {importResult && (
                  <>
                  <div style={{ backgroundColor: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 'var(--radius-sm)', padding: '14px 16px', marginBottom: '16px' }}>
                    <div style={{ fontSize: '14px', fontWeight: 600, color: '#047857', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <CheckCircle2 size={18} />
                      {importResult.detail}
                    </div>
                    {importResult.errors && importResult.errors.length > 0 && (
                      <div style={{ marginTop: '8px', fontSize: '12px', color: '#b91c1c' }}>
                        <strong>❌ Lỗi một số dòng:</strong>
                        <ul style={{ margin: '4px 0 0 16px', padding: 0 }}>
                          {importResult.errors.map((errStr, idx) => (
                            <li key={idx}>{errStr}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                  {importResult.warnings && importResult.warnings.length > 0 && (
                    <div style={{ backgroundColor: '#fffbeb', border: '1px solid #fde68a', borderRadius: 'var(--radius-sm)', padding: '12px 14px', marginBottom: '16px' }}>
                      <div style={{ fontSize: '13px', fontWeight: 600, color: '#92400e', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <AlertTriangle size={16} />
                        Cảnh báo: {importResult.warnings.length} cán bộ chưa gán đúng đơn vị công tác
                      </div>
                      <ul style={{ margin: '0 0 0 16px', padding: 0, fontSize: '12px', color: '#92400e', maxHeight: '120px', overflowY: 'auto' }}>
                        {importResult.warnings.map((warnStr, idx) => (
                          <li key={idx} style={{ marginBottom: '4px' }}>{warnStr}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  </>
                )}
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setImportModalOpen(false)} disabled={importing}>
                  {importResult ? 'Đóng' : 'Hủy bỏ'}
                </button>
                {!importResult && (
                  <button type="submit" className="btn btn-primary" disabled={importing || !importFile} style={{ display: 'flex', gap: '6px' }}>
                    {importing ? <Loader2 className="animate-spin" size={16} /> : <Upload size={16} />}
                    {importing ? 'Đang tải lên...' : 'Tải lên & Nhập dữ liệu'}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Alert Notification Modal */}
      {alertModal.isOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '450px' }}>
            <div className="modal-header">
              <h3 className="modal-title" style={{ 
                color: alertModal.type === 'error' ? 'var(--danger)' : 
                       alertModal.type === 'success' ? 'var(--success)' : 'var(--warning)',
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}>
                {alertModal.type === 'error' ? <AlertTriangle size={20} /> : <CheckCircle2 size={20} />}
                {alertModal.title}
              </h3>
              <button className="btn-close" onClick={() => setAlertModal({ ...alertModal, isOpen: false })}>×</button>
            </div>
            <div className="modal-body" style={{ padding: '20px' }}>
              <p style={{ fontSize: '14px', lineHeight: '1.6', color: 'var(--text-main)', whiteSpace: 'pre-line' }}>
                {alertModal.message}
              </p>
            </div>
            <div className="modal-footer">
              <button 
                type="button" 
                className={alertModal.type === 'error' ? 'btn btn-danger' : 'btn btn-primary'}
                onClick={() => setAlertModal({ ...alertModal, isOpen: false })}
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Action Modal */}
      {confirmModal.isOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '460px' }}>
            <div style={{ padding: '32px', textAlign: 'center' }}>
              <div style={{
                width: '56px', height: '56px', borderRadius: '50%',
                backgroundColor: '#fef2f2', display: 'flex', alignItems: 'center',
                justifyContent: 'center', margin: '0 auto 20px'
              }}>
                <AlertTriangle size={28} color="var(--danger)" />
              </div>
              <h3 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-title)', marginBottom: '12px' }}>
                {confirmModal.title}
              </h3>
              <p style={{ fontSize: '14px', color: 'var(--text-muted)', marginBottom: '24px', lineHeight: 1.6 }}>
                {confirmModal.message}
              </p>
              <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
                <button
                  className="btn btn-secondary"
                  style={{ padding: '10px 28px', fontSize: '14px' }}
                  onClick={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
                >
                  Hủy bỏ
                </button>
                <button
                  className="btn btn-primary"
                  style={{
                    padding: '10px 28px', fontSize: '14px',
                    backgroundColor: 'var(--danger)', borderColor: 'var(--danger)'
                  }}
                  onClick={confirmModal.onConfirm}
                >
                  Xác nhận
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// --- Main Application Wrapper ---
export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginView />} />
          <Route 
            path="/*" 
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            } 
          />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
