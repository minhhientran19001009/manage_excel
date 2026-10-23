import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { 
  ArrowLeft, Plus, Trash2, Save, Send, 
  Loader2, AlertTriangle, Clock, CheckCircle2, Lock,
  ExternalLink, FileSpreadsheet, LayoutGrid, UserCheck
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../App';

interface Field {
  id: number;
  label: string;
  code: string;
  field_type: 'TEXT' | 'NUMBER' | 'DATE' | 'BOOLEAN' | 'SELECT';
  required: boolean;
  options: string[] | null;
}

interface AssignmentDetail {
  id: number;
  campaign_form: number;
  sheet_tab_id?: number | null;
  sheet_tab_name?: string | null;
  user_sheet_url?: string | null;
  campaign_form_detail: {
    id: number;
    campaign_id: number;
    campaign_title: string;
    form_template_id: number;
    form_template_title: string;
    form_template_code: string;
    end_date: string;
    spreadsheet_id?: string | null;
    spreadsheet_url?: string | null;
    user_sheet_url?: string | null;
    sheet_tab_id?: number | null;
    sheet_tab_name?: string | null;
    is_external_sheet?: boolean;
  };
  user_detail?: {
    id: number;
    username: string;
    first_name: string;
    last_name: string;
    organization_name: string;
  };
  status: 'ASSIGNED' | 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REVISION_REQUIRED' | 'UNCOMPLETED';
  submitted_at: string | null;
  comment?: string | null;
}

export default function FillFormView() {
  const { assignmentId } = useParams<{ assignmentId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [assignment, setAssignment] = useState<AssignmentDetail | null>(null);
  const [fields, setFields] = useState<Field[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Dữ liệu bảng (mỗi hàng là một object dạng { [fieldCode]: value })
  const [rows, setRows] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Mode xem: EMBEDDED_SHEET (Google Sheet nhúng trực tiếp) hoặc WEB_GRID (Bảng web nội bộ)
  const [viewMode, setViewMode] = useState<'EMBEDDED_SHEET' | 'WEB_GRID'>('EMBEDDED_SHEET');

  // Spreadsheet states
  const [activeCell, setActiveCell] = useState<{ row: number; col: number } | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editBuffer, setEditBuffer] = useState<string>('');
  const gridRef = useRef<HTMLTableElement>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Computed lock state
  const isExpired = assignment ? new Date() > new Date(assignment.campaign_form_detail.end_date) : false;
  const isUncompleted = assignment?.status === 'UNCOMPLETED' || (isExpired && assignment?.status !== 'SUBMITTED' && assignment?.status !== 'APPROVED');
  const isLocked = isExpired || isUncompleted || assignment?.status === 'APPROVED';
  const isExternalSheet = Boolean(
    assignment?.campaign_form_detail.is_external_sheet ||
    assignment?.campaign_form_detail.form_template_code?.startsWith('EXT_SHEET_')
  );

  // State popup modals
  const [showConfirmModal, setShowConfirmModal] = useState(false);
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

  // Helper: column index to letter (0->A, 1->B, ...)
  const getColLetter = (idx: number): string => {
    let s = '';
    let n = idx;
    while (n >= 0) {
      s = String.fromCharCode(65 + (n % 26)) + s;
      n = Math.floor(n / 26) - 1;
    }
    return s;
  };

  const getEmbeddedSheetUrl = (sheetId?: string | null, sheetUrl?: string | null, tabId?: number | null) => {
    let cleanId = sheetId;
    if (!cleanId && sheetUrl) {
      const match = sheetUrl.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
      if (match) cleanId = match[1];
    }
    if (!cleanId) return '';
    const gidHash = (tabId !== undefined && tabId !== null) ? `#gid=${tabId}` : '';
    return `https://docs.google.com/spreadsheets/d/${cleanId}/edit?rm=embedded${gidHash}`;
  };

  const getDisplayFormTitle = (): string => {
    const title = assignment?.campaign_form_detail.form_template_title || '';
    const code = assignment?.campaign_form_detail.form_template_code || '';
    const isExternal = assignment?.campaign_form_detail.is_external_sheet || code.startsWith('EXT_SHEET_');
    if (!isExternal) return title;
    return title
      .replace(/^Google Sheet có sẵn\s*-\s*/i, '')
      .replace(/\s*-\s*\d{4,}$/g, '')
      .trim() || title;
  };

  // Get cell reference string like "A1", "B3"
  const getCellRef = (): string => {
    if (!activeCell) return '';
    return `${getColLetter(activeCell.col)}${activeCell.row + 1}`;
  };

  // Get active cell value for formula bar
  const getActiveCellValue = (): string => {
    if (!activeCell || !fields[activeCell.col]) return '';
    const field = fields[activeCell.col];
    const row = rows[activeCell.row];
    if (!row) return '';
    const val = row[field.code];
    if (val === undefined || val === null) return '';
    return String(val);
  };

  // Helper nhận biết cột Đơn vị / Địa phương (System Auto-fill)
  const isOrganizationField = (label: string, code: string): boolean => {
    const l = (label || '').toLowerCase().trim();
    const c = (code || '').toLowerCase().trim();
    const keywords = [
      'đơn vị', 'don vi', 'địa phương', 'dia phuong', 
      'đơn vị/địa phương', 'don vi/dia phuong', 
      'đơn vị địa phương', 'don vi dia phuong', 
      'tỉnh/thành', 'tinh/thanh', 'đơn vị công tác', 'don vi cong tac'
    ];
    return keywords.some(k => l.includes(k) || c.includes(k));
  };

  // Helper nhận biết cột Người báo cáo (System Auto-fill)
  const isReporterField = (label: string, code: string): boolean => {
    const l = (label || '').toLowerCase().trim();
    const c = (code || '').toLowerCase().trim();
    const keywords = [
      'người báo cáo', 'nguoi bao cao', 
      'cán bộ báo cáo', 'can bo bao cao', 
      'người lập biểu', 'nguoi lap bieu', 
      'họ và tên người báo cáo', 'ho va ten nguoi bao cao'
    ];
    return keywords.some(k => l.includes(k) || c.includes(k));
  };

  // Kiểm tra cột có thuộc nhóm tự động điền không cho người dùng sửa tay hay không
  const isSystemAutoFilledField = (_field: Field): boolean => {
    return false;
  };

  // Lấy giá trị tự động điền theo thông tin tài khoản đang đăng nhập
  const getAutoFilledValue = (field: Field, asm: AssignmentDetail | null = assignment): string => {
    if (!asm) return user?.organization_name || '';
    if (isOrganizationField(field.label, field.code)) {
      return asm.user_detail?.organization_name || user?.organization_name || 'N/A';
    }
    if (isReporterField(field.label, field.code)) {
      const fullName = [asm.user_detail?.first_name, asm.user_detail?.last_name].filter(Boolean).join(' ').trim();
      return fullName || asm.user_detail?.username || user?.username || 'N/A';
    }
    return '';
  };

  // Start editing the active cell
  const startEditing = useCallback(() => {
    if (!activeCell || isLocked) return;
    const field = fields[activeCell.col];
    if (!field) return;
    if (isSystemAutoFilledField(field)) return; // Khóa cấm người dùng sửa thủ công các cột hệ thống tự động điền

    if (field.field_type === 'BOOLEAN') {
      // Toggle boolean directly
      const val = rows[activeCell.row]?.[field.code];
      handleCellValueChange(activeCell.row, field.code, !(val === true || val === 'true'));
      return;
    }
    setIsEditing(true);
    setEditBuffer(getActiveCellValue());
  }, [activeCell, fields, rows, isLocked]);

  // Commit edit and exit editing mode
  const commitEdit = useCallback((value: string) => {
    if (!activeCell) return;
    const field = fields[activeCell.col];
    if (!field) return;
    if (isSystemAutoFilledField(field)) return;
    handleCellValueChange(activeCell.row, field.code, value);
    setIsEditing(false);
  }, [activeCell, fields]);

  // Cancel editing
  const cancelEdit = useCallback(() => {
    setIsEditing(false);
    setEditBuffer('');
  }, []);

  // Move active cell
  const moveActive = useCallback((dRow: number, dCol: number) => {
    setActiveCell(prev => {
      if (!prev) return { row: 0, col: 0 };
      let newRow = prev.row + dRow;
      let newCol = prev.col + dCol;
      // Wrap columns
      if (newCol >= fields.length) { newCol = 0; newRow += 1; }
      if (newCol < 0) { newCol = fields.length - 1; newRow -= 1; }
      // Clamp rows
      if (newRow < 0) newRow = 0;
      if (newRow >= rows.length) newRow = rows.length - 1;
      return { row: newRow, col: newCol };
    });
  }, [fields.length, rows.length]);

  // Keyboard handler for spreadsheet navigation
  const handleGridKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (isLocked || !activeCell) return;
    const key = e.key;

    if (isEditing) {
      if (key === 'Escape') { e.preventDefault(); cancelEdit(); }
      else if (key === 'Enter') { e.preventDefault(); commitEdit(editBuffer); moveActive(1, 0); }
      else if (key === 'Tab') { e.preventDefault(); commitEdit(editBuffer); moveActive(0, e.shiftKey ? -1 : 1); }
      return;
    }

    // Not editing
    switch (key) {
      case 'ArrowUp': e.preventDefault(); moveActive(-1, 0); break;
      case 'ArrowDown': e.preventDefault(); moveActive(1, 0); break;
      case 'ArrowLeft': e.preventDefault(); moveActive(0, -1); break;
      case 'ArrowRight': e.preventDefault(); moveActive(0, 1); break;
      case 'Tab': e.preventDefault(); moveActive(0, e.shiftKey ? -1 : 1); break;
      case 'Enter': e.preventDefault(); startEditing(); break;
      case 'Delete': case 'Backspace':
        e.preventDefault();
        if (activeCell) {
          const f = fields[activeCell.col];
          if (f && f.field_type !== 'BOOLEAN' && !isSystemAutoFilledField(f)) handleCellValueChange(activeCell.row, f.code, '');
        }
        break;
      case 'F2': e.preventDefault(); startEditing(); break;
      default:
        // Start editing on printable character
        if (key.length === 1 && !e.ctrlKey && !e.metaKey) {
          const f = fields[activeCell.col];
          if (f && !isSystemAutoFilledField(f)) {
            e.preventDefault();
            setIsEditing(true);
            setEditBuffer(key);
          }
        }
    }
  }, [isEditing, activeCell, editBuffer, fields, isLocked, moveActive, startEditing, commitEdit, cancelEdit]);

  const fetchAssignmentData = async () => {
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      // 1. Lấy thông tin phân công assignment
      const asmData: AssignmentDetail = await api.get(`/assignments/${assignmentId}/`);
      setAssignment(asmData);

      // 2. Lấy chi tiết mẫu biểu để lấy danh sách các trường (fields)
      const formTemplateId = asmData.campaign_form_detail.form_template_id;
      const templateData = await api.get(`/form-templates/${formTemplateId}/`);
      const sortedFields = (templateData.fields || []).sort((a: any, b: any) => a.order - b.order);
      const filteredFields = sortedFields.filter((f: any) => {
        const code = (f.code || '').toLowerCase();
        const label = (f.label || '').trim().toLowerCase();
        return code !== 'stt' && label !== 'stt' && !['số thứ tự', 'sothutu', 'so thu tu', 'số tt', 'stt.'].includes(label);
      });

      setFields(filteredFields);
      
      // 3. Lấy dữ liệu đã lưu trước đó của assignment
      const response = await api.get(`/submission-rows/?assignment=${assignmentId}`);
      const submissionData = Array.isArray(response) ? response : (response.results || []);
      if (submissionData && submissionData.length > 0) {
        // Sắp xếp các dòng theo row_order
        const sortedSubmissions = [...submissionData].sort((a: any, b: any) => a.row_order - b.row_order);
        const loadedRows = sortedSubmissions.map((item: any) => {
          return {
            db_id: item.id,
            row_uuid: item.row_uuid,
            ...item.data_jsonb
          };
        });
        setRows(loadedRows);
      } else {
        // Nếu chưa có dữ liệu, tạo 1 dòng trống mặc định
        setRows([createEmptyRow(filteredFields, asmData)]);
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Không thể tải thông tin biểu mẫu được phân công.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (assignmentId) {
      fetchAssignmentData();
    }
  }, [assignmentId]);

  const generateUUID = () => {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
      const r = Math.random() * 16 | 0;
      const v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  };

  const createEmptyRow = (formFields: Field[], asm: AssignmentDetail | null = assignment) => {
    const row: any = {
      row_uuid: generateUUID()
    };
    formFields.forEach(f => {
      if (isSystemAutoFilledField(f)) {
        row[f.code] = getAutoFilledValue(f, asm);
      } else if (f.field_type === 'BOOLEAN') {
        row[f.code] = false;
      } else {
        row[f.code] = '';
      }
    });
    return row;
  };

  const handleAddRow = () => {
    setRows([...rows, createEmptyRow(fields)]);
  };

  const handleRemoveRow = (index: number) => {
    const newRows = [...rows];
    newRows.splice(index, 1);
    setRows(newRows.length > 0 ? newRows : [createEmptyRow(fields)]);
  };

  const handleCellValueChange = (index: number, code: string, value: any) => {
    const newRows = [...rows];
    newRows[index] = {
      ...newRows[index],
      [code]: value
    };
    setRows(newRows);
  };

  const validateData = (): string | null => {
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      for (const field of fields) {
        const val = row[field.code];
        
        // Kiểm tra trường bắt buộc
        if (field.required && (val === undefined || val === null || val === '')) {
          return `Dòng số ${i + 1}: Cột "${field.label}" không được để trống.`;
        }
        
        // Kiểm tra định dạng số
        if (field.field_type === 'NUMBER' && val !== '' && val !== null && val !== undefined) {
          if (isNaN(Number(val))) {
            return `Dòng số ${i + 1}: Cột "${field.label}" bắt buộc phải nhập số.`;
          }
        }
      }
    }
    return null;
  };

  const handleSaveDraft = async () => {
    if (!assignment) return;
    setSubmitting(true);
    setError('');
    setSuccess('');

    const payload = {
      assignment: assignment.id,
      rows: rows.map((r, idx) => {
        const { db_id, row_uuid, ...data_jsonb } = r;
        fields.forEach(f => {
          if (isSystemAutoFilledField(f)) {
            data_jsonb[f.code] = getAutoFilledValue(f, assignment);
          }
        });
        return {
          row_uuid: row_uuid,
          row_order: idx,
          data_jsonb
        };
      })
    };

    try {
      await api.post('/submission-rows/bulk_save/', payload);
      setAlertModal({
        isOpen: true,
        title: 'Thành công',
        message: 'Lưu nháp dữ liệu bảng thành công.',
        type: 'success'
      });
      await fetchAssignmentData();
    } catch (err: any) {
      setAlertModal({
        isOpen: true,
        title: 'Lỗi lưu dữ liệu',
        message: err.message || 'Không thể lưu dữ liệu báo cáo.',
        type: 'error'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSave = async (submitStatus: 'DRAFT' | 'SUBMITTED') => {
    if (!assignment) return;
    
    if (submitStatus === 'DRAFT') {
      await handleSaveDraft();
      return;
    }

    // Kiểm tra dữ liệu hợp lệ nếu nộp báo cáo
    const validationError = validateData();
    if (validationError) {
      setAlertModal({
        isOpen: true,
        title: 'Lỗi kiểm tra dữ liệu',
        message: validationError,
        type: 'error'
      });
      return;
    }
    
    setShowConfirmModal(true);
  };

  const handleConfirmSubmit = async () => {
    setShowConfirmModal(false);
    if (!assignment) return;

    setSubmitting(true);
    setError('');
    setSuccess('');

    try {
      if (!isExternalSheet) {
        const payload = {
          assignment: assignment.id,
          rows: rows.map((r, idx) => {
            const { db_id, row_uuid, ...data_jsonb } = r;
            fields.forEach(f => {
              if (isSystemAutoFilledField(f)) {
                data_jsonb[f.code] = getAutoFilledValue(f, assignment);
              }
            });
            return {
              row_uuid: row_uuid,
              row_order: idx,
              data_jsonb
            };
          })
        };
        await api.post('/submission-rows/bulk_save/', payload);
      }
      await api.post(`/assignments/${assignment.id}/submit/`);
      
      setAlertModal({
        isOpen: true,
        title: 'Thành công',
        message: 'Đã nộp báo cáo thành công!',
        type: 'success'
      });
      
      await fetchAssignmentData();
    } catch (err: any) {
      setAlertModal({
        isOpen: true,
        title: 'Lỗi nộp báo cáo',
        message: err.message || 'Không thể nộp dữ liệu báo cáo.',
        type: 'error'
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', padding: '100px 0', alignItems: 'center', justifyContent: 'center' }}>
        <Loader2 className="animate-spin" size={32} color="var(--primary)" />
      </div>
    );
  }

  if (error && !assignment) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
        <AlertTriangle size={32} style={{ marginBottom: '12px', color: 'var(--danger)' }} />
        <div>{error}</div>
        <button className="btn btn-primary" style={{ marginTop: '16px' }} onClick={() => navigate('/')}>
          Quay lại Trang chủ
        </button>
      </div>
    );
  }

  if (!assignment) return null;

  return (
    <div>
      {/* Sleek Compact Header Bar */}
      <div className="card" style={{ padding: '12px 18px', marginBottom: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
        {/* Left: Back button & Form Title */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button className="btn btn-secondary" style={{ padding: '6px 10px' }} onClick={() => navigate('/')} title="Quay lại trang chủ">
            <ArrowLeft size={16} />
          </button>
          <div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Đợt: {assignment.campaign_form_detail.campaign_title}</div>
            <h2 style={{ fontSize: '17px', fontWeight: 700, color: 'var(--text-title)', margin: 0 }}>
              Biểu mẫu: {getDisplayFormTitle()}
            </h2>
          </div>
        </div>

        {/* Center: Officer & Status Badges */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <div style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px', backgroundColor: '#f0fdf4', color: '#047857', padding: '4px 10px', borderRadius: '4px', border: '1px solid #bbf7d0' }}>
            <UserCheck size={14} />
            <span><strong>{[assignment.user_detail?.first_name, assignment.user_detail?.last_name].filter(Boolean).join(' ').trim() || assignment.user_detail?.username || user?.username || 'N/A'}</strong> ({assignment.user_detail?.organization_name || user?.organization_name || 'N/A'})</span>
          </div>

          <div style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px', backgroundColor: 'var(--bg-app)', padding: '4px 10px', borderRadius: '4px', border: '1px solid var(--border-color)' }}>
            <Clock size={14} color={isExpired ? 'var(--danger)' : 'var(--text-muted)'} />
            <span>Hạn: <strong style={{ color: isExpired ? 'var(--danger)' : 'var(--text-title)' }}>{new Date(assignment.campaign_form_detail.end_date).toLocaleString('vi-VN')}</strong></span>
          </div>

          <span className={`badge ${
            assignment.status === 'APPROVED' ? 'badge-success' :
            assignment.status === 'SUBMITTED' ? 'badge-info' :
            assignment.status === 'REVISION_REQUIRED' ? 'badge-danger' :
            isUncompleted ? 'badge-danger' :
            'badge-secondary'
          }`} style={{ padding: '5px 10px', fontSize: '12px' }}>
            {assignment.status === 'APPROVED' ? '✓ Đã nộp báo cáo' :
             assignment.status === 'SUBMITTED' ? '✓ Đã nộp' :
             assignment.status === 'REVISION_REQUIRED' ? '⚠ Yêu cầu sửa' :
             isUncompleted ? '✕ Không hoàn thành (Quá hạn)' :
             'Đang điền'}
          </span>
        </div>

        {/* Right: Mode Switcher & Open Tab */}
        {assignment.campaign_form_detail.spreadsheet_url && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button 
              type="button"
              className={`btn ${viewMode === 'EMBEDDED_SHEET' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ padding: '6px 12px', fontSize: '12px', display: 'flex', gap: '4px', alignItems: 'center', fontWeight: viewMode === 'EMBEDDED_SHEET' ? 600 : 400 }}
              onClick={() => setViewMode('EMBEDDED_SHEET')}
            >
              <FileSpreadsheet size={14} /> Google Sheet
            </button>
            <button 
              type="button"
              className={`btn ${viewMode === 'WEB_GRID' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ padding: '6px 12px', fontSize: '12px', display: 'flex', gap: '4px', alignItems: 'center', fontWeight: viewMode === 'WEB_GRID' ? 600 : 400 }}
              onClick={() => setViewMode('WEB_GRID')}
            >
              <LayoutGrid size={14} /> Bảng Web
            </button>
            <a 
              href={assignment.user_sheet_url || assignment.campaign_form_detail.user_sheet_url || assignment.campaign_form_detail.spreadsheet_url} 
              target="_blank" 
              rel="noopener noreferrer" 
              className="btn btn-secondary"
              style={{ padding: '6px 10px', fontSize: '12px', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '4px' }}
              title="Mở tab mới Google Sheets"
            >
              <ExternalLink size={14} /> Tab mới
            </a>
          </div>
        )}
      </div>

      {/* Overdue / Uncompleted Warning Banner */}
      {isUncompleted && (
        <div className="card" style={{ 
          padding: '14px 18px', 
          backgroundColor: '#fef2f2', 
          borderColor: '#fee2e2', 
          borderLeft: '5px solid #ef4444', 
          color: '#991b1b', 
          marginBottom: '16px',
          display: 'flex',
          alignItems: 'flex-start',
          gap: '12px'
        }}>
          <AlertTriangle size={22} style={{ color: '#ef4444', flexShrink: 0, marginTop: '2px' }} />
          <div>
            <div style={{ fontSize: '14px', fontWeight: 700, marginBottom: '3px' }}>
              Báo cáo Không hoàn thành (Đã quá thời hạn nộp)
            </div>
            <div style={{ fontSize: '13px', lineHeight: '1.5', opacity: 0.9 }}>
              Đợt báo cáo này đã kết thúc thời hạn vào lúc <strong>{new Date(assignment.campaign_form_detail.end_date).toLocaleString('vi-VN')}</strong>. Biểu mẫu này đã chuyển sang trạng thái <strong>Không hoàn thành</strong> và bị khóa, bạn chỉ có thể xem số liệu mà không thể chỉnh sửa hoặc nộp lại.
            </div>
          </div>
        </div>
      )}

      {/* Revision comment from Admin if any */}
      {assignment.status === 'REVISION_REQUIRED' && assignment.comment && (
        <div className="card" style={{ padding: '10px 14px', backgroundColor: '#fef2f2', borderColor: '#fee2e2', borderLeft: '4px solid var(--danger)', color: '#991b1b', marginBottom: '16px', fontSize: '13px' }}>
          <strong>⚠ Yêu cầu sửa đổi từ Ban quản trị (Admin):</strong> {assignment.comment}
        </div>
      )}

      {error && <div className="login-alert" style={{ marginBottom: '16px' }}>{error}</div>}
      {success && <div className="login-alert" style={{ marginBottom: '16px', backgroundColor: '#e6fffa', color: '#006644', border: '1px solid #b3f5e4' }}>{success}</div>}

      {/* VIEW MODE 1: EMBEDDED GOOGLE SHEET */}
      {viewMode === 'EMBEDDED_SHEET' && assignment.campaign_form_detail.spreadsheet_url ? (
        <div>

          {/* Embedded Google Sheet iFrame */}
          <div className="card" style={{ 
            padding: 0, 
            overflow: 'hidden', 
            marginBottom: '24px', 
            height: '700px', 
            border: '1px solid var(--border-color)', 
            borderRadius: 'var(--radius-md)',
            contain: 'content',
            position: 'relative'
          }}>
            <iframe
              src={getEmbeddedSheetUrl(
                assignment.campaign_form_detail.spreadsheet_id, 
                assignment.campaign_form_detail.spreadsheet_url,
                assignment.sheet_tab_id ?? assignment.campaign_form_detail.sheet_tab_id
              )}
              style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
              title="Google Sheets Entry"
            />
          </div>

          {/* Action Buttons Footer for Embedded Sheet */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
            <button className="btn btn-secondary" onClick={() => navigate('/')} disabled={submitting}>
              <ArrowLeft size={16} /> Quay lại trang chủ
            </button>

            {!isLocked ? (
              <button 
                type="button"
                className="btn btn-primary" 
                style={{ padding: '12px 28px', fontSize: '15px', fontWeight: 600, display: 'flex', gap: '10px', alignItems: 'center' }} 
                onClick={() => setShowConfirmModal(true)} 
                disabled={submitting}
              >
                {submitting ? <Loader2 className="animate-spin" size={18} /> : <CheckCircle2 size={18} />}
                Xác nhận đã hoàn thành & Nộp báo cáo
              </button>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: isUncompleted ? 'var(--danger)' : 'var(--text-muted)', fontSize: '14px', fontWeight: 600 }}>
                <Lock size={18} />
                <span>
                  {assignment.status === 'APPROVED' ? 'Biểu mẫu đã nộp thành công (Đã ghi nhận nhật ký)' :
                   assignment.status === 'SUBMITTED' ? 'Biểu mẫu đã nộp thành công' : 
                   isUncompleted ? 'Biểu mẫu bị khóa: Không hoàn thành (Đã quá hạn nộp)' :
                   'Biểu mẫu đang bị khóa (Quá hạn deadline)'}
                </span>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* VIEW MODE 2: WEB SPREADSHEET GRID */
        <div>
          {/* Spreadsheet Toolbar */}
          <div className="ss-toolbar">
            <div className="ss-cell-ref">{getCellRef() || '—'}</div>
            <div className="ss-toolbar-sep" />
            <div className="ss-formula-bar">
              {activeCell ? (getActiveCellValue() || <span style={{ color: '#bdc1c6', fontStyle: 'italic' }}>Trống</span>) : 'Chọn một ô để bắt đầu'}
            </div>
            <div className="ss-toolbar-sep" />
            {!isLocked && (
              <div className="ss-toolbar-actions">
                <button className="ss-toolbar-btn" onClick={handleAddRow} disabled={submitting}><Plus size={14} /> Thêm dòng</button>
                <button
                  className="ss-toolbar-btn danger"
                  onClick={() => activeCell && handleRemoveRow(activeCell.row)}
                  disabled={!activeCell || submitting || rows.length <= 1}
                  aria-hidden={!activeCell}
                  style={{ visibility: activeCell ? 'visible' : 'hidden' }}
                >
                  <Trash2 size={14} /> Xóa dòng
                </button>
              </div>
            )}
            <div className="ss-toolbar-info">{rows.length} dòng · {fields.length} cột</div>
          </div>

          {/* Spreadsheet Grid */}
          <div className="ss-container" style={{ marginBottom: '24px' }} onKeyDown={handleGridKeyDown} tabIndex={0}>
            <table className="ss-grid" ref={gridRef}>
              <thead>
                {/* Row 1: Column letters (A, B, C...) */}
                <tr>
                  <th className="ss-corner" style={{ height: '22px' }}></th>
                  {fields.map((_, ci) => (
                    <th key={ci} className={activeCell?.col === ci ? 'ss-col-active' : ''} style={{ width: '150px' }}>
                      {getColLetter(ci)}
                    </th>
                  ))}
                </tr>
                {/* Row 2: Field names */}
                <tr>
                  <th className="ss-corner" style={{ height: '30px' }}></th>
                  {fields.map((f, ci) => {
                    const isAuto = isSystemAutoFilledField(f);
                    return (
                      <th key={f.code} className={activeCell?.col === ci ? 'ss-col-active' : ''} title={f.label}>
                        {f.label}
                        {f.required && <span style={{ color: '#c5221f' }}> *</span>}
                        {isAuto && (
                          <span style={{ color: '#059669', fontSize: '11px', fontWeight: 500, marginLeft: '4px' }}>
                            (Tự động)
                          </span>
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, ri) => (
                  <tr key={ri}>
                    {/* Row number with delete on hover */}
                    <td className={`ss-row-num ${activeCell?.row === ri ? 'active-row' : ''}`} style={{ position: 'relative' }}>
                      <span className="ss-row-num-text">{ri + 1}</span>
                      {!isLocked && rows.length > 1 && (
                        <button className="ss-row-delete" onClick={() => handleRemoveRow(ri)} title="Xóa dòng"><Trash2 size={12} /></button>
                      )}
                    </td>
                    {/* Data cells */}
                    {fields.map((field, ci) => {
                      const isAuto = isSystemAutoFilledField(field);
                      const value = isAuto ? getAutoFilledValue(field, assignment) : (row[field.code] !== undefined ? row[field.code] : '');
                      const isActive = activeCell?.row === ri && activeCell?.col === ci;
                      const isCellEditing = isActive && isEditing && !isAuto;
                      const isEmpty = value === '' || value === undefined || value === null;
                      const cellClass = `ss-cell${isActive ? ' active' : ''}${isCellEditing ? ' editing' : ''}${field.required && isEmpty && !isLocked && !isAuto ? ' required-empty' : ''}${isLocked || isAuto ? ' locked' : ''}`;

                      return (
                        <td key={field.code} className={cellClass}
                          onClick={() => { if (isCellEditing) return; setActiveCell({ row: ri, col: ci }); setIsEditing(false); }}
                          onDoubleClick={() => { if (isLocked || isAuto) return; setActiveCell({ row: ri, col: ci }); startEditing(); }}
                        >
                          {isAuto ? (
                            <div className="ss-cell-value" style={{ color: '#059669', fontWeight: 600, backgroundColor: '#f0fdf4', padding: '2px 8px', borderRadius: '4px', display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '13px' }}>
                              <Lock size={12} color="#059669" />
                              {String(value)}
                            </div>
                          ) : isCellEditing && !isLocked ? (
                            /* Editing mode */
                            field.field_type === 'SELECT' ? (
                              <select className="ss-cell-select" autoFocus value={editBuffer}
                                onChange={(e) => { setEditBuffer(e.target.value); commitEdit(e.target.value); }}
                                onBlur={() => { commitEdit(editBuffer); }}
                                onKeyDown={(e) => { if (e.key === 'Escape') cancelEdit(); }}
                              >
                                <option value="">-- Chọn --</option>
                                {field.options?.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                              </select>
                            ) : (
                              <input className="ss-cell-input" autoFocus
                                ref={inputRef}
                                type={field.field_type === 'NUMBER' ? 'number' : field.field_type === 'DATE' ? 'date' : 'text'}
                                value={editBuffer}
                                onChange={(e) => setEditBuffer(e.target.value)}
                                onBlur={() => commitEdit(editBuffer)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
                                  else if (e.key === 'Enter') { e.preventDefault(); commitEdit(editBuffer); moveActive(1, 0); }
                                  else if (e.key === 'Tab') { e.preventDefault(); commitEdit(editBuffer); moveActive(0, e.shiftKey ? -1 : 1); }
                                }}
                              />
                            )
                          ) : (
                            /* Display mode */
                            field.field_type === 'BOOLEAN' ? (
                              <div className="ss-cell-value boolean">
                                <input type="checkbox" checked={value === true || value === 'true'}
                                  onChange={(e) => { if (!isLocked) handleCellValueChange(ri, field.code, e.target.checked); }}
                                  disabled={isLocked} style={{ width: 16, height: 16, cursor: isLocked ? 'default' : 'pointer' }}
                                />
                              </div>
                            ) : (
                              <div className={`ss-cell-value${isEmpty ? ' placeholder' : ''}`}>
                                {isEmpty ? (field.required ? 'Bắt buộc' : '') : String(value)}
                              </div>
                            )
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            {/* Add row button at bottom */}
            {!isLocked && (
              <button className="ss-add-row" onClick={handleAddRow} disabled={submitting}><Plus size={14} /> Thêm dòng mới</button>
            )}
          </div>

          {/* Grid Footer Action Buttons */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
            <button className="btn btn-secondary" onClick={() => navigate('/')} disabled={submitting}>
              <ArrowLeft size={16} /> Quay lại trang chủ
            </button>

            {!isLocked ? (
              <div style={{ display: 'flex', gap: '12px' }}>
                {/* Lưu tạm */}
                <button className="btn btn-secondary" style={{ padding: '10px 20px', display: 'flex', gap: '8px' }} onClick={() => handleSave('DRAFT')} disabled={submitting}>
                  {submitting ? <Loader2 className="animate-spin" size={16} /> : <Save size={16} />}
                  Lưu nháp (Draft)
                </button>
                {/* Nộp báo cáo */}
                <button className="btn btn-primary" style={{ padding: '10px 20px', display: 'flex', gap: '8px' }} onClick={() => handleSave('SUBMITTED')} disabled={submitting}>
                  {submitting ? <Loader2 className="animate-spin" size={16} /> : <Send size={16} />}
                  {assignment?.status === 'APPROVED' || assignment?.status === 'SUBMITTED' ? 'Cập nhật & Nộp lại báo cáo' : 'Nộp báo cáo (Đóng & Gửi)'}
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: isUncompleted ? 'var(--danger)' : 'var(--text-muted)', fontSize: '14px', fontWeight: 600 }}>
                <Lock size={16} />
                <span>
                  {assignment.status === 'APPROVED' ? 'Biểu mẫu đã nộp thành công (Không thể chỉnh sửa)' :
                   assignment.status === 'SUBMITTED' ? 'Biểu mẫu đã nộp' : 
                   isUncompleted ? 'Biểu mẫu bị khóa: Không hoàn thành (Đã quá hạn nộp)' :
                   'Biểu mẫu đang bị khóa (Quá hạn deadline)'}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Confirm Submit Modal */}
      {showConfirmModal && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h3 className="modal-title">Xác nhận nộp báo cáo</h3>
              <button className="btn-close" onClick={() => setShowConfirmModal(false)}>×</button>
            </div>
            <div className="modal-body" style={{ padding: '20px' }}>
              <p style={{ fontSize: '14px', lineHeight: '1.6', color: 'var(--text-main)' }}>
                Bạn có chắc chắn muốn nộp báo cáo này không?
              </p>
              <p style={{ fontSize: '13px', lineHeight: '1.6', color: 'var(--danger)', marginTop: '8px', fontWeight: 500 }}>
                Lưu ý: Sau khi nộp, hệ thống sẽ gộp dữ liệu và đồng bộ lên Google Sheets, đồng thời khóa chỉnh sửa biểu mẫu này.
              </p>
            </div>
            <div className="modal-footer">
              <button 
                type="button" 
                className="btn btn-secondary" 
                onClick={() => setShowConfirmModal(false)}
                disabled={submitting}
              >
                Hủy bỏ
              </button>
              <button 
                type="button" 
                className="btn btn-primary" 
                onClick={handleConfirmSubmit}
                disabled={submitting}
                style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
              >
                {submitting && <Loader2 className="animate-spin" size={16} />}
                Xác nhận nộp
              </button>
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
