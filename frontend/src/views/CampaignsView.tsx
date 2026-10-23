import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Plus, 
  FolderTree, 
  Calendar, 
  Clock, 
  Loader2, 
  Eye, 
  Trash2, 
  AlertTriangle, 
  CheckCircle2, 
  Search, 
  Filter, 
  ExternalLink,
  FileSpreadsheet,
  ShieldCheck
} from 'lucide-react';
import { api } from '../api';

interface Campaign {
  id: number;
  title: string;
  code: string;
  description: string;
  drive_folder_id: string | null;
  drive_folder_url: string | null;
  end_date: string;
  is_active: boolean;
  created_by?: number;
  created_by_name?: string;
  created_at: string;
  forms_count: number;
  assignments_count: number;
}

// Generate code from name: take first letter of each word, uppercase, remove diacritics
const generateCodeFromName = (text: string) => {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Remove Vietnamese diacritics
    .replace(/[đĐ]/g, 'D')
    .trim()
    .split(/\s+/)
    .filter(word => word.length > 0)
    .map(word => word.charAt(0))
    .join('')
    .replace(/[^A-Za-z0-9]/g, '') // Keep only alphanumeric
    .toUpperCase();
};

export default function CampaignsView() {
  const navigate = useNavigate();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'expired'>('all');
  
  // Modal & Form State
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [codeSuffix, setCodeSuffix] = useState('');
  const [description, setDescription] = useState('');
  const [endDate, setEndDate] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Delete confirm state
  const [deleteTarget, setDeleteTarget] = useState<Campaign | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Alert modal state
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

  const showAlert = (title: string, message: string, type: 'success' | 'error' | 'warning' = 'success') => {
    setAlertModal({
      isOpen: true,
      title,
      message,
      type
    });
  };

  const fetchCampaigns = async () => {
    setLoading(true);
    try {
      const data = await api.get('/campaigns/?limit=100');
      if (Array.isArray(data)) {
        setCampaigns(data);
      } else if (data && Array.isArray(data.results)) {
        setCampaigns(data.results);
      } else {
        setCampaigns([]);
      }
    } catch (err) {
      console.error('Lỗi tải danh sách đợt báo cáo:', err);
      setCampaigns([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCampaigns();
  }, []);

  const openAddModal = () => {
    const suffix = String(Math.floor(1000 + Math.random() * 9000));
    setCodeSuffix(suffix);
    setTitle('');
    setCode(suffix);
    setDescription('');
    
    // Set mặc định deadline là 7 ngày sau
    const date = new Date();
    date.setDate(date.getDate() + 7);
    date.setHours(23, 59, 0, 0);
    // Format YYYY-MM-DDTHH:mm for datetime-local
    const localIso = new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    setEndDate(localIso);
    
    setError('');
    setModalOpen(true);
  };

  const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newTitle = e.target.value;
    setTitle(newTitle);
    const prefix = generateCodeFromName(newTitle);
    setCode(prefix ? `${prefix}_${codeSuffix}` : codeSuffix);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !code || !endDate) {
      setError('Vui lòng điền đầy đủ các thông tin bắt buộc.');
      return;
    }

    setSubmitting(true);
    setError('');

    const payload = {
      title,
      code,
      description,
      start_date: new Date().toISOString(),
      end_date: new Date(endDate).toISOString(),
      is_active: true
    };

    try {
      const newCampaign = await api.post('/campaigns/', payload);
      setModalOpen(false);
      navigate(`/campaigns/${newCampaign.id}`);
    } catch (err: any) {
      setError(err.message || 'Không thể tạo đợt báo cáo mới.');
    } finally {
      setSubmitting(false);
    }
  };

  // Trạng thái đợt báo cáo còn hạn hay đã hết hạn
  const getStatusBadge = (endDateStr?: string) => {
    if (!endDateStr) {
      return (
        <span className="badge badge-success" style={{ fontSize: '11px', padding: '3px 8px', whiteSpace: 'nowrap' }}>
          Đang hoạt động
        </span>
      );
    }
    try {
      const end = new Date(endDateStr);
      const now = new Date();
      if (!isNaN(end.getTime()) && now > end) {
        return (
          <span className="badge badge-danger" style={{ fontSize: '11px', padding: '3px 8px', whiteSpace: 'nowrap' }}>
            Đã khóa
          </span>
        );
      }
    } catch (e) {}
    return (
      <span className="badge badge-success" style={{ fontSize: '11px', padding: '3px 8px', whiteSpace: 'nowrap' }}>
        Đang hoạt động
      </span>
    );
  };

  const formatDeadline = (endDateStr?: string) => {
    if (!endDateStr) return 'Chưa đặt';
    try {
      const end = new Date(endDateStr);
      if (isNaN(end.getTime())) return 'Không xác định';
      return end.toLocaleString('vi-VN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (e) {
      return endDateStr;
    }
  };

  // Lọc danh sách đợt báo cáo
  const safeCampaigns = Array.isArray(campaigns) ? campaigns : [];
  const filteredCampaigns = safeCampaigns.filter(cp => {
    if (!cp) return false;
    const titleStr = cp.title || '';
    const codeStr = cp.code || '';
    const creatorStr = cp.created_by_name || '';

    const matchSearch = !search || 
      titleStr.toLowerCase().includes(search.toLowerCase()) || 
      codeStr.toLowerCase().includes(search.toLowerCase()) ||
      creatorStr.toLowerCase().includes(search.toLowerCase());
    
    let isExpired = false;
    if (cp.end_date) {
      const end = new Date(cp.end_date);
      if (!isNaN(end.getTime())) {
        isExpired = new Date() > end;
      }
    }

    const matchStatus = statusFilter === 'all' || 
      (statusFilter === 'active' && !isExpired) || 
      (statusFilter === 'expired' && isExpired);

    return matchSearch && matchStatus;
  });

  return (
    <div>
      {/* Header & Controls */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
        <div>
          <h2 className="card-title" style={{ marginBottom: '2px' }}>Các Đợt Báo Cáo ({filteredCampaigns.length})</h2>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Quản lý và phân công nhiệm vụ thu thập dữ liệu biểu mẫu</div>
        </div>
        <button className="btn btn-primary" onClick={openAddModal} style={{ padding: '8px 14px', fontSize: '13px', whiteSpace: 'nowrap' }}>
          <Plus size={15} />
          Tạo đợt báo cáo mới
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="card" style={{ padding: '10px 14px', marginBottom: '16px', display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: '220px' }}>
          <Search size={16} style={{ position: 'absolute', left: '10px', top: '9px', color: 'var(--text-muted)' }} />
          <input
            type="text"
            className="form-control"
            placeholder="Tìm theo tên đợt, mã đợt hoặc người tạo..."
            style={{ paddingLeft: '34px', paddingRight: '10px', paddingTop: '6px', paddingBottom: '6px', fontSize: '13px' }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Filter size={14} style={{ color: 'var(--text-muted)' }} />
          <select
            className="form-control"
            style={{ width: '160px', padding: '6px 10px', fontSize: '13px' }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="active">Đang hoạt động</option>
            <option value="expired">Đã kết thúc (Khóa)</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div style={{ display: 'flex', padding: '60px 0', alignItems: 'center', justifyContent: 'center' }}>
          <Loader2 className="animate-spin" size={28} color="var(--primary)" />
        </div>
      ) : filteredCampaigns.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
          <FolderTree size={32} style={{ marginBottom: '12px', color: 'var(--text-muted)' }} />
          <div>{search || statusFilter !== 'all' ? 'Không tìm thấy đợt báo cáo nào phù hợp với bộ lọc.' : 'Chưa có đợt báo cáo nào. Hãy nhấn "Tạo đợt báo cáo mới" để thiết lập folder tổng.'}</div>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: '16px' }}>
          {filteredCampaigns.map(cp => {
            const isExpired = new Date() > new Date(cp.end_date);
            return (
              <div 
                key={cp.id} 
                className="card" 
                style={{ 
                  display: 'flex', 
                  flexDirection: 'column', 
                  justifyContent: 'space-between', 
                  padding: '16px', 
                  borderLeft: `4px solid ${isExpired ? 'var(--danger)' : 'var(--success)'}`,
                  transition: 'transform 0.15s ease, box-shadow 0.15s ease'
                }}
              >
                <div>
                  {/* Top Bar: Badge Trạng thái + Ngày tạo */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                    {getStatusBadge(cp.end_date)}
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' }}>
                      <Calendar size={12} />
                      {new Date(cp.created_at).toLocaleDateString('vi-VN')}
                    </span>
                  </div>
                  
                  {/* Title */}
                  <h3 
                    style={{ 
                      fontSize: '16px', 
                      fontWeight: 600, 
                      color: 'var(--text-title)', 
                      marginBottom: cp.description ? '6px' : '12px',
                      lineHeight: '1.4',
                      wordBreak: 'break-word'
                    }}
                    title={cp.title}
                  >
                    {cp.title}
                  </h3>
                  
                  {/* Description (Chỉ hiện khi có mô tả) */}
                  {cp.description && cp.description.trim() !== '' && (
                    <p 
                      style={{ 
                        fontSize: '12px', 
                        color: 'var(--text-muted)', 
                        marginBottom: '12px', 
                        overflow: 'hidden', 
                        textOverflow: 'ellipsis', 
                        whiteSpace: 'nowrap',
                        lineHeight: '1.4'
                      }}
                      title={cp.description}
                    >
                      {cp.description}
                    </p>
                  )}

                  {/* Compact Info Box */}
                  <div style={{ backgroundColor: 'var(--bg-app)', padding: '10px 12px', borderRadius: 'var(--radius-sm)', marginBottom: '14px', fontSize: '12px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '5px', whiteSpace: 'nowrap' }}>
                        <Clock size={13} /> Hạn nộp:
                      </span>
                      <span style={{ fontWeight: 600, color: isExpired ? 'var(--danger)' : 'var(--text-title)', whiteSpace: 'nowrap' }}>
                        {formatDeadline(cp.end_date)}
                      </span>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '5px', whiteSpace: 'nowrap' }}>
                        <FileSpreadsheet size={13} /> Biểu mẫu đính kèm:
                      </span>
                      <span style={{ fontWeight: 600, color: 'var(--text-title)', whiteSpace: 'nowrap' }}>
                        {cp.forms_count ?? (cp as any).campaign_forms?.length ?? 0} mẫu
                      </span>
                    </div>

                    {cp.created_by_name && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '4px', borderTop: '1px dashed var(--border-color)' }}>
                        <span style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '5px', whiteSpace: 'nowrap' }}>
                          <ShieldCheck size={13} /> Người tạo:
                        </span>
                        <span 
                          style={{ 
                            fontSize: '11px', 
                            fontWeight: 600, 
                            color: '#7c3aed', 
                            backgroundColor: '#f3e8ff', 
                            padding: '1px 6px', 
                            borderRadius: '4px',
                            whiteSpace: 'nowrap' 
                          }}
                        >
                          {cp.created_by_name}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Actions Footer */}
                <div style={{ display: 'flex', gap: '8px', borderTop: '1px solid var(--border-color)', paddingTop: '12px' }}>
                  <button 
                    className="btn btn-primary" 
                    style={{ flex: 1, padding: '7px 10px', fontSize: '13px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', whiteSpace: 'nowrap' }} 
                    onClick={() => navigate(`/campaigns/${cp.id}`)}
                  >
                    <Eye size={15} />
                    Chi tiết
                  </button>
                  
                  {cp.drive_folder_url && (
                    <a 
                      href={cp.drive_folder_url} 
                      target="_blank" 
                      rel="noopener noreferrer" 
                      className="btn btn-secondary" 
                      style={{ padding: '7px 12px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' }}
                      title="Mở thư mục trên Google Drive"
                    >
                      <ExternalLink size={13} />
                      Drive
                    </a>
                  )}

                  <button
                    className="btn btn-secondary"
                    style={{ padding: '7px 10px', color: 'var(--danger)' }}
                    title="Xóa đợt báo cáo"
                    onClick={() => setDeleteTarget(cp)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Campaign Modal */}
      {modalOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '600px' }}>
            <div className="modal-header">
              <h3 className="modal-title">Tạo Đợt Báo Cáo Mới (Folder Tổng)</h3>
              <button className="btn-close" onClick={() => setModalOpen(false)}>×</button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                {error && <div className="login-alert" style={{ marginBottom: '16px' }}>{error}</div>}
                
                <div className="form-group">
                  <label className="form-label">Tên đợt báo cáo *</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Ví dụ: Báo cáo dữ liệu hạ tầng nông thôn mới năm 2026"
                    value={title}
                    onChange={handleTitleChange}
                    disabled={submitting}
                    required
                  />
                  <small style={{ color: 'var(--text-muted)', fontSize: '11px', marginTop: '4px', display: 'block' }}>
                    * Hệ thống sẽ tự động tạo một Folder tổng trên Google Drive tương ứng với tên này.
                  </small>
                </div>



                <div className="form-group">
                  <label className="form-label">Thời hạn khóa chỉnh sửa (Deadline) *</label>
                  <input
                    type="datetime-local"
                    className="form-control"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    disabled={submitting}
                    required
                  />
                  <small style={{ color: 'var(--warning)', fontSize: '11px', marginTop: '4px', display: 'block', fontWeight: 500 }}>
                    ⚠️ Sau thời gian này, hệ thống sẽ tự động khóa mọi chỉnh sửa dữ liệu của cán bộ.
                  </small>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={submitting}>
                  Hủy bỏ
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? <Loader2 className="animate-spin" size={16} /> : 'Tạo đợt báo cáo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Delete Confirm Modal */}
      {deleteTarget && (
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
                Xác nhận xóa đợt báo cáo
              </h3>
              <p style={{ fontSize: '14px', color: 'var(--text-muted)', marginBottom: '8px', lineHeight: 1.6 }}>
                Bạn có chắc chắn muốn xóa đợt báo cáo:
              </p>
              <p style={{ fontSize: '16px', fontWeight: 600, color: 'var(--danger)', marginBottom: '16px' }}>
                "{deleteTarget.title}"
              </p>
              <div style={{
                backgroundColor: '#fef2f2', border: '1px solid #fecaca',
                borderRadius: 'var(--radius-sm)', padding: '12px', marginBottom: '24px',
                fontSize: '13px', color: '#991b1b', lineHeight: 1.5
              }}>
                ⚠️ Hành động này sẽ xóa toàn bộ dữ liệu liên quan (biểu mẫu, phân công, báo cáo đã nộp) và <strong>không thể hoàn tác</strong>.
              </div>
              <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
                <button
                  className="btn btn-secondary"
                  style={{ padding: '10px 28px', fontSize: '14px' }}
                  onClick={() => setDeleteTarget(null)}
                  disabled={deleting}
                >
                  Hủy bỏ
                </button>
                <button
                  className="btn btn-primary"
                  style={{
                    padding: '10px 28px', fontSize: '14px',
                    backgroundColor: 'var(--danger)', borderColor: 'var(--danger)'
                  }}
                  disabled={deleting}
                  onClick={async () => {
                    setDeleting(true);
                    try {
                      await api.delete(`/campaigns/${deleteTarget.id}/`);
                      setDeleteTarget(null);
                      fetchCampaigns();
                    } catch (err: any) {
                      showAlert('Lỗi', err.message || 'Không thể xóa đợt báo cáo.', 'error');
                    } finally {
                      setDeleting(false);
                    }
                  }}
                >
                  {deleting ? <Loader2 className="animate-spin" size={16} /> : <Trash2 size={16} />}
                  {deleting ? 'Đang xóa...' : 'Xóa vĩnh viễn'}
                </button>
              </div>
            </div>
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
    </div>
  );
}
