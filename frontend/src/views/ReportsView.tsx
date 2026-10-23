import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Calendar, CheckCircle2, CheckSquare, ExternalLink, Eye, FileSpreadsheet, FolderOpen, Loader2, MoreVertical, Plus, Search, Square, Trash2, Users } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../App';
import OperationToast from '../components/OperationToast';
import { getBatchStatusMeta, getBatchCounts, filterBatches, type BatchFilterKey } from '../utils/batchStatus';

type Organization = { id: number; code: string; name: string };
type Officer = { id: number; organization_id: number | null; first_name: string; last_name: string; username: string; email: string };
type Editor = { id: number; user: number; name: string; email: string; permission_status: string; permission_error: string };
type Report = {
  id: number; batch: number; batch_title?: string; batch_code?: string; start_date?: string; end_date?: string;
  organization: number; organization_name: string; organization_code: string;
  spreadsheet_url: string | null; status: string; progress_percent: number; completed_at: string | null;
  last_synced_at: string | null; sync_error: string; editors: Editor[];
};
type Batch = {
  id: number; title: string; code: string; description: string; template_spreadsheet_url: string | null;
  drive_folder_url: string | null; start_date: string; end_date: string; status: string; reports_count: number; completed_count: number;
  selected_organization_ids: number[]; organization_reports: Report[];
  updated_at: string;
};
type DeploymentWatch = { batchId: number; title: string; unitCount: number; startedAt: number };
type DeploymentNotice = DeploymentWatch & { type: 'success' | 'error' };

const reportStatuses: Record<string, string> = {
  PENDING: 'Đang tạo file', READY: 'Chưa nhập số liệu', IN_PROGRESS: 'Đang nhập', COMPLETED: 'Đã hoàn thành', OVERDUE: 'Quá hạn', SYNC_ERROR: 'Lỗi đồng bộ',
};
const formatCompactDate = (value?: string | null) => {
  if (!value) return '—';
  const d = new Date(value);
  if (isNaN(d.getTime())) return '—';
  const dateStr = d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const timeStr = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  return `${timeStr} ${dateStr}`;
};
const formatForInput = (val?: string | null) => {
  if (!val) return '';
  const d = new Date(val);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

function ReportsView() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdmin = user?.role === 'ADMIN' || user?.role === 'SUB_ADMIN';
  const [batches, setBatches] = useState<Batch[]>([]);
  const [myReports, setMyReports] = useState<Report[]>([]);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [officers, setOfficers] = useState<Officer[]>([]);
  const [loading, setLoading] = useState(true);
  const [openCreate, setOpenCreate] = useState(false);
  const [setupBatch, setSetupBatch] = useState<Batch | null>(null);
  const [batchToDelete, setBatchToDelete] = useState<Batch | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [batchFilter, setBatchFilter] = useState<BatchFilterKey>('all');
  const [batchTitle, setBatchTitle] = useState('');
  const [templateUrl, setTemplateUrl] = useState('');
  const [newStartDate, setNewStartDate] = useState('');
  const [newEndDate, setNewEndDate] = useState('');
  const [orgSearch, setOrgSearch] = useState('');
  const [selectedOrganizations, setSelectedOrganizations] = useState<number[]>([]);
  const [selectedEditors, setSelectedEditors] = useState<Record<number, number[]>>({});
  const [creatingSkeleton, setCreatingSkeleton] = useState(false);
  const [skeletonSuccess, setSkeletonSuccess] = useState(false);
  const [deploymentWatch, setDeploymentWatch] = useState<DeploymentWatch | null>(null);
  const [deploymentNotice, setDeploymentNotice] = useState<DeploymentNotice | null>(null);
  const [activeMenuBatchId, setActiveMenuBatchId] = useState<number | null>(null);

  useEffect(() => {
    if (!activeMenuBatchId) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.compact-batch-action-wrap')) {
        setActiveMenuBatchId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveMenuBatchId(null);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeMenuBatchId]);

  const load = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      if (isAdmin) {
        const [batchData, setupData] = await Promise.all([
          api.get('/report-batches/'), api.get('/report-batches/setup-data/'),
        ]);
        setBatches(batchData.results || batchData || []);
        setOrganizations(setupData.organizations || []);
        setOfficers(setupData.users || []);
      } else {
        const data = await api.get('/organization-reports/');
        setMyReports(data.results || data || []);
      }
    } catch (err: any) {
      setError(err.message || 'Không thể tải dữ liệu báo cáo.');
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!isAdmin || (!deploymentWatch && !batches.some(batch => !batch.drive_folder_url || batch.status === 'DEPLOYING'))) return;
    const timer = window.setInterval(() => load(false), 2000);
    return () => window.clearInterval(timer);
  }, [batches, deploymentWatch, isAdmin, load]);

  useEffect(() => {
    if (!deploymentWatch) return;
    const batch = batches.find(item => item.id === deploymentWatch.batchId);
    if (!batch) return;
    const stillCreating = batch.organization_reports.some(report => report.status === 'PENDING');
    if (batch.status === 'ACTIVE' && batch.reports_count > 0 && !stillCreating) {
      setDeploymentNotice({ ...deploymentWatch, type: 'success' });
      setDeploymentWatch(null);
    } else if (batch.status === 'FAILED' && !stillCreating) {
      setDeploymentNotice({ ...deploymentWatch, type: 'error' });
      setDeploymentWatch(null);
    }
  }, [batches, deploymentWatch]);

  const officersByOrg = useMemo(() => officers.reduce<Record<number, Officer[]>>((groups, officer) => {
    if (officer.organization_id) (groups[officer.organization_id] ||= []).push(officer);
    return groups;
  }, {}), [officers]);

  const eligibleOrganizations = useMemo(
    () => organizations.filter(organization => (officersByOrg[organization.id] || []).length > 0),
    [organizations, officersByOrg],
  );

  const toggleOrganization = (organizationId: number) => {
    setSelectedOrganizations(prev => {
      if (prev.includes(organizationId)) {
        const next = prev.filter(id => id !== organizationId);
        setSelectedEditors(current => { const copy = { ...current }; delete copy[organizationId]; return copy; });
        return next;
      }
      setSelectedEditors(current => ({ ...current, [organizationId]: (officersByOrg[organizationId] || []).map(item => item.id) }));
      return [...prev, organizationId];
    });
  };

  const visibleOrganizations = useMemo(() => {
    const q = orgSearch.trim().toLowerCase();
    if (!q) return eligibleOrganizations;
    return eligibleOrganizations.filter(o => o.name.toLowerCase().includes(q) || o.code.toLowerCase().includes(q));
  }, [eligibleOrganizations, orgSearch]);

  const selectAll = () => {
    const targetOrgs = orgSearch.trim() ? visibleOrganizations : eligibleOrganizations;
    const targetIds = targetOrgs.map(org => org.id);
    setSelectedOrganizations(prev => Array.from(new Set([...prev, ...targetIds])));
    setSelectedEditors(current => {
      const updated = { ...current };
      targetIds.forEach(id => {
        updated[id] = (officersByOrg[id] || []).map(o => o.id);
      });
      return updated;
    });
  };

  const deselectAll = () => {
    if (orgSearch.trim()) {
      const targetIds = new Set(visibleOrganizations.map(o => o.id));
      setSelectedOrganizations(prev => prev.filter(id => !targetIds.has(id)));
      setSelectedEditors(current => {
        const copy = { ...current };
        targetIds.forEach(id => delete copy[id]);
        return copy;
      });
    } else {
      setSelectedOrganizations([]);
      setSelectedEditors({});
    }
  };

  const createBatch = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!newStartDate || !newEndDate) return setError('Hãy nhập đầy đủ thời gian bắt đầu và kết thúc.');
    if (new Date(newEndDate) <= new Date(newStartDate)) {
      return setError('Thời gian kết thúc phải sau thời gian bắt đầu.');
    }
    setSubmitting(true); setError('');
    try {
      await api.post('/report-batches/', {
        title: batchTitle.trim(),
        start_date: new Date(newStartDate).toISOString(),
        end_date: new Date(newEndDate).toISOString(),
      });
      setOpenCreate(false);
      setBatchTitle('');
      setNewStartDate('');
      setNewEndDate('');
      await load();
    } catch (err: any) {
      setError(err.message || 'Không thể tạo đợt báo cáo.');
    } finally { setSubmitting(false); }
  };

  const deployBatch = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!setupBatch) return;
    if (!selectedOrganizations.length) return setError('Hãy chọn ít nhất một đơn vị báo cáo.');
    const missingEditors = selectedOrganizations.some(id => !(selectedEditors[id] || []).length);
    if (missingEditors) return setError('Mỗi đơn vị được chọn phải có ít nhất một cán bộ để nhận quyền.');
    const deployingBatchId = setupBatch.id;
    setSubmitting(true); setError('');
    try {
      await api.post(`/report-batches/${setupBatch.id}/configure-template/`, {
        template_url: templateUrl.trim(),
      });
      await api.post(`/report-batches/${setupBatch.id}/deploy/`, {
        assignments: selectedOrganizations.map(organization_id => ({ organization_id, editor_ids: selectedEditors[organization_id] })),
      });
      setDeploymentWatch({
        batchId: setupBatch.id,
        title: setupBatch.title,
        unitCount: selectedOrganizations.length,
        startedAt: Date.now(),
      });
      setSelectedOrganizations([]); setSelectedEditors({});
      setSetupBatch(null);
      setTemplateUrl('');
      navigate(`/reports/${deployingBatchId}`);
    } catch (err: any) {
      setError(err.message || 'Không thể thiết lập file tổng hoặc tạo file theo đơn vị.');
    } finally { setSubmitting(false); }
  };

  const createSkeleton = async () => {
    if (!setupBatch) return;
    if (!selectedOrganizations.length) return setError('Hãy chọn ít nhất một đơn vị trước khi tạo khung mẫu.');
    setCreatingSkeleton(true);
    setError('');
    setSkeletonSuccess(false);
    try {
      const res = await api.post(`/report-batches/${setupBatch.id}/create-skeleton/`, {
        organization_ids: selectedOrganizations,
      });
      if (res?.template_url) {
        setTemplateUrl(res.template_url);
        setSkeletonSuccess(true);
      }
      await load();
    } catch (err: any) {
      setError(err.data?.detail || err.message || 'Không thể tạo file tổng từ khung mẫu.');
    } finally {
      setCreatingSkeleton(false);
    }
  };

  const openBatchSetup = (batch: Batch) => {
    const restoredOrganizations = (batch.selected_organization_ids || []).filter(
      organizationId => (officersByOrg[organizationId] || []).length > 0,
    );
    const restoredEditors = restoredOrganizations.reduce<Record<number, number[]>>((result, organizationId) => {
      result[organizationId] = (officersByOrg[organizationId] || []).map(officer => officer.id);
      return result;
    }, {});
    setError('');
    setSkeletonSuccess(false);
    setCreatingSkeleton(false);
    setTemplateUrl(batch.template_spreadsheet_url || '');
    setOrgSearch('');
    setSelectedOrganizations(restoredOrganizations);
    setSelectedEditors(restoredEditors);
    setSetupBatch(batch);
  };

  const openCreateBatch = () => {
    const start = new Date();
    start.setSeconds(0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    setError('');
    setBatchTitle('');
    setNewStartDate(formatForInput(start.toISOString()));
    setNewEndDate(formatForInput(end.toISOString()));
    setOpenCreate(true);
  };

  const confirmDeleteBatch = async () => {
    if (!batchToDelete) return;
    setDeleting(true);
    setError('');
    try {
      await api.delete(`/report-batches/${batchToDelete.id}/`);
      setBatchToDelete(null);
      await load();
    } catch (err: any) {
      setError(err.message || 'Không thể xóa đợt báo cáo.');
    } finally {
      setDeleting(false);
    }
  };

  const batchCounts = useMemo(() => getBatchCounts(batches), [batches]);

  const filteredBatches = useMemo(() => {
    return filterBatches(batches, batchFilter, searchQuery);
  }, [batchFilter, batches, searchQuery]);


  const activeBatches = useMemo(() => {
    return filteredBatches.filter(b => getBatchStatusMeta(b).category !== 'ended');
  }, [filteredBatches]);

  const endedBatches = useMemo(() => {
    return filteredBatches.filter(b => getBatchStatusMeta(b).category === 'ended');
  }, [filteredBatches]);

  const renderCompactBatchCard = (batch: Batch) => {
    const meta = getBatchStatusMeta(batch);
    const isMenuOpen = activeMenuBatchId === batch.id;

    return (
      <div
        key={batch.id}
        className={`compact-batch-card card-${meta.category} ${isMenuOpen ? 'menu-open' : ''}`}
        style={{ zIndex: isMenuOpen ? 100 : undefined }}
      >
        {/* Header: Title + Status Badge + 3-dots Menu */}
        <div className="compact-batch-header">
          <div className="compact-batch-title-wrap">
            <h4 className="compact-batch-title" title={batch.title}>
              {batch.reports_count > 0 ? (
                <Link to={`/reports/${batch.id}`}>{batch.title}</Link>
              ) : (
                <span
                  style={{ cursor: 'pointer' }}
                  onClick={() => openBatchSetup(batch)}
                >
                  {batch.title}
                </span>
              )}
            </h4>
            <div className="compact-batch-title-tooltip">
              {batch.title}
            </div>
          </div>

          {/* Badge trạng thái ngang hàng với tên đợt báo cáo */}
          <span className={`batch-status-badge ${meta.badgeClass}`}>
            <span
              className={`batch-status-dot ${meta.key === 'ACTIVE' ? 'pulse' : ''}`}
              style={{ backgroundColor: meta.dotColor }}
            />
            {meta.label}
          </span>

          {/* 3-dots action menu */}
          <div className="compact-batch-action-wrap">
            <button
              type="button"
              className={`btn-batch-more ${isMenuOpen ? 'active' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setActiveMenuBatchId(isMenuOpen ? null : batch.id);
              }}
              title="Tùy chọn thao tác"
              aria-label="Thao tác"
            >
              <MoreVertical size={16} />
            </button>

            {isMenuOpen && (
              <div className="batch-action-popover" onClick={(e) => e.stopPropagation()}>
                {batch.reports_count === 0 ? (
                  <button
                    type="button"
                    className="batch-popover-item item-primary"
                    onClick={() => {
                      setActiveMenuBatchId(null);
                      openBatchSetup(batch);
                    }}
                  >
                    <Plus size={15} /> Thiết lập file tổng
                  </button>
                ) : (
                  <Link
                    to={`/reports/${batch.id}`}
                    className="batch-popover-item item-primary"
                    onClick={() => setActiveMenuBatchId(null)}
                  >
                    <Eye size={15} /> Xem chi tiết
                  </Link>
                )}

                {batch.drive_folder_url ? (
                  <a
                    href={batch.drive_folder_url}
                    target="_blank"
                    rel="noreferrer"
                    className="batch-popover-item"
                    onClick={() => setActiveMenuBatchId(null)}
                  >
                    <FolderOpen size={15} color="#d97706" /> Thư mục Drive
                  </a>
                ) : (
                  <span className="batch-popover-item" style={{ color: 'var(--text-muted)', cursor: 'default' }}>
                    <Loader2 className="animate-spin" size={14} /> Đang tạo Drive...
                  </span>
                )}

                <div className="batch-popover-divider" />

                <button
                  type="button"
                  className="batch-popover-item item-danger"
                  onClick={() => {
                    setActiveMenuBatchId(null);
                    setBatchToDelete(batch);
                  }}
                >
                  <Trash2 size={15} /> Xóa đợt báo cáo
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Dòng 2: Hạn hoàn thành & Tiến độ nộp cùng một hàng */}
        <div className="compact-batch-footer-row">
          <div className="compact-batch-deadline-text">
            <span>Hạn: <strong>{formatCompactDate(batch.end_date)}</strong></span>
            {meta.category === 'active' && meta.deadlineLabel && (
              <span className={`officer-deadline-chip chip-${meta.deadlineType}`}>
                {meta.deadlineLabel}
              </span>
            )}
          </div>

          {batch.reports_count > 0 ? (
            <div className="compact-batch-progress-inline">
              <span className="compact-batch-progress-text">
                Tiến độ: <strong>{batch.completed_count}/{batch.reports_count}</strong>
              </span>
              <div className="compact-batch-mini-bar-wrap">
                <div className="batch-progress-track mini">
                  <div
                    className="batch-progress-fill"
                    style={{
                      width: `${meta.progressPercent}%`,
                      backgroundColor: meta.borderColor,
                    }}
                  />
                </div>
                <span className="compact-batch-percent" style={{ color: meta.borderColor }}>
                  {meta.progressPercent}%
                </span>
              </div>
            </div>
          ) : (
            <div className="compact-batch-unconfigured-text">
              Chưa thiết lập
            </div>
          )}
        </div>
      </div>
    );
  };

  const skeletonAlreadyCreated = Boolean(skeletonSuccess || setupBatch?.template_spreadsheet_url);

  if (loading) return <div style={{ display: 'flex', justifyContent: 'center', padding: '80px' }}><Loader2 className="animate-spin" size={32} /></div>;

  const operationToasts = <div className="operation-toast-stack">
    {error && <OperationToast variant="error" title="Không thể thực hiện thao tác" message={error} onClose={() => setError('')} />}
    {deploymentNotice && <OperationToast
      variant={deploymentNotice.type}
      title={deploymentNotice.type === 'success' ? 'Tạo file thành công' : 'Có lỗi khi tạo file'}
      message={deploymentNotice.type === 'success'
        ? `Đã tạo và giao file cho ${deploymentNotice.unitCount} đơn vị trong đợt “${deploymentNotice.title}”.`
        : `Một hoặc nhiều file trong đợt “${deploymentNotice.title}” chưa được tạo thành công.`}
      action={<Link className="operation-toast-action" to={`/reports/${deploymentNotice.batchId}`} onClick={() => setDeploymentNotice(null)}>Xem chi tiết</Link>}
      onClose={() => setDeploymentNotice(null)}
    />}
  </div>;

  if (!isAdmin) {
    return (
      <div className="reports-page">
        {operationToasts}
        <div className="page-header reports-page-header">
          <div>
            <h2>Báo cáo của đơn vị</h2>
            <p>Danh sách các file biểu mẫu đã được cấp quyền chỉnh sửa cho Gmail của bạn.</p>
          </div>
        </div>
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <table className="table">
            <thead>
              <tr>
                <th>Tên đợt báo cáo</th>
                <th>Đơn vị</th>
                <th>Hạn hoàn thành</th>
                <th>Trạng thái</th>
                <th style={{ textAlign: 'right' }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {myReports.length ? myReports.map(report => {
                const isCompleted = report.status === 'COMPLETED';
                return (
                  <tr key={report.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <FileSpreadsheet size={18} color="var(--primary)" />
                        <strong>{report.batch_title || `Đợt báo cáo #${report.batch}`}</strong>
                      </div>
                    </td>
                    <td>{report.organization_name}</td>
                    <td>{report.end_date ? new Date(report.end_date).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}</td>
                    <td>
                      <span className={`officer-status-badge ${isCompleted ? 'badge-done' : report.status === 'IN_PROGRESS' ? 'badge-progress' : report.status === 'OVERDUE' ? 'badge-overdue' : 'badge-ready'}`}>
                        {isCompleted && <CheckCircle2 size={13} />}
                        {reportStatuses[report.status] || report.status}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      {report.status !== 'PENDING' && report.spreadsheet_url ? (
                        <a 
                          className="btn btn-primary btn-sm" 
                          target="_blank" 
                          rel="noreferrer" 
                          href={report.spreadsheet_url}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                        >
                          <ExternalLink size={14} /> Mở file Google Sheets
                        </a>
                      ) : (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--text-muted)' }}>
                          <Loader2 className="animate-spin" size={14} /> Đang tạo file...
                        </span>
                      )}
                    </td>
                  </tr>
                );
              }) : (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>
                    <FileSpreadsheet size={36} style={{ opacity: 0.4, marginBottom: 8 }} />
                    <div>Chưa có báo cáo nào được giao cho Gmail này.</div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="reports-page">
      {operationToasts}
      <div className="page-header reports-page-header">
        <div>
          <h2>Báo cáo theo đơn vị</h2>
          <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: '13.5px' }}>
            Theo dõi và quản lý danh sách các đợt thu thập biểu mẫu của các đơn vị hành chính.
          </p>
        </div>
        <button className="btn btn-primary" onClick={openCreateBatch}>
          <Plus size={17} /> Tạo đợt báo cáo
        </button>
      </div>

      {/* Tabs lọc trạng thái và ô tìm kiếm */}
      <div className="reports-toolbar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
        <div className="batch-filter-tabs">
          <button
            type="button"
            className={`batch-filter-tab ${batchFilter === 'all' ? 'active' : ''}`}
            onClick={() => setBatchFilter('all')}
          >
            <span>Tất cả</span>
            <span className="batch-tab-badge badge-all">{batchCounts.all}</span>
          </button>
          <button
            type="button"
            className={`batch-filter-tab ${batchFilter === 'active' ? 'active' : ''}`}
            onClick={() => setBatchFilter('active')}
          >
            <span>Đang thực hiện</span>
            <span className="batch-tab-badge badge-active">{batchCounts.active}</span>
          </button>
          <button
            type="button"
            className={`batch-filter-tab ${batchFilter === 'ended' ? 'active' : ''}`}
            onClick={() => setBatchFilter('ended')}
          >
            <span>Đã kết thúc</span>
            <span className="batch-tab-badge badge-ended">{batchCounts.ended}</span>
          </button>
          {batchCounts.setup > 0 && (
            <button
              type="button"
              className={`batch-filter-tab ${batchFilter === 'setup' ? 'active' : ''}`}
              onClick={() => setBatchFilter('setup')}
            >
              <span>Chưa thiết lập</span>
              <span className="batch-tab-badge badge-setup">{batchCounts.setup}</span>
            </button>
          )}
        </div>

        <div className="reports-search" style={{ minWidth: 260 }}>
          <Search size={16} />
          <input
            type="search"
            placeholder="Tìm theo tên hoặc mã đợt báo cáo..."
            value={searchQuery}
            onChange={event => setSearchQuery(event.target.value)}
          />
        </div>
      </div>

      {batches.length === 0 ? (
        <section className="reports-empty-state">
          <div className="reports-empty-icon"><FileSpreadsheet size={32} /></div>
          <h3>Chưa có đợt báo cáo</h3>
          <p>Chọn “Tạo đợt báo cáo” ở phía trên để bắt đầu.</p>
        </section>
      ) : filteredBatches.length === 0 ? (
        <section className="reports-empty-state reports-empty-compact">
          <Search size={28} />
          <h3>Không tìm thấy đợt báo cáo</h3>
          <p>Hãy thay đổi từ khóa hoặc điều kiện lọc trạng thái.</p>
        </section>
      ) : batchFilter === 'all' ? (
        /* CHẾ ĐỘ TẤT CẢ: HIỂN THỊ 2 CỘT ĐANG THỰC HIỆN VÀ ĐÃ THỰC HIỆN */
        <div className="batch-board-grid">
          {/* Cột 1: Đang thực hiện */}
          <div className="batch-board-column">
            <div className="batch-board-column-header column-active">
              <h3 className="batch-board-column-title">
                Đang thực hiện
              </h3>
              <span className="batch-tab-badge badge-active">{activeBatches.length}</span>
            </div>
            <div className="batch-board-column-body">
              {activeBatches.length > 0 ? (
                activeBatches.map(batch => renderCompactBatchCard(batch))
              ) : (
                <div className="batch-board-column-empty">
                  Không có đợt báo cáo nào đang thực hiện.
                </div>
              )}
            </div>
          </div>

          {/* Cột 2: Đã thực hiện */}
          <div className="batch-board-column">
            <div className="batch-board-column-header column-ended">
              <h3 className="batch-board-column-title">
                Đã thực hiện
              </h3>
              <span className="batch-tab-badge badge-ended">{endedBatches.length}</span>
            </div>
            <div className="batch-board-column-body">
              {endedBatches.length > 0 ? (
                endedBatches.map(batch => renderCompactBatchCard(batch))
              ) : (
                <div className="batch-board-column-empty">
                  Chưa có đợt báo cáo nào đã kết thúc.
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* CHẾ ĐỘ LỌC THEO TAB */
        <div className="batch-board-column" style={{ maxWidth: '100%' }}>
          <div className={`batch-board-column-header ${batchFilter === 'active' ? 'column-active' : batchFilter === 'ended' ? 'column-ended' : ''}`}>
            <h3 className="batch-board-column-title">
              {batchFilter === 'active' ? 'Đang thực hiện' : batchFilter === 'ended' ? 'Đã thực hiện' : 'Chưa thiết lập file tổng'}
            </h3>
            <span className={`batch-tab-badge badge-${batchFilter}`}>
              {filteredBatches.length}
            </span>
          </div>
          <div className="batch-board-column-body">
            {filteredBatches.length > 0 ? (
              filteredBatches.map(batch => renderCompactBatchCard(batch))
            ) : (
              <div className="batch-board-column-empty">
                Không tìm thấy đợt báo cáo nào.
              </div>
            )}
          </div>
        </div>
      )}

    {openCreate && <div className="modal-overlay"><div className="modal-content" style={{ width: 'min(560px, 94vw)' }}>
      <div className="modal-header"><h3 className="modal-title">Tạo đợt báo cáo</h3><button className="modal-close" onClick={() => setOpenCreate(false)}>×</button></div>
      <form onSubmit={createBatch}><div className="modal-body">
        <div className="form-group"><label className="form-label">Tên đợt báo cáo</label><input required autoFocus className="form-control" placeholder="Ví dụ: Tổng hợp số liệu năm 2026" value={batchTitle} onChange={e => setBatchTitle(e.target.value)} /><small>Hệ thống sẽ tự tạo một thư mục riêng trên Google Drive. Sau đó bạn tạo file Google Sheet tổng trong thư mục này.</small></div>
        <div className="batch-setup-grid">
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label"><Calendar size={15} /> Thời gian bắt đầu</label>
            <input required type="datetime-local" className="form-control" value={newStartDate} onChange={e => setNewStartDate(e.target.value)} />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label"><Calendar size={15} /> Thời gian kết thúc</label>
            <input required type="datetime-local" className="form-control" value={newEndDate} onChange={e => setNewEndDate(e.target.value)} />
          </div>
        </div>
      </div><div className="modal-footer"><button type="button" className="btn btn-secondary" onClick={() => setOpenCreate(false)}>Hủy</button><button className="btn btn-primary" disabled={submitting || !batchTitle.trim() || !newStartDate || !newEndDate}>{submitting ? <Loader2 className="animate-spin" size={16} /> : <Plus size={16} />} Tạo đợt báo cáo</button></div></form>
    </div></div>}

    {setupBatch && <div className="modal-overlay"><div className="modal-content" style={{ width: 'min(1240px, 96vw)', maxHeight: '92vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      <div className="modal-header"><h3 className="modal-title">Thiết lập file tổng — {setupBatch.title}</h3><button className="modal-close" onClick={() => setSetupBatch(null)}>×</button></div>
      <form onSubmit={deployBatch} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}><div className="modal-body" style={{ overflowY: 'auto', flex: 1 }}>
        <div className="form-group" style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
            <label className="form-label" style={{ marginBottom: 0 }}>Link file tổng Google Sheets</label>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--primary)', borderColor: 'var(--primary)' }}
              onClick={createSkeleton}
              disabled={creatingSkeleton || submitting || selectedOrganizations.length === 0 || skeletonAlreadyCreated}
              title={skeletonAlreadyCreated
                ? 'Khung mẫu đã được tạo'
                : selectedOrganizations.length ? 'Tạo tab DS theo các đơn vị đã chọn' : 'Hãy chọn đơn vị báo cáo trước'}
            >
              {creatingSkeleton ? <><Loader2 className="animate-spin" size={15} /> Đang tạo khung mẫu...</> : skeletonAlreadyCreated ? 'Đã tạo khung mẫu' : 'Sử dụng khung mẫu'}
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              required
              type="url"
              className="form-control"
              placeholder="https://docs.google.com/spreadsheets/d/..."
              value={templateUrl}
              onChange={e => { setTemplateUrl(e.target.value); setSkeletonSuccess(false); }}
            />
            {templateUrl && (
              <a
                href={templateUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-secondary"
                style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 6 }}
                title="Mở file Google Sheets trên tab mới"
              >
                <ExternalLink size={15} /> Mở Sheet
              </a>
            )}
          </div>
          {skeletonSuccess && (
            <div style={{
              marginTop: 10,
              padding: '10px 14px',
              borderRadius: '6px',
              background: '#ecfdf5',
              border: '1px solid #a7f3d0',
              color: '#065f46',
              fontSize: 13,
              lineHeight: 1.5,
              display: 'flex',
              alignItems: 'flex-start',
              gap: 8,
            }}>
              <CheckCircle2 size={18} style={{ color: '#059669', flexShrink: 0, marginTop: 1 }} />
              <strong>Đã tạo file tổng thành công!</strong>
            </div>
          )}
        </div>

        <div className="org-selection-section">
          <div className="org-selection-header">
            <div className="org-selection-title-wrap">
              <h4 className="org-selection-title">
                <Users size={17} style={{ color: 'var(--primary)' }} /> Chọn đơn vị báo cáo
              </h4>
              <span className="org-selection-count-badge">
                Đã chọn {selectedOrganizations.length}/{eligibleOrganizations.length} đơn vị
              </span>
            </div>
            <div className="org-selection-actions">
              {eligibleOrganizations.length > 6 && (
                <div className="org-search-box">
                  <Search size={14} />
                  <input
                    type="text"
                    className="org-search-input"
                    placeholder="Tìm đơn vị..."
                    value={orgSearch}
                    onChange={e => setOrgSearch(e.target.value)}
                  />
                </div>
              )}
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={selectAll}
                title="Chọn tất cả đơn vị"
              >
                <CheckSquare size={14} /> Chọn tất cả
              </button>
              {selectedOrganizations.length > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={deselectAll}
                  title="Bỏ chọn tất cả đơn vị"
                >
                  <Square size={14} /> Bỏ chọn
                </button>
              )}
            </div>
          </div>

          <div className="org-boxes-container">
            {visibleOrganizations.length === 0 ? (
              <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>
                Không tìm thấy đơn vị nào phù hợp với từ khóa "{orgSearch}".
              </div>
            ) : (
              visibleOrganizations.map(org => {
                const isSelected = selectedOrganizations.includes(org.id);
                const orgOfficers = officersByOrg[org.id] || [];

                return (
                  <div
                    key={org.id}
                    className={`org-select-box ${isSelected ? 'selected' : ''}`}
                    onClick={() => toggleOrganization(org.id)}
                  >
                    <div className="org-select-box-header">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        readOnly
                        style={{ pointerEvents: 'none' }}
                      />
                      <div className="org-select-box-info">
                        <div className="org-select-box-name" title={org.name}>{org.name}</div>
                      </div>
                      <span className="org-select-box-badge has-officer">
                        {orgOfficers.length} cán bộ
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div><div className="modal-footer"><button type="button" className="btn btn-secondary" onClick={() => setSetupBatch(null)}>Hủy</button><button className="btn btn-primary" disabled={submitting}>{submitting ? <Loader2 className="animate-spin" size={16} /> : <CheckCircle2 size={16} />} Tạo file theo đơn vị</button></div></form>
    </div></div>}

    {batchToDelete && (
      <div className="modal-overlay">
        <div className="modal-content" style={{ width: 'min(480px, 94vw)' }}>
          <div className="modal-header">
            <h3 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--danger)' }}>
              <AlertTriangle size={20} /> Xác nhận xóa đợt báo cáo
            </h3>
            <button className="modal-close" onClick={() => !deleting && setBatchToDelete(null)}>×</button>
          </div>
          <div className="modal-body">
            <p style={{ fontSize: 14, lineHeight: 1.5, marginBottom: 12 }}>
              Bạn có chắc chắn muốn xóa đợt báo cáo <strong>"{batchToDelete.title}"</strong> không?
            </p>
            {batchToDelete.reports_count > 0 && (
              <div style={{ background: 'var(--warning-light)', color: '#92400e', padding: '10px 14px', borderRadius: '6px', fontSize: 13, marginBottom: 12 }}>
                Đợt báo cáo này hiện đang có <strong>{batchToDelete.reports_count}</strong> file báo cáo của các đơn vị.
              </div>
            )}
            <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: 0 }}>
              Hành động này sẽ xóa vĩnh viễn đợt báo cáo trên hệ thống, đồng thời <strong>xóa thư mục và các tệp liên quan trên Google Drive</strong>. Thao tác này không thể hoàn tác.
            </p>
          </div>
          <div className="modal-footer">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setBatchToDelete(null)}
              disabled={deleting}
            >
              Hủy
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={confirmDeleteBatch}
              disabled={deleting}
            >
              {deleting ? <Loader2 className="animate-spin" size={16} /> : <Trash2 size={16} />} Xác nhận xóa
            </button>
          </div>
        </div>
      </div>
    )}
  </div>
  );
}

export default ReportsView;
