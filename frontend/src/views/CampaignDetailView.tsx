import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { 
  ArrowLeft, Clock, Plus, Users, FileSpreadsheet, 
  ExternalLink, RefreshCw, Loader2, AlertTriangle, AlertCircle, Trash2,
  ArrowUp, ArrowDown, CheckCircle2, MessageSquare, History,
  ChevronDown, ChevronUp
} from 'lucide-react';
import { api } from '../api';

interface User {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  organization_name: string | null;
}

interface FormField {
  id?: number;
  code: string;
  label: string;
  field_type: 'TEXT' | 'NUMBER' | 'DATE' | 'BOOLEAN' | 'SELECT';
  placeholder: string;
  required: boolean;
  order: number;
  options: string[] | null;
}



interface FormTemplateDetail {
  id: number;
  title: string;
  code: string;
  description?: string;
  fields?: FormField[];
}

interface CampaignFormAssignment {
  id: number;
  user: number;
  user_detail: {
    id: number;
    username: string;
    first_name: string;
    last_name: string;
    organization_name: string | null;
  };
  status: 'ASSIGNED' | 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REVISION_REQUIRED' | 'UNCOMPLETED';
  drive_permission_status?: 'PENDING' | 'GRANTED' | 'FAILED';
  drive_permission_error?: string | null;
  submitted_at: string | null;
  comment?: string | null;
}

interface CampaignForm {
  id: number;
  campaign: number;
  form_template: number;
  form_template_detail: FormTemplateDetail;
  spreadsheet_id: string | null;
  spreadsheet_url?: string | null;
  is_external_sheet?: boolean;
  assignments: CampaignFormAssignment[];
}

interface CampaignDetail {
  id: number;
  title: string;
  description: string;
  drive_folder_id: string | null;
  drive_folder_url?: string | null;
  end_date: string;
  is_active: boolean;
  created_at: string;
  campaign_forms: CampaignForm[];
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

const getColumnLetter = (index: number): string => {
  let temp = index;
  let letter = '';
  while (temp >= 0) {
    letter = String.fromCharCode((temp % 26) + 65) + letter;
    temp = Math.floor(temp / 26) - 1;
  }
  return letter;
};

const generateSlug = (text: string): string => {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Remove Vietnamese diacritics
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_]/g, '_') // Keep only lowercase alphanumeric and underscore
    .replace(/_+/g, '_')         // Replace multiple underscores with a single one
    .replace(/^_+|_+$/g, '');     // Trim leading/trailing underscores
};

export default function CampaignDetailView() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [campaign, setCampaign] = useState<CampaignDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<User[]>([]);
  
  // Modals & Action state (Design / Edit template)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<FormTemplateDetail | null>(null);
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [codeSuffix, setCodeSuffix] = useState('');
  const [description, setDescription] = useState('');
  const [fields, setFields] = useState<FormField[]>([]);
  const [fieldOptionsText, setFieldOptionsText] = useState<{ [key: number]: string }>({});

  // Delete CampaignForm state
  const [deleteTarget, setDeleteTarget] = useState<CampaignForm | null>(null);
  const [deleting, setDeleting] = useState(false);
  
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [selectedCampaignForm, setSelectedCampaignForm] = useState<CampaignForm | null>(null);
  const [selectedUserIds, setSelectedUserIds] = useState<number[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterOrgName, setFilterOrgName] = useState('');
  
  // States for Review & Approve/Reject Assignment
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [selectedAssignment, setSelectedAssignment] = useState<CampaignFormAssignment | null>(null);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewActionLoading, setReviewActionLoading] = useState(false);
  const [selectedCampaignFormForReview, setSelectedCampaignFormForReview] = useState<CampaignForm | null>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditLogsLoading, setAuditLogsLoading] = useState(false);
  const [showAllLogs, setShowAllLogs] = useState(false);

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncingPerms, setSyncingPerms] = useState<{ [key: number]: boolean }>({});

  // States for Creating Form By Sheet Link Modal (3rd Option)
  const [sheetLinkCreateModalOpen, setSheetLinkCreateModalOpen] = useState(false);
  const [createSheetLinkInput, setCreateSheetLinkInput] = useState('');
  const [creatingBySheetLink, setCreatingBySheetLink] = useState(false);
  const [assignmentSearchTerms, setAssignmentSearchTerms] = useState<{ [key: number]: string }>({});

  // States for Alert & Confirm Custom Modals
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
    actionLabel?: string;
    type?: 'primary' | 'danger' | 'success';
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
    actionLabel: 'Xác nhận',
    type: 'primary'
  });

  const showAlert = (title: string, message: string, type: 'success' | 'error' | 'warning' = 'success') => {
    setAlertModal({
      isOpen: true,
      title,
      message,
      type
    });
  };

  const showConfirm = (
    title: string,
    message: string,
    onConfirm: () => void,
    actionLabel = 'Xác nhận',
    type: 'primary' | 'danger' | 'success' = 'primary'
  ) => {
    setConfirmModal({
      isOpen: true,
      title,
      message,
      onConfirm: () => {
        setConfirmModal(prev => ({ ...prev, isOpen: false }));
        onConfirm();
      },
      actionLabel,
      type
    });
  };

  const fetchCampaignDetail = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await api.get(`/campaigns/${id}/`);
      setCampaign(data);
      
      const usersData = await api.get('/users/?limit=200&role=USER');
      setUsers(usersData.results || usersData);
    } catch (err) {
      console.error(err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  // Tự động làm mới dữ liệu ngầm liên tục khi còn cán bộ có trạng thái phân quyền Drive 'PENDING'
  useEffect(() => {
    if (!campaign?.campaign_forms) return;
    const hasPending = campaign.campaign_forms.some(cf => 
      cf.assignments?.some(asm => asm.drive_permission_status === 'PENDING')
    );
    if (!hasPending) return;

    const interval = setInterval(() => {
      fetchCampaignDetail(true);
    }, 2500);

    return () => clearInterval(interval);
  }, [campaign]);


  const fetchAuditLogs = async (assignmentId: number) => {
    setAuditLogsLoading(true);
    try {
      const response = await api.get(`/audit-logs/?assignment=${assignmentId}`);
      const logs = Array.isArray(response) ? response : (response.results || []);
      setAuditLogs(logs);
    } catch (err: any) {
      console.error('Failed to fetch audit logs:', err);
    } finally {
      setAuditLogsLoading(false);
    }
  };

  const handleOpenReview = async (cf: CampaignForm, asm: CampaignFormAssignment) => {
    setSelectedCampaignFormForReview(cf);
    setSelectedAssignment(asm);
    setReviewModalOpen(true);
    setReviewComment('');
    setShowAllLogs(false);
    setAuditLogs([]);
    fetchAuditLogs(asm.id);
  };

  const handleRejectAssignment = async () => {
    if (!selectedAssignment || !selectedCampaignFormForReview) return;
    if (!reviewComment.trim()) {
      showAlert('Cảnh báo', 'Vui lòng nhập lý do yêu cầu sửa đổi.', 'warning');
      return;
    }

    showConfirm(
      'Xác nhận yêu cầu sửa đổi',
      'Bạn có chắc chắn muốn gửi yêu cầu sửa đổi báo cáo này cho cán bộ không?',
      async () => {
        setReviewActionLoading(true);
        try {
          await api.post(`/assignments/${selectedAssignment.id}/reject_revision/`, {
            comment: reviewComment.trim()
          });
          showAlert('Thành công', 'Đã gửi yêu cầu sửa đổi thành công!', 'success');
          setReviewModalOpen(false);
          fetchCampaignDetail();
        } catch (err: any) {
          showAlert('Lỗi', err.message || 'Không thể gửi yêu cầu sửa đổi.', 'error');
        } finally {
          setReviewActionLoading(false);
        }
      },
      'Gửi yêu cầu',
      'danger'
    );
  };

  useEffect(() => {
    fetchCampaignDetail();
  }, [id]);

  useEffect(() => {
    if (!campaign) return;
    
    // Kiểm tra xem có cần poll để cập nhật thông tin Google Drive hoặc Google Sheet đang tạo ngầm hay không
    const needsDrive = !campaign.drive_folder_id;
    const needsSheets = campaign.campaign_forms.some(cf => !cf.spreadsheet_id);
    
    if (!needsDrive && !needsSheets) return;

    const interval = setInterval(async () => {
      try {
        const data = await api.get(`/campaigns/${id}/`);
        setCampaign(data);
        
        const stillNeedsDrive = !data.drive_folder_id;
        const stillNeedsSheets = data.campaign_forms.some((cf: any) => !cf.spreadsheet_id);
        if (!stillNeedsDrive && !stillNeedsSheets) {
          clearInterval(interval);
        }
      } catch (err) {
        console.error("Polling error:", err);
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [campaign, id]);


  const openAssignModal = (cf: CampaignForm) => {
    setSelectedCampaignForm(cf);
    setSelectedUserIds(cf.assignments.map(asm => asm.user));
    setAssignModalOpen(true);
    setSearchQuery('');
    setFilterOrgName('');
    setError('');
  };

  const handleAssignUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCampaignForm) return;
    
    setSubmitting(true);
    setError('');

    try {
      // Gọi API PATCH /api/campaign-forms/{id}/ để cập nhật danh sách phân công hàng loạt
      await api.patch(`/campaign-forms/${selectedCampaignForm.id}/`, {
        assigned_users: selectedUserIds
      });
      setAssignModalOpen(false);
      setSelectedUserIds([]);
      fetchCampaignDetail(true);
      showAlert('Thành công', 'Cập nhật phân công cán bộ thành công!', 'success');
    } catch (err: any) {
      setError(err.message || 'Không thể phân công cán bộ.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncToSheets = async (cf: CampaignForm) => {
    setSyncing(true);
    try {
      // Gọi API đồng bộ Google Sheet cụ thể
      await api.post(`/campaign-forms/${cf.id}/sync_google_sheet/`);
      showAlert('Thành công', 'Đồng bộ dữ liệu của biểu mẫu lên Google Sheets thành công!', 'success');
      fetchCampaignDetail();
    } catch (err: any) {
      showAlert('Lỗi', err.message || 'Đồng bộ Google Sheets thất bại.', 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleSyncDrivePermissions = async (cf: CampaignForm) => {
    setSyncingPerms(prev => ({ ...prev, [cf.id]: true }));
    try {
      await api.post(`/campaign-forms/${cf.id}/sync-permissions/`);
      showAlert('Thành công', 'Đã bắt đầu tiến trình đồng bộ lại quyền Google Drive cho các cán bộ dưới nền!', 'success');
      setTimeout(() => {
        fetchCampaignDetail();
      }, 2000);
    } catch (err: any) {
      showAlert('Lỗi', err.message || 'Không thể đồng bộ quyền Google Drive.', 'error');
    } finally {
      setSyncingPerms(prev => ({ ...prev, [cf.id]: false }));
    }
  };

  const openCreateBySheetLinkModal = () => {
    setCreateSheetLinkInput('');
    setError('');
    setSheetLinkCreateModalOpen(true);
  };

  const handleCreateFormBySheetLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createSheetLinkInput.trim()) {
      setError('Vui lòng nhập đường link Google Sheet.');
      return;
    }

    setCreatingBySheetLink(true);
    setError('');

    try {
      const baseTitle = campaign?.title?.trim() || 'Đợt báo cáo';
      const letters = generateCodeFromName(baseTitle) || 'MAU';
      const suffix = String(Math.floor(1000 + Math.random() * 9000));
      const generatedCode = `EXT_SHEET_${letters}_${suffix}`;
      const generatedTitle = baseTitle;

      // 1. Tạo mới FormTemplate đơn giản với 1 cột Họ tên mặc định
      const newTpl = await api.post('/form-templates/', {
        title: generatedTitle,
        code: generatedCode,
        description: 'Biểu mẫu được tạo tự động từ link Google Sheet có sẵn.',
        fields: [
          { code: 'ho_ten', label: 'Họ và tên', field_type: 'TEXT', placeholder: 'Nhập họ và tên...', required: true, order: 1, options: null }
        ]
      });

      // 2. Gán FormTemplate này vào CampaignForm kèm theo spreadsheet_id từ link Google Sheet Admin nhập
      await api.post('/campaign-forms/', {
        campaign: parseInt(id!),
        form_template: newTpl.id,
        spreadsheet_id: createSheetLinkInput.trim()
      });

      showAlert('Thành công', 'Đã tạo mẫu biểu và gắn link Google Sheet thành công!', 'success');
      setSheetLinkCreateModalOpen(false);
      fetchCampaignDetail();
    } catch (err: any) {
      setError(err.message || 'Không thể tạo mẫu biểu từ đường link Google Sheet.');
    } finally {
      setCreatingBySheetLink(false);
    }
  };

  const openAddTemplateModal = () => {
    const suffix = String(Math.floor(1000 + Math.random() * 9000));
    setCodeSuffix(suffix);
    setEditingTemplate(null);
    setTitle('');
    setCode(suffix);
    setDescription('');
    setFields([
      { code: 'ho_ten', label: 'Họ và tên', field_type: 'TEXT', placeholder: 'Nhập họ và tên...', required: true, order: 1, options: null }
    ]);
    setFieldOptionsText({});
    setError('');
    setModalOpen(true);
  };



  const addField = () => {
    const nextOrder = fields.length > 0 ? Math.max(...fields.map(f => f.order)) + 1 : 1;
    const colLetter = getColumnLetter(fields.length);
    setFields([
      ...fields,
      { 
        code: `cot_${colLetter.toLowerCase()}`, 
        label: `Cột ${colLetter}`, 
        field_type: 'TEXT', 
        placeholder: '', 
        required: false, 
        order: nextOrder, 
        options: null 
      }
    ]);
  };

  const removeField = (index: number) => {
    const newFields = [...fields];
    newFields.splice(index, 1);
    setFields(newFields);
    
    // Shift the keys of fieldOptionsText
    setFieldOptionsText(prev => {
      const next: { [key: number]: string } = {};
      Object.keys(prev).forEach(keyStr => {
        const key = parseInt(keyStr);
        if (key < index) {
          next[key] = prev[key];
        } else if (key > index) {
          next[key - 1] = prev[key];
        }
      });
      return next;
    });
  };

  const moveField = (index: number, direction: 'up' | 'down') => {
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === fields.length - 1) return;
    
    const newFields = [...fields];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const temp = newFields[index];
    newFields[index] = newFields[targetIndex];
    newFields[targetIndex] = temp;
    
    setFields(newFields);

    // Swap options text map keys as well
    setFieldOptionsText(prev => {
      const next = { ...prev };
      const tempText = next[index];
      if (targetIndex in next) {
        next[index] = next[targetIndex];
      } else {
        delete next[index];
      }
      if (tempText !== undefined) {
        next[targetIndex] = tempText;
      } else {
        delete next[targetIndex];
      }
      return next;
    });
  };

  const updateField = (index: number, key: keyof FormField, value: any) => {
    const newFields = [...fields];
    const prevField = newFields[index];
    
    if (key === 'label') {
      const generatedCode = generateSlug(value);
      newFields[index] = { 
        ...prevField, 
        label: value, 
        code: generatedCode || `cot_${getColumnLetter(index).toLowerCase()}`
      };
    } else if (key === 'field_type') {
      newFields[index] = { 
        ...prevField, 
        field_type: value,
        options: value === 'SELECT' ? ['Tùy chọn 1', 'Tùy chọn 2'] : null 
      };
      if (value === 'SELECT') {
        setFieldOptionsText(prev => ({
          ...prev,
          [index]: 'Tùy chọn 1, Tùy chọn 2'
        }));
      } else {
        setFieldOptionsText(prev => {
          const next = { ...prev };
          delete next[index];
          return next;
        });
      }
    } else {
      newFields[index] = { ...prevField, [key]: value };
    }

    setFields(newFields);
  };

  const handleSubmitTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !code) {
      setError('Vui lòng nhập tên và mã mẫu biểu.');
      return;
    }

    if (fields.length === 0) {
      setError('Mẫu biểu phải có ít nhất 1 cột dữ liệu.');
      return;
    }

    // Validate duplicate column codes
    const codes = fields.map(f => f.code);
    const uniqueCodes = new Set(codes);
    if (codes.length !== uniqueCodes.size) {
      setError('Mã các cột trong mẫu biểu không được trùng nhau.');
      return;
    }

    setSubmitting(true);
    setError('');

    const payload = {
      title,
      code: code.toUpperCase(),
      description,
      fields: fields.map((f, i) => {
        let opts = f.options;
        if (f.field_type === 'SELECT' && f.options) {
          opts = f.options.map(o => o.trim()).filter(Boolean);
        } else if (f.field_type !== 'SELECT') {
          opts = null;
        }
        return {
          ...f,
          options: opts,
          order: i + 1
        };
      })
    };

    try {
      if (editingTemplate) {
        await api.put(`/form-templates/${editingTemplate.id}/`, payload);
        setModalOpen(false);
        fetchCampaignDetail();
      } else {
        const newTpl = await api.post('/form-templates/', payload);
        await api.post('/campaign-forms/', { 
          campaign: parseInt(id!), 
          form_template: newTpl.id
        });
        setModalOpen(false);
        fetchCampaignDetail();
      }
    } catch (err: any) {
      setError(err.message || 'Thao tác thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteCampaignForm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/campaign-forms/${deleteTarget.id}/`);
      setDeleteTarget(null);
      fetchCampaignDetail();
    } catch (err: any) {
      showAlert('Lỗi', err.message || 'Không thể xóa mẫu biểu khỏi đợt báo cáo.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', padding: '100px 0', alignItems: 'center', justifyContent: 'center' }}>
        <Loader2 className="animate-spin" size={32} color="var(--primary)" />
      </div>
    );
  }

  if (!campaign) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
        <AlertTriangle size={32} style={{ marginBottom: '12px', color: 'var(--danger)' }} />
        <div>Không tìm thấy thông tin đợt báo cáo.</div>
        <button className="btn btn-primary" style={{ marginTop: '16px' }} onClick={() => navigate('/campaigns')}>
          Quay lại danh sách
        </button>
      </div>
    );
  }

  const isExpired = new Date() > new Date(campaign.end_date);

  // Sinh link mock Google Sheet cho phía Admin nếu database lưu spreadsheet_id
  const getGoogleSheetUrl = (spreadsheetId: string | null) => {
    if (!spreadsheetId) return null;
    return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
  };

  // Sinh link mock Google Drive folder cho Campaign
  const getDriveFolderUrl = (folderId: string | null) => {
    if (!folderId) return null;
    return `https://drive.google.com/drive/folders/${folderId}`;
  };

  const driveFolderUrl = campaign.drive_folder_url || getDriveFolderUrl(campaign.drive_folder_id);
  const getDisplayFormTitle = (cf: CampaignForm, isExternal: boolean) => {
    if (!isExternal) return cf.form_template_detail.title;
    return cf.form_template_detail.title
      .replace(/^Google Sheet có sẵn\s*-\s*/i, '')
      .replace(/\s*-\s*\d{4,}$/g, '')
      .trim() || cf.form_template_detail.title;
  };

  return (
    <div>
      {/* Back Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '24px' }}>
        <button className="btn btn-secondary" style={{ padding: '8px' }} onClick={() => navigate('/campaigns')}>
          <ArrowLeft size={16} />
        </button>
        <div>
          <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>Quay lại danh sách đợt báo cáo</span>
          <h2 style={{ fontSize: '22px', fontWeight: 700, color: 'var(--text-title)' }}>{campaign.title}</h2>
        </div>
      </div>

      {/* Info Card Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '24px', marginBottom: '32px' }}>
        {/* Detail info */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-title)', marginBottom: '12px' }}>
              Mục đích & Hướng dẫn
            </h3>
            <p style={{ fontSize: '14px', color: 'var(--text-main)', lineHeight: '1.6', marginBottom: '20px', whiteSpace: 'pre-line' }}>
              {campaign.description || 'Không có mô tả chi tiết được thiết lập.'}
            </p>
          </div>
          
          {campaign.drive_folder_id ? (
            <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>THƯ MỤC LƯU TRỮ TRÊN CLOUD</div>
                <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--primary)' }}>Google Drive Folder</div>
              </div>
              {driveFolderUrl && (
                <a 
                  href={driveFolderUrl} 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  className="btn btn-primary"
                  style={{ padding: '8px 16px', fontSize: '13px', display: 'flex', gap: '6px' }}
                >
                  <ExternalLink size={14} /> Mở Folder Drive
                </a>
              )}
            </div>
          ) : (
            <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '16px', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-muted)' }}>
              <Loader2 className="animate-spin" size={14} color="var(--primary)" />
              <span style={{ fontSize: '13px' }}>Đang khởi tạo thư mục Google Drive... (Tự động tải lại sau vài giây)</span>
            </div>
          )}
        </div>

        {/* Deadline and Status */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '4px' }}>TRẠNG THÁI HỆ THỐNG</div>
            <div>
              {isExpired ? (
                <span className="badge badge-danger" style={{ fontSize: '13px', padding: '6px 12px' }}>
                  Đã hết hạn (Đang Khóa)
                </span>
              ) : (
                <span className="badge badge-success" style={{ fontSize: '13px', padding: '6px 12px' }}>
                  Đang thu thập dữ liệu
                </span>
              )}
            </div>
          </div>

          <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '12px' }}>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px', marginBottom: '4px' }}>
              <Clock size={14} /> Hạn chót nộp báo cáo (Deadline):
            </div>
            <div style={{ fontSize: '16px', fontWeight: 700, color: isExpired ? 'var(--danger)' : 'var(--text-title)' }}>
              {new Date(campaign.end_date).toLocaleString('vi-VN')}
            </div>
            {isExpired && (
              <small style={{ color: 'var(--danger)', display: 'block', marginTop: '4px', fontWeight: 500 }}>
                ⚠️ Toàn bộ form nhập liệu đã chuyển sang chế độ Chỉ đọc (Read-only).
              </small>
            )}
          </div>

        </div>
      </div>

      {/* Campaign Forms List */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '2px solid var(--primary)', paddingBottom: '8px' }}>
        <h3 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-title)' }}>
          Danh Sách File Excel Đang Thu Thập
        </h3>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button className="btn btn-primary" style={{ padding: '6px 12px', fontSize: '13px' }} onClick={openAddTemplateModal}>
            <Plus size={14} /> Tạo mới Mẫu biểu Excel
          </button>
          <button className="btn btn-success" style={{ padding: '6px 12px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '4px', color: 'white' }} onClick={openCreateBySheetLinkModal}>
            <ExternalLink size={14} /> Gắn link Google Sheet có sẵn
          </button>
        </div>
      </div>

      {campaign.campaign_forms.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
          <FileSpreadsheet size={32} style={{ marginBottom: '12px', color: 'var(--text-muted)' }} />
          <div>Chưa đính kèm Mẫu biểu nào vào đợt báo cáo này.</div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {campaign.campaign_forms.map(cf => {
            const sheetUrl = cf.spreadsheet_url || getGoogleSheetUrl(cf.spreadsheet_id);
            const isExternal = cf.is_external_sheet || cf.form_template_detail?.code?.startsWith('EXT_SHEET_');

            return (
              <div key={cf.id} className="card" style={{ padding: '20px' }}>
                {/* Form Title & Sheet link */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', borderBottom: '1px solid var(--border-color)', paddingBottom: '12px', marginBottom: '16px' }}>
                  <div>
                    {!isExternal && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                        <span className="badge badge-primary">{cf.form_template_detail.code}</span>
                      </div>
                    )}
                    <h4 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--text-title)' }}>
                      {getDisplayFormTitle(cf, isExternal)}
                    </h4>
                    
                    {!sheetUrl && isExternal ? (
                      <div style={{ fontSize: '13px', marginTop: '6px', display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--warning)' }}>
                        <AlertTriangle size={14} /> <span>Chưa gắn link Google Sheet.</span>
                      </div>
                    ) : null}
                  </div>
                  
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {!isExternal && (
                      <button className="btn btn-secondary" style={{ padding: '8px 14px', fontSize: '13px', display: 'flex', gap: '6px' }} onClick={() => handleSyncToSheets(cf)} disabled={syncing}>
                        {syncing ? <Loader2 className="animate-spin" size={14} /> : <RefreshCw size={14} />}
                        Đồng bộ
                      </button>
                    )}

                    {/* Google Sheet Link button */}
                    {sheetUrl ? (
                      <a 
                        href={sheetUrl} 
                        target="_blank" 
                        rel="noopener noreferrer" 
                        className="btn btn-success" 
                        style={{ padding: '8px 14px', fontSize: '13px', display: 'flex', gap: '6px', color: 'white' }}
                      >
                        <ExternalLink size={14} /> Google Sheets
                      </a>
                    ) : !isExternal ? (
                      <div 
                        style={{ padding: '8px 14px', fontSize: '13px', display: 'flex', gap: '6px', alignItems: 'center', color: 'var(--text-muted)', backgroundColor: 'var(--bg-app)', borderRadius: 'var(--radius-sm)' }}
                        title="Đang khởi tạo tệp Google Sheets chạy ngầm"
                      >
                        <Loader2 className="animate-spin" size={14} color="var(--primary)" />
                        Đang tạo Sheet...
                      </div>
                    ) : null}

                    <button 
                      className="btn btn-danger" 
                      style={{ padding: '8px 14px', fontSize: '13px', display: 'flex', gap: '6px' }} 
                      onClick={() => setDeleteTarget(cf)}
                    >
                      <Trash2 size={14} /> Xóa
                    </button>
                  </div>
                </div>

                {/* Assignment Table / Grid */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '10px' }}>
                    <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Users size={14} /> Danh sách cán bộ được phân công ({cf.assignments.length} người):
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {cf.assignments.length > 0 && (
                        <input
                          type="text"
                          className="form-control"
                          placeholder="🔍 Tìm tên / đơn vị..."
                          value={assignmentSearchTerms[cf.id] || ''}
                          onChange={(e) => setAssignmentSearchTerms({ ...assignmentSearchTerms, [cf.id]: e.target.value })}
                          style={{ padding: '4px 10px', fontSize: '12px', width: '170px' }}
                        />
                      )}
                      <button 
                        className="btn btn-secondary" 
                        style={{ padding: '4px 10px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}
                        onClick={() => handleSyncDrivePermissions(cf)}
                        disabled={syncingPerms[cf.id] || cf.assignments.length === 0}
                        title="Đồng bộ lại quyền Google Drive cho toàn bộ cán bộ được phân công"
                      >
                        {syncingPerms[cf.id] ? <Loader2 className="animate-spin" size={12} /> : <RefreshCw size={12} />}
                        Đồng bộ quyền Drive
                      </button>
                      <button className="btn btn-primary" style={{ padding: '4px 10px', fontSize: '12px' }} onClick={() => openAssignModal(cf)}>
                        <Plus size={12} /> Giao nhiệm vụ
                      </button>
                    </div>
                  </div>

                  {/* Thanh tóm tắt tiến độ phân quyền Google Drive */}
                  {(() => {
                    const total = cf.assignments.length;
                    if (total === 0) return null;
                    const granted = cf.assignments.filter(a => a.drive_permission_status === 'GRANTED').length;
                    const pending = cf.assignments.filter(a => a.drive_permission_status === 'PENDING').length;
                    const failed = cf.assignments.filter(a => a.drive_permission_status === 'FAILED').length;

                    return (
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '6px 12px',
                        backgroundColor: pending > 0 ? '#fefce8' : failed > 0 ? '#fef2f2' : '#f0fdf4',
                        border: `1px solid ${pending > 0 ? '#fef08a' : failed > 0 ? '#fecaca' : '#bbf7d0'}`,
                        borderRadius: 'var(--radius-sm)',
                        fontSize: '12px',
                        marginBottom: '10px',
                        gap: '8px',
                        flexWrap: 'wrap'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          {pending > 0 ? (
                            <>
                              <Loader2 className="animate-spin" size={14} color="#ca8a04" />
                              <span style={{ color: '#854d0e', fontWeight: 500 }}>
                                Đang phân quyền Google Drive ({granted}/{total} cán bộ đã cấp quyền)...
                              </span>
                            </>
                          ) : failed > 0 ? (
                            <>
                              <AlertCircle size={14} color="#dc2626" />
                              <span style={{ color: '#991b1b', fontWeight: 500 }}>
                                Phân quyền Drive: <strong>{granted}/{total}</strong> cán bộ ({failed} cán bộ chưa có quyền do thiếu/lỗi Gmail)
                              </span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 size={14} color="#16a34a" />
                              <span style={{ color: '#166534', fontWeight: 500 }}>
                                Đã phân quyền Google Sheet thành công cho toàn bộ <strong>{granted}/{total}</strong> cán bộ.
                              </span>
                            </>
                          )}
                        </div>
                        {failed > 0 && (
                          <span style={{ fontSize: '11px', color: '#991b1b', fontStyle: 'italic' }}>
                            * Cán bộ chưa có Gmail vẫn nhập liệu bình thường qua Bảng Web nội bộ
                          </span>
                        )}
                      </div>
                    );
                  })()}

                  {cf.assignments.length === 0 ? (
                    <div style={{ fontSize: '13px', color: 'var(--text-muted)', padding: '14px', backgroundColor: 'var(--bg-app)', borderRadius: 'var(--radius-sm)', fontStyle: 'italic', textAlign: 'center' }}>
                      Chưa phân công cho cán bộ địa phương nào.
                    </div>
                  ) : (
                    <div style={{ maxHeight: '340px', overflowY: 'auto', paddingRight: '2px' }}>
                      {(() => {
                        const searchTerm = (assignmentSearchTerms[cf.id] || '').toLowerCase().trim();
                        const filtered = cf.assignments.filter(asm => {
                          if (!searchTerm) return true;
                          const fullName = `${asm.user_detail.first_name} ${asm.user_detail.last_name}`.toLowerCase();
                          const org = (asm.user_detail.organization_name || '').toLowerCase();
                          const username = (asm.user_detail.username || '').toLowerCase();
                          return fullName.includes(searchTerm) || org.includes(searchTerm) || username.includes(searchTerm);
                        });

                        if (filtered.length === 0) {
                          return (
                            <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontStyle: 'italic', padding: '14px', backgroundColor: 'var(--bg-app)', borderRadius: 'var(--radius-sm)', fontSize: '13px' }}>
                              Không tìm thấy cán bộ phù hợp với từ khóa "{assignmentSearchTerms[cf.id]}".
                            </div>
                          );
                        }


                        const pendingList = filtered.filter(asm => asm.status !== 'SUBMITTED' && asm.status !== 'APPROVED');
                        const submittedList = filtered.filter(asm => asm.status === 'SUBMITTED' || asm.status === 'APPROVED');

                        const renderAssignmentCard = (asm: CampaignFormAssignment) => {
                          const isMailFailed = asm.drive_permission_status === 'FAILED';

                          return (
                            <div 
                              key={asm.id}
                              onClick={() => handleOpenReview(cf, asm)}
                              title={isMailFailed ? (asm.drive_permission_error || "Chưa cấp quyền Google Drive (Email chưa đúng). Cán bộ vẫn nhập liệu bình thường qua Bảng Web.") : undefined}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                padding: '8px 10px',
                                backgroundColor: isMailFailed ? '#fef2f2' : 'var(--bg-card)',
                                border: `1px solid ${isMailFailed ? '#fecaca' : 'var(--border-color)'}`,
                                borderRadius: 'var(--radius-sm)',
                                cursor: 'pointer',
                                transition: 'all 0.15s ease',
                                gap: '8px'
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.borderColor = isMailFailed ? '#ef4444' : 'var(--primary)';
                                e.currentTarget.style.backgroundColor = isMailFailed ? '#fee2e2' : '#f8fafc';
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.borderColor = isMailFailed ? '#fecaca' : 'var(--border-color)';
                                e.currentTarget.style.backgroundColor = isMailFailed ? '#fef2f2' : 'var(--bg-card)';
                              }}
                            >
                              {/* Họ tên & Đơn vị */}
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ 
                                  fontWeight: 600, 
                                  fontSize: '12px', 
                                  color: isMailFailed ? '#991b1b' : 'var(--text-title)',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis'
                                }} title={`${asm.user_detail.first_name} ${asm.user_detail.last_name}`}>
                                  {asm.user_detail.first_name} {asm.user_detail.last_name}
                                </div>
                                <div style={{ 
                                  fontSize: '11px', 
                                  color: isMailFailed ? '#b91c1c' : 'var(--text-muted)',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  marginTop: '1px'
                                }} title={asm.user_detail.organization_name || 'Không có đơn vị'}>
                                  {asm.user_detail.organization_name || <span style={{ fontStyle: 'italic' }}>Không có đơn vị</span>}
                                </div>
                              </div>

                              {/* Nút xem chi tiết */}
                              <div style={{ flexShrink: 0 }}>
                                <button 
                                  type="button"
                                  className="btn btn-secondary" 
                                  style={{ 
                                    padding: '3px 7px', 
                                    fontSize: '11px', 
                                    whiteSpace: 'nowrap',
                                    backgroundColor: isMailFailed ? '#fff' : undefined,
                                    borderColor: isMailFailed ? '#fca5a5' : undefined
                                  }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenReview(cf, asm);
                                  }}
                                >
                                  Xem chi tiết
                                </button>
                              </div>
                            </div>
                          );
                        };

                        return (
                          <div style={{ 
                            display: 'grid', 
                            gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', 
                            gap: '14px',
                            alignItems: 'start'
                          }}>
                            {/* CỘT 1: CHƯA ĐIỀN / ĐANG THỰC HIỆN */}
                            <div style={{ 
                              backgroundColor: '#fffdfa', 
                              border: '1px solid #fed7aa', 
                              borderRadius: 'var(--radius-sm)', 
                              padding: '12px',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '10px'
                            }}>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '4px', borderBottom: '1px solid #ffedd5' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <Clock size={13} color="#d97706" />
                                  <span style={{ fontSize: '12px', fontWeight: 700, color: '#b45309', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                                    Chưa điền / Đang thực hiện
                                  </span>
                                </div>
                                <span className="badge badge-warning" style={{ fontSize: '11px', padding: '2px 7px' }}>
                                  {pendingList.length}
                                </span>
                              </div>

                              {pendingList.length === 0 ? (
                                <div style={{ padding: '14px', fontSize: '12px', color: '#166534', backgroundColor: '#f0fdf4', border: '1px dashed #bbf7d0', borderRadius: 'var(--radius-sm)', fontStyle: 'italic', textAlign: 'center' }}>
                                  🎉 Tất cả cán bộ đã hoàn thành và nộp báo cáo.
                                </div>
                              ) : (
                                <div style={{ 
                                  display: 'grid', 
                                  gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', 
                                  gap: '8px', 
                                  maxHeight: '340px', 
                                  overflowY: 'auto', 
                                  paddingRight: '2px' 
                                }}>
                                  {pendingList.map(asm => renderAssignmentCard(asm))}
                                </div>
                              )}
                            </div>

                            {/* CỘT 2: ĐÃ ĐIỀN / ĐÃ NỘP BÁO CÁO */}
                            <div style={{ 
                              backgroundColor: '#f8fdf9', 
                              border: '1px solid #bbf7d0', 
                              borderRadius: 'var(--radius-sm)', 
                              padding: '12px',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '10px'
                            }}>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '4px', borderBottom: '1px solid #dcfce7' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <CheckCircle2 size={13} color="#16a34a" />
                                  <span style={{ fontSize: '12px', fontWeight: 700, color: '#15803d', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                                    Đã điền / Đã nộp báo cáo
                                  </span>
                                </div>
                                <span className="badge badge-success" style={{ fontSize: '11px', padding: '2px 7px' }}>
                                  {submittedList.length}
                                </span>
                              </div>

                              {submittedList.length === 0 ? (
                                <div style={{ padding: '14px', fontSize: '12px', color: 'var(--text-muted)', backgroundColor: 'var(--bg-app)', border: '1px dashed var(--border-color)', borderRadius: 'var(--radius-sm)', fontStyle: 'italic', textAlign: 'center' }}>
                                  Chưa có cán bộ nào nộp báo cáo.
                                </div>
                              ) : (
                                <div style={{ 
                                  display: 'grid', 
                                  gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', 
                                  gap: '8px', 
                                  maxHeight: '340px', 
                                  overflowY: 'auto', 
                                  paddingRight: '2px' 
                                }}>
                                  {submittedList.map(asm => renderAssignmentCard(asm))}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}


      {/* Modal Phân công cán bộ */}
      {assignModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h3 className="modal-title">Giao Nhiệm Vụ Cho Cán Bộ</h3>
              <button className="btn-close" onClick={() => setAssignModalOpen(false)}>×</button>
            </div>
            <form onSubmit={handleAssignUser}>
              <div className="modal-body">
                {error && <div className="login-alert" style={{ marginBottom: '16px' }}>{error}</div>}
                
                <div style={{ marginBottom: '16px' }}>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>BIỂU MẪU ĐANG PHÂN CÔNG:</div>
                  <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-title)' }}>
                    {selectedCampaignForm?.form_template_detail.title}
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label" style={{ fontWeight: 600, display: 'block', marginBottom: '8px' }}>
                    Chọn cán bộ địa phương phụ trách nhập liệu *
                  </label>
                  
                  {/* Tìm kiếm và Lọc theo đơn vị */}
                  <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="Tìm kiếm cán bộ (tên, tài khoản, đơn vị)..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      style={{ flex: 1, fontSize: '13px' }}
                    />
                    
                    <select
                      className="form-control"
                      value={filterOrgName}
                      onChange={(e) => setFilterOrgName(e.target.value)}
                      style={{ width: '160px', fontSize: '13px' }}
                    >
                      <option value="">-- Tất cả đơn vị --</option>
                      {Array.from(new Set(users.map(u => u.organization_name).filter(Boolean) as string[])).map(orgName => (
                        <option key={orgName} value={orgName}>{orgName}</option>
                      ))}
                    </select>
                  </div>

                  {/* Lọc danh sách hiển thị */}
                  {(() => {
                    const filteredUsers = users.filter(u => {
                      const matchSearch = 
                        u.username.toLowerCase().includes(searchQuery.toLowerCase()) ||
                        `${u.first_name} ${u.last_name}`.toLowerCase().includes(searchQuery.toLowerCase()) ||
                        (u.organization_name || '').toLowerCase().includes(searchQuery.toLowerCase());
                      const matchOrg = !filterOrgName || u.organization_name === filterOrgName;
                      return matchSearch && matchOrg;
                    });

                    const handleSelectAll = () => {
                      const filteredUserIds = filteredUsers.map(u => u.id);
                      setSelectedUserIds(prev => Array.from(new Set([...prev, ...filteredUserIds])));
                    };

                    const handleDeselectAll = () => {
                      const filteredUserIds = filteredUsers.map(u => u.id);
                      setSelectedUserIds(prev => prev.filter(id => !filteredUserIds.includes(id)));
                    };

                    return (
                      <>
                        {/* Các nút Chọn nhanh */}
                        <div style={{ display: 'flex', gap: '8px', marginBottom: '8px', fontSize: '12px' }}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '2px 8px', fontSize: '11px' }}
                            onClick={handleSelectAll}
                            disabled={filteredUsers.length === 0}
                          >
                            Chọn tất cả kết quả ({filteredUsers.length})
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '2px 8px', fontSize: '11px' }}
                            onClick={handleDeselectAll}
                            disabled={filteredUsers.length === 0}
                          >
                            Bỏ chọn tất cả kết quả
                          </button>
                        </div>

                        {/* Danh sách Checkbox cuộn */}
                        <div 
                          style={{ 
                            border: '1px solid var(--border-color)', 
                            borderRadius: 'var(--radius-sm)', 
                            maxHeight: '250px', 
                            overflowY: 'auto', 
                            padding: '8px 12px',
                            backgroundColor: 'var(--bg-app)'
                          }}
                        >
                          {filteredUsers.length === 0 ? (
                            <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-muted)', fontStyle: 'italic', fontSize: '13px' }}>
                              Không tìm thấy cán bộ phù hợp.
                            </div>
                          ) : (
                            filteredUsers.map(u => {
                              const isChecked = selectedUserIds.includes(u.id);
                              const handleCheckboxChange = () => {
                                if (isChecked) {
                                  setSelectedUserIds(prev => prev.filter(id => id !== u.id));
                                } else {
                                  setSelectedUserIds(prev => [...prev, u.id]);
                                }
                              };
                              return (
                                <label 
                                  key={u.id} 
                                  style={{ 
                                    display: 'flex', 
                                    alignItems: 'center', 
                                    gap: '8px', 
                                    padding: '6px 0', 
                                    cursor: 'pointer',
                                    fontSize: '13px',
                                    borderBottom: '1px solid rgba(0,0,0,0.03)',
                                    marginBottom: 0
                                  }}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={handleCheckboxChange}
                                    disabled={submitting}
                                  />
                                  <span>
                                    <strong>{u.first_name} {u.last_name}</strong>{' '}
                                    <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>
                                      ({u.organization_name || 'Không đơn vị'}) - @{u.username}
                                    </span>
                                  </span>
                                </label>
                              );
                            })
                          )}
                        </div>

                        {/* Số lượng đã chọn hiển thị phía dưới */}
                        <div style={{ marginTop: '8px', fontSize: '12px', color: 'var(--text-muted)', textAlign: 'right' }}>
                          Đã chọn: <strong>{selectedUserIds.length}</strong> / {users.length} cán bộ.
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setAssignModalOpen(false)} disabled={submitting}>
                  Hủy bỏ
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? <Loader2 className="animate-spin" size={16} /> : 'Lưu phân công'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Xem Chi Tiết Nhật Ký Nộp & Phê Duyệt Báo Cáo Của Từng Cán Bộ */}
      {reviewModalOpen && selectedAssignment && selectedCampaignFormForReview && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '90%', width: '850px' }}>
            <div className="modal-header">
              <div>
                <span className="badge badge-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <History size={12} /> Nhật ký nộp sheet
                </span>
                <h3 className="modal-title" style={{ marginTop: '4px' }}>
                  Chi tiết báo cáo: {selectedAssignment.user_detail.first_name} {selectedAssignment.user_detail.last_name}
                </h3>
                <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                  Đơn vị: {selectedAssignment.user_detail.organization_name || 'Không có'} | Biểu mẫu: {selectedCampaignFormForReview.form_template_detail.title}
                </span>
              </div>
              <button className="btn-close" onClick={() => setReviewModalOpen(false)}>×</button>
            </div>

            <div className="modal-body" style={{ maxHeight: 'calc(100vh - 240px)', overflowY: 'auto' }}>
              
              {/* Thông tin trạng thái */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '14px' }}>
                <div className="card" style={{ padding: '8px 12px', display: 'flex', alignItems: 'center', gap: '10px', borderLeft: '4px solid var(--primary)' }}>
                  <Users size={18} color="var(--primary)" />
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>CÁN BỘ BÁO CÁO</div>
                    <div style={{ fontSize: '13px', fontWeight: 700 }}>
                      {selectedAssignment.user_detail.first_name} {selectedAssignment.user_detail.last_name} (@{selectedAssignment.user_detail.username})
                    </div>
                  </div>
                </div>

                <div className="card" style={{ 
                  padding: '8px 12px', 
                  display: 'flex', 
                  alignItems: 'center', 
                  gap: '10px', 
                  borderLeft: `4px solid ${
                    selectedAssignment.status === 'APPROVED' ? 'var(--success)' :
                    selectedAssignment.status === 'SUBMITTED' ? '#3b82f6' :
                    selectedAssignment.status === 'REVISION_REQUIRED' ? 'var(--warning)' :
                    selectedAssignment.status === 'UNCOMPLETED' ? 'var(--danger)' :
                    'var(--text-muted)'
                  }` 
                }}>
                  {selectedAssignment.status === 'APPROVED' ? (
                    <CheckCircle2 size={18} color="var(--success)" />
                  ) : selectedAssignment.status === 'SUBMITTED' ? (
                    <CheckCircle2 size={18} color="#3b82f6" />
                  ) : selectedAssignment.status === 'REVISION_REQUIRED' ? (
                    <AlertTriangle size={18} color="var(--warning)" />
                  ) : selectedAssignment.status === 'UNCOMPLETED' ? (
                    <AlertTriangle size={18} color="var(--danger)" />
                  ) : (
                    <Clock size={18} color="var(--text-muted)" />
                  )}
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>TRẠNG THÁI HIỆN TẠI</div>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: selectedAssignment.status === 'UNCOMPLETED' ? 'var(--danger)' : 'var(--text-title)' }}>
                       {selectedAssignment.status === 'APPROVED' ? 'Đã nộp báo cáo' :
                        selectedAssignment.status === 'SUBMITTED' ? 'Đã nộp báo cáo' :
                        selectedAssignment.status === 'REVISION_REQUIRED' ? 'Yêu cầu sửa đổi' :
                        selectedAssignment.status === 'UNCOMPLETED' ? 'Không hoàn thành (Đã quá hạn)' :
                        'Đang điền (Lưu nháp)'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Lịch sử Nhật ký nộp sheet */}
              <div style={{ marginBottom: '14px' }}>
                {(() => {
                  const filteredLogs = auditLogs.filter((log: any) => ['SUBMIT', 'REJECT_REVISION', 'APPROVE'].includes(log.action));
                  const displayLogs = showAllLogs ? filteredLogs : filteredLogs.slice(0, 1);

                  return (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                        <h4 style={{ fontSize: '13px', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <History size={15} /> Nhật ký nộp sheet
                        </h4>
                        {filteredLogs.length > 1 && (
                          <button
                            type="button"
                            style={{
                              background: 'none',
                              border: 'none',
                              color: 'var(--primary)',
                              fontSize: '12px',
                              fontWeight: 600,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '2px 6px',
                              borderRadius: 'var(--radius-sm)'
                            }}
                            onClick={() => setShowAllLogs(!showAllLogs)}
                          >
                            {showAllLogs ? (
                              <>Thu gọn <ChevronUp size={14} /></>
                            ) : (
                              <>Xem thêm lịch sử sửa ({filteredLogs.length - 1} lần trước) <ChevronDown size={14} /></>
                            )}
                          </button>
                        )}
                      </div>

                      {auditLogsLoading ? (
                        <div style={{ display: 'flex', padding: '24px 0', alignItems: 'center', justifyContent: 'center' }}>
                          <Loader2 className="animate-spin" size={20} color="var(--primary)" />
                        </div>
                      ) : filteredLogs.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: '16px', color: 'var(--text-muted)', backgroundColor: 'var(--bg-app)', borderRadius: 'var(--radius-sm)', fontStyle: 'italic', fontSize: '12px' }}>
                          Chưa có lịch sử nộp báo cáo nào được ghi nhận.
                        </div>
                      ) : (
                        <div 
                          style={{ 
                            display: 'flex', 
                            flexDirection: 'column', 
                            gap: '6px',
                            maxHeight: showAllLogs ? '220px' : 'none',
                            overflowY: showAllLogs ? 'auto' : 'visible',
                            paddingRight: showAllLogs ? '4px' : '0'
                          }}
                        >
                          {displayLogs.map((log: any) => {
                            const dateStr = new Date(log.created_at).toLocaleString('vi-VN');
                            return (
                              <div key={log.id} className="card" style={{ padding: '6px 12px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    <span className={`badge ${
                                      log.action === 'APPROVE' ? 'badge-success' :
                                      log.action === 'REJECT_REVISION' ? 'badge-danger' :
                                      log.action === 'SUBMIT' ? 'badge-primary' :
                                      'badge-secondary'
                                    }`} style={{ fontWeight: 600, fontSize: '11px', padding: '2px 8px' }}>
                                      {log.action === 'SUBMIT' ? 'Nộp báo cáo' : 
                                       log.action === 'REJECT_REVISION' ? 'Yêu cầu sửa đổi' : 
                                       log.action_display}
                                    </span>
                                    <span style={{ fontWeight: 600, fontSize: '12px' }}>
                                      {log.user_detail ? `${log.user_detail.first_name} ${log.user_detail.last_name} (@${log.user_detail.username})` : 'Hệ thống'}
                                    </span>
                                  </div>
                                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{dateStr}</span>
                                </div>

                                {log.action === 'REJECT_REVISION' && log.new_value && (
                                  <div style={{ fontSize: '12px', fontStyle: 'italic', color: 'var(--text-muted)', backgroundColor: 'var(--bg-app)', padding: '4px 8px', borderRadius: 'var(--radius-sm)', marginTop: '2px' }}>
                                    Lý do yêu cầu sửa đổi: {log.new_value}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>

              {/* Phần ý kiến phản hồi nếu có */}
              {selectedAssignment.status === 'REVISION_REQUIRED' && selectedAssignment.comment && (
                <div className="card" style={{ padding: '8px 12px', backgroundColor: '#fef2f2', borderColor: '#fee2e2', color: '#991b1b', marginBottom: '12px' }}>
                  <h5 style={{ fontSize: '12px', fontWeight: 700, marginBottom: '2px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <MessageSquare size={13} /> Ý kiến yêu cầu sửa đổi trước đó:
                  </h5>
                  <p style={{ fontSize: '12px', margin: 0, whiteSpace: 'pre-line' }}>{selectedAssignment.comment}</p>
                </div>
              )}

              {/* Phần Yêu cầu sửa đổi (Admin gửi phản hồi) */}
              {(selectedAssignment.status === 'APPROVED' || selectedAssignment.status === 'SUBMITTED') && (
                <div className="card" style={{ padding: '8px 12px', borderLeft: '3px solid var(--danger)', marginTop: '10px', marginBottom: '8px' }}>
                  <h5 style={{ fontSize: '13px', fontWeight: 700, marginBottom: '4px', color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <AlertTriangle size={14} /> Yêu cầu cán bộ chỉnh sửa lại báo cáo
                  </h5>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '6px' }}>
                    Nhập lý do để cán bộ biết cần chỉnh sửa và nộp lại báo cáo.
                  </p>
                  <div className="form-group" style={{ marginBottom: '6px' }}>
                    <textarea
                      className="form-control"
                      placeholder="Nhập lý do yêu cầu sửa đổi..."
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      disabled={reviewActionLoading}
                      rows={2}
                      style={{ fontSize: '12px', padding: '6px 10px' }}
                    />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn btn-danger"
                      style={{ padding: '5px 12px', fontSize: '12px', display: 'flex', gap: '6px', alignItems: 'center' }}
                      onClick={handleRejectAssignment}
                      disabled={reviewActionLoading || !reviewComment.trim()}
                    >
                      {reviewActionLoading ? <Loader2 className="animate-spin" size={13} /> : <AlertTriangle size={13} />}
                      Gửi yêu cầu chỉnh sửa lại
                    </button>
                  </div>
                </div>
              )}

            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setReviewModalOpen(false)} disabled={reviewActionLoading}>
                Đóng lại
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Design/Edit Template */}
      {modalOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '95%', width: '1000px' }}>
            <div className="modal-header">
              <h3 className="modal-title">
                {editingTemplate ? `Chỉnh sửa cấu trúc: ${editingTemplate.title}` : 'Thiết kế Mẫu biểu Excel Mới'}
              </h3>
              <button className="btn-close" onClick={() => setModalOpen(false)}>×</button>
            </div>
            <form onSubmit={handleSubmitTemplate}>
              <div className="modal-body" style={{ maxHeight: 'calc(100vh - 220px)', overflowY: 'auto' }}>
                {error && <div className="login-alert" style={{ marginBottom: '16px' }}>{error}</div>}
                
                <div className="form-group" style={{ marginBottom: '24px' }}>
                  <label className="form-label">Tên mẫu biểu *</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Ví dụ: Báo cáo cơ sở vật chất năm học"
                    value={title}
                    onChange={(e) => {
                      const newTitle = e.target.value;
                      setTitle(newTitle);
                      if (!editingTemplate) {
                        const letters = generateCodeFromName(newTitle);
                        setCode(letters ? `${letters}_${codeSuffix}` : codeSuffix);
                      }
                    }}
                    disabled={submitting}
                    required
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', borderBottom: '2px solid var(--primary)', paddingBottom: '6px' }}>
                  <h4 style={{ fontWeight: 600, color: 'var(--text-title)' }}>Thiết Kế Các Cột Dữ Liệu (Excel Columns)</h4>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button type="button" className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: '13px' }} onClick={addField} disabled={submitting}>
                      <Plus size={14} /> Thêm cột mới (Cột {getColumnLetter(fields.length)})
                    </button>
                  </div>
                </div>

                <style>{`
                  .sheet-editor-container {
                    margin-top: 16px;
                    border-radius: var(--radius-sm);
                    overflow-x: auto;
                    border: 1px solid var(--border-color);
                    box-shadow: var(--shadow-sm);
                  }
                  .sheet-editor-table {
                    width: 100%;
                    min-width: 800px;
                    border-collapse: collapse;
                    font-size: 13px;
                    background-color: var(--bg-card);
                  }
                  .sheet-editor-table th {
                    background-color: #f1f5f9;
                    color: var(--text-title);
                    font-weight: 600;
                    border: 1px solid var(--border-color);
                    padding: 10px 12px;
                    font-size: 12px;
                  }
                  .sheet-editor-table td {
                    border: 1px solid var(--border-color);
                    padding: 4px 6px;
                    vertical-align: middle;
                  }
                  .sheet-row-index {
                    background-color: #f8fafc;
                    color: var(--text-muted);
                    font-weight: 600;
                    text-align: center;
                    border-right: 2px solid var(--border-color) !important;
                    user-select: none;
                    font-size: 11px;
                    padding: 8px 4px !important;
                  }
                  .sheet-cell-input {
                    width: 100%;
                    border: 1px solid transparent;
                    background: transparent;
                    padding: 6px 10px;
                    font-size: 13px;
                    color: var(--text-title);
                    outline: none;
                    border-radius: var(--radius-sm);
                    transition: all 0.15s;
                  }
                  .sheet-cell-input:hover {
                    border-color: var(--border-color);
                    background-color: rgba(0,0,0,0.01);
                  }
                  .sheet-cell-input:focus {
                    border-color: var(--primary);
                    background-color: var(--bg-card);
                    box-shadow: 0 0 0 2px var(--primary-light);
                  }
                  .sheet-cell-select {
                    width: 100%;
                    border: 1px solid transparent;
                    background: transparent;
                    padding: 6px 10px;
                    font-size: 13px;
                    color: var(--text-title);
                    outline: none;
                    cursor: pointer;
                    border-radius: var(--radius-sm);
                    transition: all 0.15s;
                  }
                  .sheet-cell-select:hover {
                    border-color: var(--border-color);
                    background-color: rgba(0,0,0,0.01);
                  }
                  .sheet-cell-select:focus {
                    border-color: var(--primary);
                    background-color: var(--bg-card);
                    box-shadow: 0 0 0 2px var(--primary-light);
                  }
                  .sheet-cell-checkbox {
                    width: 18px;
                    height: 18px;
                    cursor: pointer;
                    accent-color: var(--primary);
                  }
                  .sheet-action-btn {
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    width: 28px;
                    height: 28px;
                    border-radius: var(--radius-sm);
                    border: 1px solid transparent;
                    background: transparent;
                    color: var(--text-muted);
                    cursor: pointer;
                    transition: all 0.15s;
                  }
                  .sheet-action-btn:hover {
                    background-color: #f1f5f9;
                    color: var(--text-title);
                  }
                  .sheet-action-btn.delete:hover {
                    background-color: var(--danger-light);
                    color: var(--danger);
                  }
                  .sheet-action-container {
                    display: flex;
                    justify-content: center;
                    align-items: center;
                    gap: 4px;
                  }
                  [data-theme="dark"] .sheet-editor-table th {
                    background-color: #1e293b;
                  }
                  [data-theme="dark"] .sheet-row-index {
                    background-color: #0f172a;
                    border-right: 2px solid #334155 !important;
                  }
                  [data-theme="dark"] .sheet-action-btn:hover {
                    background-color: #334155;
                  }
                `}</style>

                <div className="sheet-editor-container">
                  <table className="sheet-editor-table">
                    <thead>
                      <tr>
                        <th style={{ width: '90px', textAlign: 'center' }}>Cột Sheet</th>
                        <th style={{ width: '30%' }}>Tên cột hiển thị (Tiêu đề cột) *</th>
                        <th style={{ width: '20%' }}>Kiểu dữ liệu *</th>
                        <th style={{ width: '30%' }}>Tùy chọn lựa chọn (Ngăn cách bởi dấu phẩy)</th>
                        <th style={{ width: '10%', textAlign: 'center' }}>Bắt buộc</th>
                        <th style={{ width: '100px', textAlign: 'center' }}>Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fields.map((field, index) => (
                        <tr key={index}>
                          <td className="sheet-row-index">
                            {getColumnLetter(index)} ({index + 1})
                          </td>
                          <td>
                            <input
                              type="text"
                              className="sheet-cell-input"
                              placeholder="Ví dụ: Họ và tên, Số lượng..."
                              value={field.label}
                              onChange={(e) => updateField(index, 'label', e.target.value)}
                              disabled={submitting}
                              required
                            />
                          </td>
                          <td>
                            <select
                              className="sheet-cell-select"
                              value={field.field_type}
                              onChange={(e) => updateField(index, 'field_type', e.target.value)}
                              disabled={submitting}
                            >
                              <option value="TEXT">Văn bản (Text)</option>
                              <option value="NUMBER">Số (Number)</option>
                              <option value="DATE">Ngày tháng (Date)</option>
                              <option value="BOOLEAN">Đúng/Sai (Checkbox)</option>
                              <option value="SELECT">Danh sách lựa chọn (Select)</option>
                            </select>
                          </td>
                          <td>
                            {field.field_type === 'SELECT' ? (
                              <input
                                type="text"
                                className="sheet-cell-input"
                                placeholder="Ví dụ: Lựa chọn 1, Lựa chọn 2"
                                value={fieldOptionsText[index] !== undefined ? fieldOptionsText[index] : (field.options ? field.options.join(', ') : '')}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setFieldOptionsText(prev => ({ ...prev, [index]: val }));
                                  updateField(index, 'options', val.split(','));
                                }}
                                disabled={submitting}
                              />
                            ) : (
                              <div style={{ color: 'var(--text-muted)', fontSize: '11px', paddingLeft: '10px', fontStyle: 'italic' }}>
                                Không áp dụng
                              </div>
                            )}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <input
                              type="checkbox"
                              className="sheet-cell-checkbox"
                              checked={field.required}
                              onChange={(e) => updateField(index, 'required', e.target.checked)}
                              disabled={submitting}
                            />
                          </td>
                          <td>
                            <div className="sheet-action-container">
                              <button
                                type="button"
                                className="sheet-action-btn"
                                onClick={() => moveField(index, 'up')}
                                disabled={submitting || index === 0}
                                title="Di chuyển lên"
                              >
                                <ArrowUp size={14} />
                              </button>
                              <button
                                type="button"
                                className="sheet-action-btn"
                                onClick={() => moveField(index, 'down')}
                                disabled={submitting || index === fields.length - 1}
                                title="Di chuyển xuống"
                              >
                                <ArrowDown size={14} />
                              </button>
                              <button
                                type="button"
                                className="sheet-action-btn delete"
                                onClick={() => removeField(index)}
                                disabled={submitting || fields.length === 1}
                                title="Xóa cột"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={submitting}>
                  Hủy bỏ
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? <Loader2 className="animate-spin" size={16} /> : (editingTemplate ? 'Lưu thay đổi' : 'Tạo và đính kèm')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Custom Confirm Delete CampaignForm */}
      {deleteTarget && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '500px' }}>
            <div className="modal-header" style={{ borderBottom: '1px solid var(--danger-light)' }}>
              <h3 className="modal-title" style={{ color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertTriangle size={20} /> Cảnh báo quan trọng
              </h3>
              <button className="btn-close" onClick={() => setDeleteTarget(null)}>×</button>
            </div>
            <div className="modal-body" style={{ padding: '24px 16px' }}>
              <p style={{ fontSize: '15px', lineHeight: '1.6', color: 'var(--text-title)' }}>
                Bạn có chắc chắn muốn xóa biểu mẫu <strong>{deleteTarget.form_template_detail.title}</strong> khỏi đợt báo cáo này?
              </p>
              <p style={{ fontSize: '14px', lineHeight: '1.6', color: 'var(--danger)', marginTop: '8px', fontWeight: 600 }}>
                ⚠️ Hành động này sẽ xóa toàn bộ các phân công cán bộ, tệp Google Sheet liên quan trên Google Drive và toàn bộ dữ liệu báo cáo đã nộp của các đơn vị. Hành động này không thể hoàn tác!
              </p>
            </div>
            <div className="modal-footer" style={{ borderTop: '1px solid var(--border-color)' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>
                Hủy bỏ
              </button>
              <button type="button" className="btn btn-danger" onClick={handleDeleteCampaignForm} disabled={deleting}>
                {deleting ? <Loader2 className="animate-spin" size={16} /> : 'Xác nhận xóa'}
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

      {/* Modal Option 3: Tạo mới Mẫu biểu bằng Link Google Sheet có sẵn */}
      {sheetLinkCreateModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '580px' }}>
            <div className="modal-header">
              <h3 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ExternalLink size={20} color="var(--success)" />
                Gắn link Google Sheet có sẵn
              </h3>
              <button className="btn-close" onClick={() => setSheetLinkCreateModalOpen(false)}>×</button>
            </div>
            <form onSubmit={handleCreateFormBySheetLink}>
              <div className="modal-body" style={{ padding: '20px' }}>
                {error && <div className="login-alert" style={{ marginBottom: '16px' }}>{error}</div>}

                <div className="form-group" style={{ marginBottom: '20px' }}>
                  <label className="form-label">
                    Đường link hoặc ID Google Sheet (Admin đã tạo trước) <span style={{ color: 'var(--danger)' }}>*</span>
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5.../edit"
                    value={createSheetLinkInput}
                    onChange={(e) => setCreateSheetLinkInput(e.target.value)}
                    disabled={creatingBySheetLink}
                    required
                  />
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '6px' }}>
                    Dán toàn bộ đường link trình duyệt Google Sheet do bạn khởi tạo từ trước.
                  </div>
                </div>

                <div style={{ 
                  backgroundColor: '#eff6ff', 
                  border: '1px solid #bfdbfe', 
                  borderRadius: 'var(--radius-sm)', 
                  padding: '12px 14px', 
                  fontSize: '13px', 
                  color: '#1e40af', 
                  lineHeight: '1.5' 
                }}>
                  💡 <strong>Bảo mật phân quyền:</strong> Hệ thống sẽ tự động phân quyền truy cập Google Sheet đích danh cho tài khoản Email của từng cán bộ được phân công. Người không được giao việc sẽ không thể truy cập hoặc chỉnh sửa file.
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setSheetLinkCreateModalOpen(false)} disabled={creatingBySheetLink}>
                  Hủy bỏ
                </button>
                <button type="submit" className="btn btn-success" style={{ color: 'white' }} disabled={creatingBySheetLink}>
                  {creatingBySheetLink ? <Loader2 className="animate-spin" size={16} /> : 'Tạo mẫu biểu & Gắn link'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Actions Modal */}
      {confirmModal.isOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h3 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {confirmModal.type === 'danger' ? <AlertTriangle size={20} color="var(--danger)" /> : <CheckCircle2 size={20} color="var(--success)" />}
                {confirmModal.title}
              </h3>
              <button className="btn-close" onClick={() => setConfirmModal({ ...confirmModal, isOpen: false })}>×</button>
            </div>
            <div className="modal-body" style={{ padding: '20px' }}>
              <p style={{ fontSize: '14px', lineHeight: '1.6', color: 'var(--text-main)' }}>
                {confirmModal.message}
              </p>
            </div>
            <div className="modal-footer">
              <button 
                type="button" 
                className="btn btn-secondary" 
                onClick={() => setConfirmModal({ ...confirmModal, isOpen: false })}
              >
                Hủy bỏ
              </button>
              <button 
                type="button" 
                className={
                  confirmModal.type === 'danger' ? 'btn btn-danger' : 
                  confirmModal.type === 'success' ? 'btn btn-success' : 'btn btn-primary'
                } 
                onClick={confirmModal.onConfirm}
              >
                {confirmModal.actionLabel || 'Xác nhận'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
