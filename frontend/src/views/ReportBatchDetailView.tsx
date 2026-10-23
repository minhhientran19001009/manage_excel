import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, Building2, CheckCircle2, Clock3, ExternalLink, Loader2, LockKeyhole, Mail, RefreshCw, RotateCcw, Search, Trash2 } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import OperationToast from '../components/OperationToast';

type Editor = { id: number; name: string; email: string; permission_status: string; permission_error: string };
type Report = {
  id: number;
  organization_name: string;
  organization_code: string;
  spreadsheet_url: string | null;
  status: string;
  progress_percent: number;
  completed_at: string | null;
  last_synced_at: string | null;
  sync_error: string;
  access_lock_status: 'WRITABLE' | 'LOCKING' | 'LOCKED' | 'FAILED';
  access_locked_at: string | null;
  access_lock_error: string;
  editors: Editor[];
};
type SyncRun = {
  id: number;
  status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'PARTIAL' | 'FAILED';
  total_reports: number;
  processed_reports: number;
  succeeded_reports: number;
  failed_reports: number;
  progress_percent: number;
  error_message: string;
  started_at: string | null;
  created_at: string;
};
type RefreshNotice = { total: number; succeeded: number; failed: number; status: SyncRun['status']; error: string };
type DeploymentProgress = {
  status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'PARTIAL';
  total_reports: number;
  processed_reports: number;
  succeeded_reports: number;
  failed_reports: number;
  pending_reports: number;
  progress_percent: number;
};
type Batch = {
  id: number;
  title: string;
  status: string;
  start_date: string | null;
  end_date: string | null;
  drive_folder_url: string | null;
  template_spreadsheet_url: string | null;
  reports_count: number;
  completed_count: number;
  organization_reports: Report[];
  updated_at: string;
};

const batchStatuses: Record<string, string> = {
  DRAFT: 'Chưa thiết lập', DEPLOYING: 'Đang tạo file', ACTIVE: 'Đang hoạt động', FAILED: 'Có lỗi', CLOSED: 'Đã kết thúc',
};
const reportStatuses: Record<string, string> = {
  PENDING: 'Đang tạo file', READY: 'Chưa nhập số liệu', IN_PROGRESS: 'Đang nhập', COMPLETED: 'Đã hoàn thành', OVERDUE: 'Quá hạn', SYNC_ERROR: 'Lỗi tạo file',
};
const dateValue = (value: string | null) => value ? new Date(value).toLocaleString('vi-VN') : '—';

const accessLockState = (report: Report) => {
  if (report.access_lock_status === 'LOCKED') return <span className="unit-meta-lock" title="Cán bộ chỉ còn quyền xem"><LockKeyhole size={13} /> Đã khóa chỉnh sửa</span>;
  if (report.access_lock_status === 'LOCKING') return <span className="unit-meta-lock is-locking"><Loader2 className="animate-spin" size={13} /> Đang khóa quyền</span>;
  if (report.access_lock_status === 'FAILED') return <span className="unit-meta-error" title={report.access_lock_error}><AlertTriangle size={13} /> Khóa quyền thất bại</span>;
  return null;
};

export default function ReportBatchDetailView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [batch, setBatch] = useState<Batch | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshJob, setRefreshJob] = useState<SyncRun | null>(null);
  const [refreshNotice, setRefreshNotice] = useState<RefreshNotice | null>(null);
  const [deploymentNotice, setDeploymentNotice] = useState<DeploymentProgress | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const activeBatchId = batch?.id;
  const activeSyncRunId = refreshJob?.id;
  const activeSyncRunStatus = refreshJob?.status;

  const load = useCallback(async (showLoading = true) => {
    if (!id) return;
    if (showLoading) setLoading(true);
    try {
      const data = await api.get(`/report-batches/${id}/`);
      setBatch(data);
    } catch (err: any) {
      setError(err.message || 'Không thể tải chi tiết đợt báo cáo.');
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!batch?.organization_reports.some(report => report.status === 'PENDING')) return;
    const timer = window.setInterval(() => load(false), 3000);
    return () => window.clearInterval(timer);
  }, [batch, load]);

  useEffect(() => {
    if (!activeBatchId || batch?.status !== 'DEPLOYING') return;
    let cancelled = false;
    const poll = async () => {
      try {
        const progress: DeploymentProgress = await api.get(`/report-batches/${activeBatchId}/deployment-progress/`);
        if (cancelled) return;
        if (['COMPLETED', 'PARTIAL'].includes(progress.status)) {
          setDeploymentNotice(progress);
          await load(false);
        }
      } catch (err: any) {
        if (!cancelled) setError(err.data?.detail || err.message || 'Không thể lấy tiến độ tạo file.');
      }
    };
    void poll();
    const timer = window.setInterval(poll, 2000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [activeBatchId, batch?.status, load]);

  useEffect(() => {
    if (!activeBatchId || !activeSyncRunId || !activeSyncRunStatus || !['PENDING', 'RUNNING'].includes(activeSyncRunStatus)) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const run: SyncRun = await api.get(`/report-batches/${activeBatchId}/sync-progress/?run_id=${activeSyncRunId}`);
        if (cancelled) return;
        setRefreshJob(run);
        await load(false);
        if (['COMPLETED', 'PARTIAL', 'FAILED'].includes(run.status)) {
          setRefreshNotice({
            total: run.total_reports,
            succeeded: run.succeeded_reports,
            failed: run.failed_reports,
            status: run.status,
            error: run.error_message,
          });
          setRefreshJob(null);
          setWorking(false);
        }
      } catch (err: any) {
        if (!cancelled) {
          setError(err.data?.detail || err.message || 'Không thể lấy tiến độ cập nhật.');
          setRefreshJob(null);
          setWorking(false);
        }
      }
    };
    void poll();
    const timer = window.setInterval(poll, 3000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [activeBatchId, activeSyncRunId, activeSyncRunStatus, load]);

  const failedReports = useMemo(
    () => batch?.organization_reports.filter(report => report.status === 'SYNC_ERROR') || [],
    [batch],
  );

  const completedReports = useMemo(() => {
    if (!batch?.organization_reports) return [];
    const list = batch.organization_reports.filter(r => r.status === 'COMPLETED');
    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase().trim();
    return list.filter(r =>
      r.organization_name.toLowerCase().includes(q) ||
      r.organization_code.toLowerCase().includes(q) ||
      (r.editors || []).some(e => e.email.toLowerCase().includes(q))
    );
  }, [batch?.organization_reports, searchQuery]);

  const incompleteReports = useMemo(() => {
    if (!batch?.organization_reports) return [];
    const list = batch.organization_reports.filter(r => r.status !== 'COMPLETED');
    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase().trim();
    return list.filter(r =>
      r.organization_name.toLowerCase().includes(q) ||
      r.organization_code.toLowerCase().includes(q) ||
      (r.editors || []).some(e => e.email.toLowerCase().includes(q))
    );
  }, [batch?.organization_reports, searchQuery]);

  const refreshProgress = async () => {
    if (!batch) return;
    setWorking(true); setError('');
    try {
      const result = await api.post(`/report-batches/${batch.id}/refresh-progress/`);
      setRefreshJob(result.sync_run as SyncRun);
      await load(false);
    } catch (err: any) {
      setError(err.data?.detail || err.message || 'Không thể cập nhật tiến độ.');
      setWorking(false);
    }
  };

  const retryFailed = async () => {
    if (!batch) return;
    setWorking(true); setError('');
    try {
      await api.post(`/report-batches/${batch.id}/retry-failed/`);
      await load(false);
    } catch (err: any) {
      setError(err.data?.detail || err.message || 'Không thể tạo lại file đơn vị.');
    } finally { setWorking(false); }
  };

  const deleteBatch = async () => {
    if (!batch) return;
    setWorking(true); setError('');
    try {
      await api.delete(`/report-batches/${batch.id}/`);
      navigate('/reports');
    } catch (err: any) {
      setError(err.message || 'Không thể xóa đợt báo cáo.');
      setWorking(false);
    }
  };

  if (loading) return <div className="report-detail-loading"><Loader2 className="animate-spin" size={32} /></div>;
  if (!batch) return <div className="reports-page"><div className="login-alert">{error || 'Không tìm thấy đợt báo cáo.'}</div><Link to="/reports" className="btn btn-secondary"><ArrowLeft size={16} /> Quay lại</Link></div>;

  const effectiveStatus = failedReports.length ? 'FAILED' : batch.status;
  const inProgress = batch.reports_count - batch.completed_count - failedReports.length;

  return <div className="reports-page report-detail-page">
    <div className="operation-toast-stack">
      {error && <OperationToast variant="error" title="Không thể thực hiện thao tác" message={error} onClose={() => setError('')} />}
      {deploymentNotice && <OperationToast
        variant={deploymentNotice.status === 'COMPLETED' ? 'success' : 'error'}
        title={deploymentNotice.status === 'COMPLETED' ? 'Tạo file thành công' : 'Tạo file chưa hoàn tất'}
        message={deploymentNotice.status === 'COMPLETED'
          ? `Đã tạo và cập nhật file tổng cho đủ ${deploymentNotice.succeeded_reports} đơn vị.`
          : `Đã xử lý ${deploymentNotice.total_reports} đơn vị: ${deploymentNotice.succeeded_reports} thành công, ${deploymentNotice.failed_reports} gặp lỗi.`}
        onClose={() => setDeploymentNotice(null)}
      />}
      {refreshNotice && <OperationToast
        variant={refreshNotice.status === 'COMPLETED' ? 'success' : 'error'}
        title={refreshNotice.status === 'COMPLETED' ? 'Cập nhật tiến độ thành công' : 'Cập nhật chưa hoàn tất'}
        message={refreshNotice.status === 'COMPLETED'
          ? `Đã cập nhật đủ ${refreshNotice.total} đơn vị và ghi kết quả vào file tổng.`
          : `Đã xử lý ${refreshNotice.total} đơn vị: ${refreshNotice.succeeded} thành công, ${refreshNotice.failed} gặp lỗi.${refreshNotice.error ? ` ${refreshNotice.error}` : ''}`}
        onClose={() => setRefreshNotice(null)}
      />}
    </div>
    <Link to="/reports" className="report-detail-back"><ArrowLeft size={16} /> Danh sách đợt báo cáo</Link>

    <section className="report-detail-heading">
      <div>
        <div className="report-detail-title-line"><h2>{batch.title}</h2><span className={`report-status-pill status-${effectiveStatus.toLowerCase()}`}>
          {effectiveStatus === 'DEPLOYING' && <Loader2 className="animate-spin" size={12} />}
          {batchStatuses[effectiveStatus] || effectiveStatus}
        </span></div>
        <p>Bắt đầu: {dateValue(batch.start_date)} <span>•</span> Hạn hoàn thành: {dateValue(batch.end_date)}</p>
      </div>
      <div className="report-detail-actions">
        {batch.drive_folder_url && <a className="btn btn-secondary" href={batch.drive_folder_url} target="_blank" rel="noreferrer"><ExternalLink size={15} /> Thư mục Drive</a>}
        {batch.template_spreadsheet_url && <a className="btn btn-secondary" href={batch.template_spreadsheet_url} target="_blank" rel="noreferrer"><ExternalLink size={15} /> File tổng</a>}
        <button className="btn btn-secondary" disabled={working} onClick={refreshProgress}><RefreshCw className={refreshJob ? 'animate-spin' : ''} size={15} /> {refreshJob ? `Đang cập nhật ${refreshJob.processed_reports}/${refreshJob.total_reports}` : 'Cập nhật'}</button>
        <button className="btn btn-danger" disabled={working} onClick={() => setDeleteConfirmOpen(true)}><Trash2 size={15} /> Xóa đợt</button>
      </div>
    </section>

    {failedReports.length > 0 && <div className="report-deployment-alert"><AlertTriangle size={22} /><div><strong>{failedReports.length} file đơn vị chưa được tạo</strong><p>{failedReports[0].sync_error}</p><p>Sau khi chỉnh sửa File tổng theo hướng dẫn, hãy chọn “Thử tạo lại”.</p></div><button className="btn btn-primary" disabled={working} onClick={retryFailed}>{working ? <Loader2 className="animate-spin" size={15} /> : <RotateCcw size={15} />} Thử tạo lại</button></div>}

    <div className="report-summary-grid">
      <div className="report-summary-card"><Building2 size={20} /><div><span>Tổng số đơn vị</span><strong>{batch.reports_count}</strong></div></div>
      <div className="report-summary-card summary-active"><Clock3 size={20} /><div><span>Đang thực hiện</span><strong>{Math.max(0, inProgress)}</strong></div></div>
      <div className="report-summary-card summary-completed"><CheckCircle2 size={20} /><div><span>Đã hoàn thành</span><strong>{batch.completed_count}</strong></div></div>
    </div>

    <section className="report-detail-table-card">
      <div className="report-detail-table-heading">
        <div>
          <h3>Tiến độ theo đơn vị</h3>
          <p className="report-detail-table-sub">
            {batch.completed_count}/{batch.reports_count} đơn vị hoàn thành ({batch.reports_count > 0 ? Math.round((batch.completed_count / batch.reports_count) * 100) : 0}%)
          </p>
        </div>
        {(batch.organization_reports || []).length > 4 && (
          <div className="unit-search-box">
            <Search size={14} style={{ color: 'var(--text-muted)' }} />
            <input
              type="text"
              placeholder="Tìm đơn vị, email..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="unit-search-input"
            />
          </div>
        )}
      </div>

      <div className="unit-progress-columns">
        {/* CỘT 1: ĐÃ HOÀN THÀNH */}
        <div className="unit-column unit-column-completed">
          <div className="unit-column-header">
            <div className="unit-column-title">
              <CheckCircle2 size={16} style={{ color: 'var(--success)' }} />
              <span>Đã hoàn thành</span>
            </div>
            <span className="unit-column-badge badge-success">
              {completedReports.length} đơn vị
            </span>
          </div>

          <div className="unit-column-list">
            {completedReports.length === 0 ? (
              <div className="unit-column-empty">
                {searchQuery ? 'Không tìm thấy đơn vị nào phù hợp' : 'Chưa có đơn vị nào hoàn thành'}
              </div>
            ) : (
              completedReports.map(report => (
                <div key={report.id} className="unit-card unit-card-completed">
                  <div className="unit-card-header">
                    <span className="unit-card-title">{report.organization_name}</span>
                    {report.spreadsheet_url && (
                      <a
                        href={report.spreadsheet_url}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-unit-file btn-open-completed"
                        title="Mở file Google Sheets của đơn vị"
                      >
                        <ExternalLink size={13} /> Mở file
                      </a>
                    )}
                  </div>
                  <div className="unit-card-meta">
                    <span className="unit-meta-editor" title="Gmail phụ trách">
                      <Mail size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                      <span>
                        {(report.editors || []).length > 0
                          ? report.editors.map(e => e.email).join(', ')
                          : 'Chưa có Gmail'}
                      </span>
                    </span>
                    {report.completed_at && (
                      <span className="unit-meta-time" title="Thời gian xác nhận hoàn thành">
                        <CheckCircle2 size={13} style={{ flexShrink: 0 }} />
                        {dateValue(report.completed_at)}
                      </span>
                    )}
                    {accessLockState(report)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* CỘT 2: CHƯA HOÀN THÀNH */}
        <div className="unit-column unit-column-pending">
          <div className="unit-column-header">
            <div className="unit-column-title">
              <Clock3 size={16} style={{ color: 'var(--warning)' }} />
              <span>Chưa hoàn thành</span>
            </div>
            <span className="unit-column-badge badge-warning">
              {incompleteReports.length} đơn vị
            </span>
          </div>

          <div className="unit-column-list">
            {incompleteReports.length === 0 ? (
              <div className="unit-column-empty unit-empty-all-done">
                🎉 Tất cả đơn vị đã hoàn thành báo cáo!
              </div>
            ) : (
              incompleteReports.map(report => (
                <div key={report.id} className="unit-card unit-card-pending">
                  <div className="unit-card-header">
                    <div className="unit-card-title-group">
                      <span className="unit-card-title">{report.organization_name}</span>
                      <span className={`report-unit-status status-${report.status.toLowerCase()}`}>
                        {report.status === 'PENDING' && <Loader2 className="animate-spin" size={13} />}
                        {reportStatuses[report.status] || report.status}
                      </span>
                    </div>
                    {report.status !== 'PENDING' && report.spreadsheet_url ? (
                      <a
                        href={report.spreadsheet_url}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-unit-file"
                        title="Mở file Google Sheets của đơn vị"
                      >
                        <ExternalLink size={13} /> Mở file
                      </a>
                    ) : (
                      <span className="unit-no-file">Chưa tạo file</span>
                    )}
                  </div>
                  <div className="unit-card-meta">
                    <span className="unit-meta-editor" title="Gmail phụ trách">
                      <Mail size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                      <span>
                        {(report.editors || []).length > 0
                          ? report.editors.map(e => e.email).join(', ')
                          : 'Chưa có Gmail'}
                      </span>
                    </span>
                    {report.sync_error && (
                      <span className="unit-meta-error" title={report.sync_error}>
                        <AlertTriangle size={13} style={{ flexShrink: 0 }} /> {report.sync_error}
                      </span>
                    )}
                    {accessLockState(report)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>

    {deleteConfirmOpen && (
      <div className="modal-overlay">
        <div className="modal-content" style={{ width: 'min(480px, 94vw)' }}>
          <div className="modal-header">
            <h3 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--danger)' }}>
              <AlertTriangle size={20} /> Xác nhận xóa đợt báo cáo
            </h3>
            <button className="modal-close" onClick={() => !working && setDeleteConfirmOpen(false)}>×</button>
          </div>
          <div className="modal-body">
            <p style={{ fontSize: 14, lineHeight: 1.5, marginBottom: 12 }}>
              Bạn có chắc chắn muốn xóa đợt báo cáo <strong>“{batch.title}”</strong> không?
            </p>
            {batch.reports_count > 0 && (
              <div style={{ background: 'var(--warning-light)', color: '#92400e', padding: '10px 14px', borderRadius: 6, fontSize: 13, marginBottom: 12 }}>
                Đợt báo cáo này hiện có <strong>{batch.reports_count}</strong> file báo cáo của các đơn vị.
              </div>
            )}
            <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: 0 }}>
              Thao tác này sẽ xóa đợt báo cáo trên hệ thống cùng thư mục và các tệp liên quan trên Google Drive. Dữ liệu không thể khôi phục.
            </p>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={() => setDeleteConfirmOpen(false)} disabled={working}>Hủy</button>
            <button type="button" className="btn btn-danger" onClick={deleteBatch} disabled={working}>
              {working ? <Loader2 className="animate-spin" size={16} /> : <Trash2 size={16} />} Xác nhận xóa
            </button>
          </div>
        </div>
      </div>
    )}

  </div>;
}
