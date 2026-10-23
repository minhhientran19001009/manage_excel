import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { 
  FileSpreadsheet, 
  Clock, 
  X, 
  ChevronRight, 
  AlertCircle, 
  Minimize2,
  Check
} from 'lucide-react';
import { api } from '../api';

interface User {
  id: number;
  username: string;
  role: string;
  first_name: string;
  last_name: string;
}

interface PendingAssignmentsPopupProps {
  user: User | null;
}

interface PendingReport {
  id: number;
  batch_title: string;
  organization_name: string;
  spreadsheet_url: string | null;
  status: string;
  end_date: string | null;
  access_lock_status: 'WRITABLE' | 'LOCKING' | 'LOCKED' | 'FAILED';
  reminder_acknowledged_at: string | null;
}

export default function PendingAssignmentsPopup({ user }: PendingAssignmentsPopupProps) {
  const location = useLocation();

  const [pendingAssignments, setPendingAssignments] = useState<PendingReport[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isDismissed, setIsDismissed] = useState<boolean>(() => {
    return sessionStorage.getItem('pending_popup_dismissed') === 'true';
  });
  const [isMinimized, setIsMinimized] = useState<boolean>(false);
  const [acknowledgingIds, setAcknowledgingIds] = useState<number[]>([]);
  const [acknowledgeError, setAcknowledgeError] = useState<string>('');

  const fetchPendingAssignments = useCallback(async () => {
    if (!user || user.role === 'ADMIN' || user.role === 'SUB_ADMIN') {
      setPendingAssignments([]);
      setLoading(false);
      return;
    }

    try {
      const data = await api.get('/organization-reports/');
      const allAssignments: PendingReport[] = data.results || data || [];

      const now = new Date();
      const uncompleted = allAssignments.filter(
        report => report.status !== 'COMPLETED' && !report.reminder_acknowledged_at
      );

      // Báo cáo còn hạn được ưu tiên theo hạn gần nhất; báo cáo đã khóa xếp sau.
      uncompleted.sort((a, b) => {
        const isExpA = a.end_date ? new Date(a.end_date) <= now : false;
        const isExpB = b.end_date ? new Date(b.end_date) <= now : false;
        if (!isExpA && isExpB) return -1;
        if (isExpA && !isExpB) return 1;
        const dateA = a.end_date ? new Date(a.end_date).getTime() : Number.MAX_SAFE_INTEGER;
        const dateB = b.end_date ? new Date(b.end_date).getTime() : Number.MAX_SAFE_INTEGER;
        return dateA - dateB;
      });

      setPendingAssignments(uncompleted);
    } catch (err) {
      console.error('Failed to fetch pending assignments for popup:', err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    setIsDismissed(sessionStorage.getItem('pending_popup_dismissed') === 'true');
    void fetchPendingAssignments();
    const interval = window.setInterval(fetchPendingAssignments, 60000);
    return () => window.clearInterval(interval);
  }, [fetchPendingAssignments, location.pathname]);

  // Nếu là Admin, hoặc không có user, hoặc không có biểu mẫu chưa điền, hoặc đang tải thì không hiện
  if (!user || user.role === 'ADMIN' || user.role === 'SUB_ADMIN' || loading || pendingAssignments.length === 0) {
    return null;
  }

  // Nếu người dùng đã đóng popup trong phiên làm việc này
  if (isDismissed) {
    return null;
  }

  const handleDismiss = () => {
    setIsDismissed(true);
    sessionStorage.setItem('pending_popup_dismissed', 'true');
  };

  const handleOpenReport = (report: PendingReport) => {
    if (report.spreadsheet_url) {
      window.open(report.spreadsheet_url, '_blank', 'noopener,noreferrer');
    }
  };

  const handleAcknowledge = async (reportIds: number[]) => {
    if (!reportIds.length || acknowledgingIds.length > 0) return;

    setAcknowledgeError('');
    setAcknowledgingIds(reportIds);
    try {
      await api.post('/organization-reports/acknowledge-reminders/', {
        report_ids: reportIds,
      });
      setPendingAssignments(current => current.filter(report => !reportIds.includes(report.id)));
    } catch (err) {
      console.error('Failed to acknowledge report reminders:', err);
      setAcknowledgeError('Chưa thể đánh dấu đã đọc. Vui lòng thử lại.');
    } finally {
      setAcknowledgingIds([]);
    }
  };

  const getStatusBadge = (report: PendingReport, isExpired: boolean) => {
    if (report.access_lock_status === 'LOCKED' || isExpired || report.status === 'OVERDUE') {
      return (
        <span className="pending-popup-tag warning">
          Đã quá hạn
        </span>
      );
    }
    if (report.status === 'IN_PROGRESS') {
      return (
        <span className="pending-popup-tag warning">
          Đang nhập
        </span>
      );
    }
    return (
      <span className="pending-popup-tag draft">
        Chưa điền
      </span>
    );
  };

  // Trường hợp thu nhỏ
  if (isMinimized) {
    return (
      <div 
        className="pending-popup-minimized"
        onClick={() => setIsMinimized(false)}
        title="Nhấp để xem danh sách báo cáo chưa hoàn thành"
      >
        <div className="pending-popup-minimized-icon">
          <FileSpreadsheet size={18} />
          <span className="pending-popup-badge-count">{pendingAssignments.length}</span>
        </div>
        <span className="pending-popup-minimized-text">
          Còn {pendingAssignments.length} báo cáo chưa hoàn thành
        </span>
        <button 
          className="pending-popup-btn-icon" 
          onClick={(e) => {
            e.stopPropagation();
            handleDismiss();
          }}
          title="Đóng thông báo"
        >
          <X size={14} />
        </button>
      </div>
    );
  }

  return (
    <aside className="pending-popup-container" aria-label="Báo cáo chưa hoàn thành">
      {/* Header */}
      <div className="pending-popup-header">
        <div className="pending-popup-title-area">
          <div className="pending-popup-icon-wrapper">
            <AlertCircle size={18} />
          </div>
          <div>
            <div className="pending-popup-title">
              Bạn có <strong>{pendingAssignments.length}</strong> báo cáo chưa hoàn thành
            </div>
            <div className="pending-popup-subtitle">
              Vui lòng nhập số liệu và xác nhận hoàn thành đúng hạn
            </div>
          </div>
        </div>

        <div className="pending-popup-controls">
          <button 
            className="pending-popup-btn-icon" 
            onClick={() => setIsMinimized(true)}
            title="Thu nhỏ"
          >
            <Minimize2 size={15} />
          </button>
          <button 
            className="pending-popup-btn-icon" 
            onClick={handleDismiss}
            title="Đóng (Sẽ hiển thị lại ở lần đăng nhập sau)"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Body List */}
      <div className="pending-popup-body">
        {pendingAssignments.map((report) => {
          const endDate = report.end_date;
          const isExpired = endDate ? new Date() > new Date(endDate) : false;
          const isLocked = report.access_lock_status === 'LOCKED' || isExpired;

          return (
            <div 
              key={report.id}
              className="pending-popup-item"
              onClick={() => handleOpenReport(report)}
              role={report.spreadsheet_url ? 'button' : undefined}
              tabIndex={report.spreadsheet_url ? 0 : -1}
              onKeyDown={(e) => {
                if (report.spreadsheet_url && (e.key === 'Enter' || e.key === ' ')) {
                  handleOpenReport(report);
                }
              }}
            >
              <div className="pending-popup-item-content">
                <div className="pending-popup-item-top">
                  <span className="pending-popup-form-name" title={report.batch_title}>
                    {report.batch_title || 'Báo cáo được giao'}
                  </span>
                  {getStatusBadge(report, isExpired)}
                </div>

                <div className="pending-popup-item-campaign" title={report.organization_name}>
                  Đơn vị: {report.organization_name}
                </div>

                <div className="pending-popup-item-bottom">
                  {endDate && (
                    <div className={`pending-popup-deadline ${isExpired ? 'expired' : ''}`}>
                      <Clock size={12} />
                      <span>
                        Hạn: {new Date(endDate).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  )}

                  <div className="pending-popup-item-actions">
                    <button
                      type="button"
                      className="pending-popup-btn-read"
                      disabled={acknowledgingIds.length > 0}
                      onClick={(event) => {
                        event.stopPropagation();
                        void handleAcknowledge([report.id]);
                      }}
                      title="Thông báo này sẽ không hiển thị lại"
                    >
                      <Check size={12} />
                      {acknowledgingIds.includes(report.id) ? 'Đang lưu...' : 'Đã đọc'}
                    </button>
                    <span className="pending-popup-link-action" style={{ color: isLocked ? '#dc2626' : '#2563eb' }}>
                      {report.spreadsheet_url ? (isLocked ? 'Xem báo cáo' : 'Điền ngay') : 'Đang tạo file'} {report.spreadsheet_url && <ChevronRight size={14} />}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer */}
      <div className="pending-popup-footer">
        <div className="pending-popup-footer-copy">
          <span className="pending-popup-hint">
            Đánh dấu đã đọc để không hiển thị lại
          </span>
          {acknowledgeError && <span className="pending-popup-error">{acknowledgeError}</span>}
        </div>
        <div className="pending-popup-footer-actions">
          <button 
            className="pending-popup-btn-later"
            onClick={handleDismiss}
          >
            Để sau
          </button>
          <button
            type="button"
            className="pending-popup-btn-read-all"
            disabled={acknowledgingIds.length > 0}
            onClick={() => void handleAcknowledge(pendingAssignments.map(report => report.id))}
          >
            <Check size={13} />
            {acknowledgingIds.length > 0 ? 'Đang lưu...' : 'Đã đọc tất cả'}
          </button>
        </div>
      </div>
    </aside>
  );
}
