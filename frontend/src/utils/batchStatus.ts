export type BatchFilterKey = 'all' | 'active' | 'ended' | 'setup';

export interface BatchLike {
  id: number;
  title: string;
  code?: string;
  start_date?: string | null;
  end_date?: string | null;
  status: string;
  reports_count: number;
  completed_count: number;
  drive_folder_url?: string | null;
  template_spreadsheet_url?: string | null;
}

export interface BatchStatusMeta {
  key: 'DEPLOYING' | 'DRAFT' | 'ACTIVE' | 'COMPLETED' | 'OVERDUE' | 'CLOSED';
  category: 'active' | 'ended' | 'setup';
  label: string;
  badgeClass: string;
  dotColor: string;
  borderColor: string;
  deadlineLabel: string;
  deadlineType: 'urgent' | 'warning' | 'overdue' | 'normal' | 'done';
  isOverdue: boolean;
  isCompleted: boolean;
  progressPercent: number;
}

export function getBatchStatusMeta(batch: BatchLike): BatchStatusMeta {
  const reportsCount = batch.reports_count || 0;
  const completedCount = batch.completed_count || 0;
  const isCompleted = reportsCount > 0 && completedCount >= reportsCount;
  const progressPercent = reportsCount > 0 ? Math.min(100, Math.round((completedCount / reportsCount) * 100)) : 0;

  const now = new Date();
  const endDate = batch.end_date ? new Date(batch.end_date) : null;
  const diffMs = endDate ? endDate.getTime() - now.getTime() : 0;
  const isPastDeadline = endDate ? diffMs < 0 : false;
  const diffDays = Math.ceil(Math.abs(diffMs) / (1000 * 60 * 60 * 24));
  const diffHours = Math.ceil(Math.abs(diffMs) / (1000 * 60 * 60));

  // Case 1: Đang triển khai tạo file tự động
  if (batch.status === 'DEPLOYING') {
    return {
      key: 'DEPLOYING',
      category: 'active',
      label: 'Đang tạo file...',
      badgeClass: 'batch-badge-deploying',
      dotColor: '#d97706',
      borderColor: '#f59e0b',
      deadlineLabel: 'Hệ thống đang xử lý',
      deadlineType: 'warning',
      isOverdue: false,
      isCompleted: false,
      progressPercent,
    };
  }

  // Case 2: Chưa thiết lập file tổng / chưa gán đơn vị
  if (reportsCount === 0 || batch.status === 'DRAFT') {
    return {
      key: 'DRAFT',
      category: 'setup',
      label: 'Chưa thiết lập file tổng',
      badgeClass: 'batch-badge-draft',
      dotColor: '#64748b',
      borderColor: '#94a3b8',
      deadlineLabel: 'Chưa phân công đơn vị',
      deadlineType: 'normal',
      isOverdue: false,
      isCompleted: false,
      progressPercent: 0,
    };
  }

  // Case 3: Đã hoàn thành 100% các đơn vị
  if (isCompleted) {
    return {
      key: 'COMPLETED',
      category: 'ended',
      label: 'Đã hoàn thành',
      badgeClass: 'batch-badge-completed',
      dotColor: '#059669',
      borderColor: '#10b981',
      deadlineLabel: '',
      deadlineType: 'done',
      isOverdue: false,
      isCompleted: true,
      progressPercent: 100,
    };
  }

  // Case 4: Đã kết thúc (Quá hạn hoặc trạng thái đóng)
  if (batch.status === 'CLOSED' || isPastDeadline) {
    return {
      key: 'OVERDUE',
      category: 'ended',
      label: 'Đã kết thúc',
      badgeClass: 'batch-badge-ended',
      dotColor: '#dc2626',
      borderColor: '#ef4444',
      deadlineLabel: '',
      deadlineType: 'overdue',
      isOverdue: true,
      isCompleted: false,
      progressPercent,
    };
  }

  // Case 5: Đang thực hiện trong thời hạn
  let deadlineType: 'urgent' | 'warning' | 'normal' = 'normal';
  let deadlineLabel = endDate ? `Còn ${diffDays} ngày` : 'Đang diễn ra';

  if (endDate) {
    if (diffHours <= 24) {
      deadlineType = 'urgent';
      deadlineLabel = 'Hạn hôm nay';
    } else if (diffDays <= 3) {
      deadlineType = 'warning';
      deadlineLabel = `Còn ${diffDays} ngày`;
    }
  }

  return {
    key: 'ACTIVE',
    category: 'active',
    label: 'Đang thực hiện',
    badgeClass: 'batch-badge-active',
    dotColor: '#2563eb',
    borderColor: '#3b82f6',
    deadlineLabel,
    deadlineType,
    isOverdue: false,
    isCompleted: false,
    progressPercent,
  };
}

export function getBatchCounts<T extends BatchLike>(batches: T[]) {
  let active = 0;
  let ended = 0;
  let setup = 0;

  for (const b of batches) {
    const meta = getBatchStatusMeta(b);
    if (meta.category === 'active') active++;
    else if (meta.category === 'ended') ended++;
    else if (meta.category === 'setup') setup++;
  }

  return {
    all: batches.length,
    active,
    ended,
    setup,
  };
}

export function filterBatches<T extends BatchLike>(
  batches: T[],
  filter: BatchFilterKey,
  keyword = '',
): T[] {
  const q = keyword.trim().toLocaleLowerCase('vi-VN');

  return batches.filter(batch => {
    if (q) {
      const matchTitle = (batch.title || '').toLocaleLowerCase('vi-VN').includes(q);
      const matchCode = (batch.code || '').toLocaleLowerCase('vi-VN').includes(q);
      if (!matchTitle && !matchCode) return false;
    }

    if (filter === 'all') return true;

    const meta = getBatchStatusMeta(batch);
    return meta.category === filter;
  });
}
