import React, { useState, useEffect, useRef } from 'react';
import { 
  Folder, 
  FolderPlus, 
  Upload, 
  FileText, 
  FileSpreadsheet, 
  File, 
  Image, 
  Archive, 
  ChevronRight, 
  ArrowLeft, 
  Download, 
  Eye, 
  Trash2, 
  Search, 
  Grid, 
  List, 
  HardDrive, 
  X, 
  AlertCircle, 
  CheckCircle2, 
  Loader2,
  FileCheck
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../App';

interface FolderItem {
  id: number;
  name: string;
  parent: number | null;
  created_by_name: string | null;
  subfolders_count: number;
  files_count: number;
  ancestors?: { id: number; name: string }[];
  created_at: string;
  updated_at: string;
}

interface FileItem {
  id: number;
  name: string;
  folder: number | null;
  file: string;
  file_url: string;
  file_size: number;
  file_type: string;
  description?: string | null;
  uploaded_by_name: string | null;
  created_at: string;
  updated_at: string;
}

export default function DocumentsView() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN' || user?.role === 'SUB_ADMIN';

  // Explorer state
  const [currentFolderId, setCurrentFolderId] = useState<number | null>(null);
  const [currentFolder, setCurrentFolder] = useState<FolderItem | null>(null);
  const [ancestors, setAncestors] = useState<{ id: number; name: string }[]>([]);
  const [subfolders, setSubfolders] = useState<FolderItem[]>([]);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [fileTypeFilter, setFileTypeFilter] = useState('ALL');
  const [viewMode, setViewMode] = useState<'GRID' | 'LIST'>('GRID');

  // Modals state
  const [isNewFolderOpen, setIsNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Preview Modal
  const [previewFile, setPreviewFile] = useState<FileItem | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const handleOpenPreview = async (file: FileItem) => {
    setPreviewFile(file);
    setPreviewBlobUrl(null);
    setPreviewLoading(true);
    try {
      const blob = await api.getBlob(`/document-files/${file.id}/preview/`);
      const url = URL.createObjectURL(blob);
      setPreviewBlobUrl(url);
    } catch (err: any) {
      console.error('Failed to load preview:', err);
      setError(err.message || 'Không thể xem trước tệp tài liệu này.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleClosePreview = () => {
    if (previewBlobUrl) {
      URL.revokeObjectURL(previewBlobUrl);
    }
    setPreviewFile(null);
    setPreviewBlobUrl(null);
  };

  const handleDownloadFile = async (file: FileItem) => {
    try {
      const blob = await api.getBlob(`/document-files/${file.id}/download/`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      alert(err.message || 'Tải tệp thất bại.');
    }
  };

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Load explorer content
  const fetchExplorerData = async (folderId: number | null = currentFolderId, search = searchQuery) => {
    setLoading(true);
    setError('');
    try {
      let url = '/document-folders/explorer/?';
      if (folderId) {
        url += `folder_id=${folderId}&`;
      }
      if (search.trim()) {
        url += `search=${encodeURIComponent(search.trim())}&`;
      }
      const data = await api.get(url);
      setCurrentFolder(data.current_folder || null);
      setAncestors(data.ancestors || []);
      setSubfolders(data.subfolders || []);
      setFiles(data.files || []);
    } catch (err: any) {
      console.error('Failed to fetch documents:', err);
      setError(err.message || 'Không thể tải danh sách tài liệu.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchExplorerData(currentFolderId, searchQuery);
  }, [currentFolderId]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchExplorerData(currentFolderId, searchQuery);
  };

  const handleFolderClick = (folderId: number) => {
    setSearchQuery('');
    setCurrentFolderId(folderId);
  };

  const handleNavigateUp = () => {
    if (!currentFolder) return;
    if (ancestors.length > 1) {
      const parentFolder = ancestors[ancestors.length - 2];
      setCurrentFolderId(parentFolder.id);
    } else {
      setCurrentFolderId(null);
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) {
      setError('Vui lòng nhập tên thư mục.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await api.post('/document-folders/', {
        name: newFolderName.trim(),
        parent: currentFolderId,
      });
      setNewFolderName('');
      setIsNewFolderOpen(false);
      setSuccess('Tạo thư mục mới thành công!');
      setTimeout(() => setSuccess(''), 3000);
      fetchExplorerData(currentFolderId);
    } catch (err: any) {
      setError(err.message || 'Không thể tạo thư mục.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteFolder = async (folder: FolderItem, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm(`Bạn có chắc chắn muốn xóa thư mục "${folder.name}" và toàn bộ tệp bên trong?`)) {
      return;
    }
    try {
      await api.delete(`/document-folders/${folder.id}/`);
      setSuccess(`Đã xóa thư mục "${folder.name}".`);
      setTimeout(() => setSuccess(''), 3000);
      fetchExplorerData(currentFolderId);
    } catch (err: any) {
      setError(err.message || 'Không thể xóa thư mục.');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setUploadFiles(Array.from(e.target.files));
    }
  };

  const handleUploadFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadFiles.length === 0) {
      setError('Vui lòng chọn ít nhất một tệp tài liệu để tải lên.');
      return;
    }
    setSubmitting(true);
    setError('');

    try {
      for (const file of uploadFiles) {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('name', file.name);
        if (currentFolderId) {
          formData.append('folder', currentFolderId.toString());
        }
        await api.post('/document-files/', formData);
      }
      setUploadFiles([]);
      setIsUploadOpen(false);
      setSuccess(`Tải lên thành công ${uploadFiles.length} tệp tài liệu!`);
      setTimeout(() => setSuccess(''), 3000);
      fetchExplorerData(currentFolderId);
    } catch (err: any) {
      setError(err.message || 'Tải tệp lên thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteFile = async (file: FileItem, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm(`Bạn có chắc chắn muốn xóa tệp "${file.name}"?`)) {
      return;
    }
    try {
      await api.delete(`/document-files/${file.id}/`);
      setSuccess(`Đã xóa tệp "${file.name}".`);
      setTimeout(() => setSuccess(''), 3000);
      fetchExplorerData(currentFolderId);
    } catch (err: any) {
      setError(err.message || 'Không thể xóa tệp.');
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  const getFileIcon = (fileType: string) => {
    const ft = (fileType || '').toLowerCase();
    if (ft === 'pdf') {
      return <FileText size={32} color="#ef4444" />;
    }
    if (['doc', 'docx'].includes(ft)) {
      return <FileText size={32} color="#2563eb" />;
    }
    if (['xls', 'xlsx', 'csv'].includes(ft)) {
      return <FileSpreadsheet size={32} color="#16a34a" />;
    }
    if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ft)) {
      return <Image size={32} color="#8b5cf6" />;
    }
    if (['zip', 'rar', '7z', 'tar'].includes(ft)) {
      return <Archive size={32} color="#eab308" />;
    }
    return <File size={32} color="#64748b" />;
  };

  const filteredFiles = files.filter(f => {
    if (fileTypeFilter === 'ALL') return true;
    const ft = (f.file_type || '').toLowerCase();
    if (fileTypeFilter === 'PDF') return ft === 'pdf';
    if (fileTypeFilter === 'WORD') return ['doc', 'docx'].includes(ft);
    if (fileTypeFilter === 'EXCEL') return ['xls', 'xlsx', 'csv'].includes(ft);
    if (fileTypeFilter === 'OTHER') return !['pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv'].includes(ft);
    return true;
  });

  return (
    <div className="container" style={{ paddingBottom: '60px' }}>
      {/* Header View */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: '20px',
        flexWrap: 'wrap',
        gap: '16px'
      }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-title)', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Folder size={28} color="#0284c7" /> Kho Tài Liệu & Văn Bản
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px' }}>
            Quản lý, tra cứu và tải về các văn bản chỉ đạo, biểu mẫu, tài liệu hướng dẫn nghiệp vụ
          </p>
        </div>

        {/* Action Buttons for Admin */}
        {isAdmin && (
          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600 }}
              onClick={() => {
                setError('');
                setIsNewFolderOpen(true);
              }}
            >
              <FolderPlus size={16} color="#0284c7" /> + Thư mục mới
            </button>

            <button
              type="button"
              className="btn btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600 }}
              onClick={() => {
                setError('');
                setIsUploadOpen(true);
              }}
            >
              <Upload size={16} /> Tải tệp lên
            </button>
          </div>
        )}
      </div>

      {/* Alerts */}
      {error && (
        <div className="card" style={{ padding: '12px 16px', backgroundColor: '#fef2f2', borderColor: '#fee2e2', color: '#991b1b', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="card" style={{ padding: '12px 16px', backgroundColor: '#f0fdf4', borderColor: '#dcfce7', color: '#166534', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CheckCircle2 size={18} />
          <span>{success}</span>
        </div>
      )}

      {/* Explorer Container */}
      <div className="card" style={{ padding: '0', overflow: 'hidden', boxShadow: '0 4px 20px rgba(0,0,0,0.05)', border: '1px solid var(--border-color)' }}>
        
        {/* Path Navigation Breadcrumb Bar */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          padding: '12px 18px',
          backgroundColor: '#f8fafc',
          borderBottom: '1px solid var(--border-color)',
          gap: '8px',
          flexWrap: 'wrap'
        }}>
          {currentFolderId !== null && (
            <button
              type="button"
              onClick={handleNavigateUp}
              className="btn btn-secondary"
              style={{ padding: '4px 8px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}
              title="Lên một cấp thư mục"
            >
              <ArrowLeft size={14} /> Lên cấp trên
            </button>
          )}

          {/* Breadcrumbs */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', fontSize: '13px' }}>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setCurrentFolderId(null);
              }}
              style={{
                border: 'none',
                background: 'none',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                fontWeight: currentFolderId === null ? 700 : 500,
                color: currentFolderId === null ? 'var(--primary)' : 'var(--text-main)',
                padding: '4px 6px',
                borderRadius: 'var(--radius-sm)'
              }}
            >
              <HardDrive size={14} color="#0284c7" /> Thư mục gốc
            </button>

            {ancestors.map((item, idx) => {
              const isLast = idx === ancestors.length - 1;
              return (
                <React.Fragment key={item.id}>
                  <ChevronRight size={14} color="#94a3b8" />
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setCurrentFolderId(item.id);
                    }}
                    style={{
                      border: 'none',
                      background: 'none',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontWeight: isLast ? 700 : 500,
                      color: isLast ? 'var(--primary)' : 'var(--text-main)',
                      padding: '4px 6px',
                      borderRadius: 'var(--radius-sm)'
                    }}
                  >
                    <Folder size={14} color="#eab308" /> {item.name}
                  </button>
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Toolbar: Search, Filter, ViewMode */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '12px 18px',
          borderBottom: '1px solid var(--border-color)',
          backgroundColor: '#ffffff',
          flexWrap: 'wrap',
          gap: '12px'
        }}>
          {/* Search Form */}
          <form onSubmit={handleSearchSubmit} style={{ display: 'flex', gap: '8px', flex: '1', maxWidth: '400px' }}>
            <div style={{ position: 'relative', width: '100%' }}>
              <Search size={16} style={{ position: 'absolute', left: '10px', top: '10px', color: '#94a3b8' }} />
              <input
                type="text"
                className="form-control"
                placeholder="Tìm kiếm tài liệu, thư mục..."
                style={{ paddingLeft: '34px', fontSize: '13px', height: '36px' }}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-secondary" style={{ padding: '0 12px', height: '36px', fontSize: '13px' }}>
              Tìm
            </button>
          </form>

          {/* Filter by Type & View Switcher */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {/* Filter Tabs */}
            <div style={{ display: 'flex', backgroundColor: '#f1f5f9', padding: '3px', borderRadius: '6px', fontSize: '12px' }}>
              {[
                { key: 'ALL', label: 'Tất cả' },
                { key: 'PDF', label: 'PDF' },
                { key: 'WORD', label: 'Word' },
                { key: 'EXCEL', label: 'Excel' },
                { key: 'OTHER', label: 'Khác' },
              ].map(t => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setFileTypeFilter(t.key)}
                  style={{
                    border: 'none',
                    background: fileTypeFilter === t.key ? '#ffffff' : 'transparent',
                    color: fileTypeFilter === t.key ? 'var(--text-title)' : 'var(--text-muted)',
                    fontWeight: fileTypeFilter === t.key ? 600 : 400,
                    padding: '4px 10px',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    boxShadow: fileTypeFilter === t.key ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                    transition: 'all 0.15s'
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* View Mode Toggle */}
            <div style={{ display: 'flex', gap: '2px', border: '1px solid var(--border-color)', borderRadius: '6px', padding: '2px' }}>
              <button
                type="button"
                onClick={() => setViewMode('GRID')}
                style={{
                  border: 'none',
                  background: viewMode === 'GRID' ? '#e2e8f0' : 'transparent',
                  padding: '4px 8px',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center'
                }}
                title="Xem dạng Lưới biểu tượng"
              >
                <Grid size={16} color={viewMode === 'GRID' ? '#0f172a' : '#64748b'} />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('LIST')}
                style={{
                  border: 'none',
                  background: viewMode === 'LIST' ? '#e2e8f0' : 'transparent',
                  padding: '4px 8px',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center'
                }}
                title="Xem dạng Danh sách chi tiết"
              >
                <List size={16} color={viewMode === 'LIST' ? '#0f172a' : '#64748b'} />
              </button>
            </div>
          </div>
        </div>

        {/* Content Area */}
        <div style={{ padding: '20px', minHeight: '380px' }}>
          {loading ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '60px 0', color: 'var(--text-muted)' }}>
              <Loader2 className="animate-spin" size={32} color="var(--primary)" />
              <span style={{ marginTop: '12px', fontSize: '14px' }}>Đang tải danh sách tài liệu...</span>
            </div>
          ) : subfolders.length === 0 && filteredFiles.length === 0 ? (
            <div style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '60px 20px',
              color: 'var(--text-muted)',
              textAlign: 'center'
            }}>
              <Folder size={48} color="#cbd5e1" style={{ marginBottom: '12px' }} />
              <div style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-title)', marginBottom: '4px' }}>
                Thư mục này đang trống
              </div>
              <p style={{ fontSize: '13px', maxWidth: '350px' }}>
                {isAdmin 
                  ? 'Chưa có tài liệu nào trong thư mục này. Bạn có thể bấm "Tạo thư mục mới" hoặc "Tải tệp lên".'
                  : 'Hiện chưa có văn bản nào được tải lên trong thư mục này.'}
              </p>
            </div>
          ) : (
            <div>
              {/* SUBFOLDERS SECTION */}
              {subfolders.length > 0 && (
                <div style={{ marginBottom: '24px' }}>
                  <div style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', letterSpacing: '0.5px', marginBottom: '12px' }}>
                    Thư mục ({subfolders.length})
                  </div>
                  
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                    gap: '12px'
                  }}>
                    {subfolders.map((folder) => (
                      <div
                        key={folder.id}
                        onClick={() => handleFolderClick(folder.id)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          padding: '12px 14px',
                          backgroundColor: '#f8fafc',
                          border: '1px solid var(--border-color)',
                          borderRadius: 'var(--radius-sm)',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease',
                          userSelect: 'none',
                          position: 'relative'
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.backgroundColor = '#f1f5f9';
                          e.currentTarget.style.borderColor = '#cbd5e1';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = '#f8fafc';
                          e.currentTarget.style.borderColor = 'var(--border-color)';
                        }}
                      >
                        <Folder size={28} color="#eab308" fill="#fef08a" style={{ flexShrink: 0, marginRight: '12px' }} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-title)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {folder.name}
                          </div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                            {folder.files_count} tệp {folder.subfolders_count > 0 && `• ${folder.subfolders_count} thư mục con`}
                          </div>
                        </div>

                        {/* Admin Action Menu */}
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => handleDeleteFolder(folder, e)}
                            style={{
                              border: 'none',
                              background: 'none',
                              padding: '4px',
                              cursor: 'pointer',
                              opacity: 0.4,
                              transition: 'opacity 0.2s',
                              borderRadius: '4px',
                              marginLeft: '6px'
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.opacity = '1';
                              e.currentTarget.style.backgroundColor = '#fee2e2';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.opacity = '0.4';
                              e.currentTarget.style.backgroundColor = 'transparent';
                            }}
                            title="Xóa thư mục"
                          >
                            <Trash2 size={14} color="#dc2626" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* FILES SECTION */}
              {filteredFiles.length > 0 && (
                <div>
                  <div style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', letterSpacing: '0.5px', marginBottom: '12px' }}>
                    Tệp tài liệu ({filteredFiles.length})
                  </div>

                  {/* GRID VIEW */}
                  {viewMode === 'GRID' ? (
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
                      gap: '14px'
                    }}>
                      {filteredFiles.map((file) => (
                        <div
                          key={file.id}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            padding: '16px',
                            backgroundColor: '#ffffff',
                            border: '1px solid var(--border-color)',
                            borderRadius: 'var(--radius-sm)',
                            transition: 'all 0.2s ease',
                            position: 'relative',
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.boxShadow = '0 6px 16px rgba(0,0,0,0.06)';
                            e.currentTarget.style.borderColor = '#93c5fd';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.boxShadow = 'none';
                            e.currentTarget.style.borderColor = 'var(--border-color)';
                          }}
                        >
                          {/* File Icon & Type */}
                          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '12px', height: '48px', alignItems: 'center' }}>
                            {getFileIcon(file.file_type)}
                          </div>

                          {/* File Name */}
                          <div 
                            style={{
                              fontSize: '13px',
                              fontWeight: 600,
                              color: 'var(--text-title)',
                              textAlign: 'center',
                              marginBottom: '6px',
                              wordBreak: 'break-word',
                              display: '-webkit-box',
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden',
                              lineHeight: '1.4'
                            }}
                            title={file.name}
                          >
                            {file.name}
                          </div>

                          {/* Metadata */}
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', textAlign: 'center', marginTop: 'auto', paddingTop: '8px' }}>
                            <span>{formatFileSize(file.file_size)}</span> • <span style={{ textTransform: 'uppercase' }}>{file.file_type}</span>
                          </div>

                          {/* Actions Bar */}
                          <div style={{
                            display: 'flex',
                            justifyContent: 'center',
                            gap: '8px',
                            marginTop: '12px',
                            paddingTop: '10px',
                            borderTop: '1px solid #f1f5f9'
                          }}>
                            {/* Preview Button for PDF/Images */}
                            {['pdf', 'png', 'jpg', 'jpeg', 'webp'].includes((file.file_type || '').toLowerCase()) && (
                              <button
                                type="button"
                                onClick={() => handleOpenPreview(file)}
                                className="btn btn-secondary"
                                style={{ padding: '4px 8px', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px' }}
                                title="Xem trước"
                              >
                                <Eye size={13} /> Xem
                              </button>
                            )}

                            {/* Download Button */}
                            <button
                              type="button"
                              onClick={() => handleDownloadFile(file)}
                              className="btn btn-primary"
                              style={{ padding: '4px 8px', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px' }}
                              title="Tải về máy tính"
                            >
                              <Download size={13} /> Tải về
                            </button>

                            {/* Admin Delete */}
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={(e) => handleDeleteFile(file, e)}
                                style={{
                                  border: 'none',
                                  background: 'none',
                                  padding: '4px 6px',
                                  cursor: 'pointer',
                                  color: '#dc2626',
                                  borderRadius: '4px'
                                }}
                                title="Xóa tài liệu"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    /* LIST VIEW TABLE */
                    <div style={{ overflowX: 'auto', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                        <thead>
                          <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-muted)' }}>
                            <th style={{ padding: '10px 14px', fontWeight: 600 }}>Tên tài liệu</th>
                            <th style={{ padding: '10px 14px', fontWeight: 600, width: '100px' }}>Loại</th>
                            <th style={{ padding: '10px 14px', fontWeight: 600, width: '120px' }}>Kích thước</th>
                            <th style={{ padding: '10px 14px', fontWeight: 600, width: '150px' }}>Người đăng</th>
                            <th style={{ padding: '10px 14px', fontWeight: 600, width: '140px' }}>Ngày tải lên</th>
                            <th style={{ padding: '10px 14px', fontWeight: 600, width: '160px', textAlign: 'right' }}>Thao tác</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredFiles.map((file) => (
                            <tr 
                              key={file.id} 
                              style={{ borderBottom: '1px solid var(--border-color)', transition: 'background-color 0.15s' }}
                              onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#f8fafc'}
                              onMouseLeave={(e) => e.currentTarget.style.backgroundColor = '#ffffff'}
                            >
                              <td style={{ padding: '10px 14px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                  <div style={{ flexShrink: 0 }}>
                                    {getFileIcon(file.file_type)}
                                  </div>
                                  <div>
                                    <div style={{ fontWeight: 600, color: 'var(--text-title)' }}>{file.name}</div>
                                    {file.description && (
                                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{file.description}</div>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td style={{ padding: '10px 14px', textTransform: 'uppercase', color: 'var(--text-muted)', fontSize: '12px' }}>
                                {file.file_type}
                              </td>
                              <td style={{ padding: '10px 14px', color: 'var(--text-muted)' }}>
                                {formatFileSize(file.file_size)}
                              </td>
                              <td style={{ padding: '10px 14px', color: 'var(--text-main)' }}>
                                {file.uploaded_by_name || 'Hệ thống'}
                              </td>
                              <td style={{ padding: '10px 14px', color: 'var(--text-muted)', fontSize: '12px' }}>
                                {new Date(file.created_at).toLocaleDateString('vi-VN')}
                              </td>
                              <td style={{ padding: '10px 14px', textAlign: 'right' }}>
                                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
                                  {['pdf', 'png', 'jpg', 'jpeg', 'webp'].includes((file.file_type || '').toLowerCase()) && (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenPreview(file)}
                                      className="btn btn-secondary"
                                      style={{ padding: '4px 8px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}
                                      title="Xem trước"
                                    >
                                      <Eye size={13} /> Xem
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleDownloadFile(file)}
                                    className="btn btn-primary"
                                    style={{ padding: '4px 8px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}
                                    title="Tải về máy tính"
                                  >
                                    <Download size={13} /> Tải về
                                  </button>
                                  {isAdmin && (
                                    <button
                                      type="button"
                                      onClick={(e) => handleDeleteFile(file, e)}
                                      style={{
                                        border: 'none',
                                        background: 'none',
                                        padding: '4px 6px',
                                        cursor: 'pointer',
                                        color: '#dc2626',
                                        borderRadius: '4px'
                                      }}
                                      title="Xóa tài liệu"
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Statistics */}
        <div style={{
          padding: '10px 18px',
          backgroundColor: '#f8fafc',
          borderTop: '1px solid var(--border-color)',
          fontSize: '12px',
          color: 'var(--text-muted)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}>
          <div>
            Đang hiển thị: <strong>{subfolders.length}</strong> thư mục, <strong>{filteredFiles.length}</strong> tệp tài liệu
          </div>
          <div>
            Quyền hạn: <span style={{ fontWeight: 600, color: isAdmin ? '#0284c7' : '#16a34a' }}>{isAdmin ? 'Quản trị viên (Toàn quyền)' : 'Cán bộ (Xem & Tải về)'}</span>
          </div>
        </div>
      </div>

      {/* MODAL: TẠO THƯ MỤC MỚI */}
      {isNewFolderOpen && (
        <div className="modal-overlay" style={{ zIndex: 1000 }}>
          <div className="modal-content" style={{ maxWidth: '440px' }}>
            <div className="modal-header">
              <h3 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FolderPlus size={18} color="#0284c7" /> Tạo thư mục mới
              </h3>
              <button 
                type="button" 
                className="btn-close"
                onClick={() => setIsNewFolderOpen(false)}
                title="Đóng"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateFolder}>
              <div className="modal-body">
                <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '14px' }}>
                  Vị trí: <strong>{currentFolder ? currentFolder.name : 'Thư mục gốc'}</strong>
                </div>

                <div className="form-group">
                  <label className="form-label" style={{ fontWeight: 600 }}>Tên thư mục *</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Ví dụ: Văn bản chỉ đạo năm 2026..."
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    autoFocus
                    required
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsNewFolderOpen(false)}
                  disabled={submitting}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submitting || !newFolderName.trim()}
                >
                  {submitting ? <Loader2 className="animate-spin" size={16} /> : 'Tạo thư mục'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: TẢI TỆP LÊN */}
      {isUploadOpen && (
        <div className="modal-overlay" style={{ zIndex: 1000 }}>
          <div className="modal-content" style={{ maxWidth: '540px' }}>
            <div className="modal-header">
              <h3 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Upload size={18} color="var(--primary)" /> Tải tài liệu lên hệ thống
              </h3>
              <button 
                type="button" 
                className="btn-close"
                onClick={() => setIsUploadOpen(false)}
                title="Đóng"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleUploadFile}>
              <div className="modal-body">
                <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '14px' }}>
                  Thư mục đích: <strong>{currentFolder ? currentFolder.name : 'Thư mục gốc'}</strong>
                </div>

                {/* File Dropzone */}
                <div 
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    border: '2px dashed #cbd5e1',
                    borderRadius: 'var(--radius-md)',
                    padding: '32px 16px',
                    textAlign: 'center',
                    cursor: 'pointer',
                    backgroundColor: uploadFiles.length > 0 ? '#f0fdf4' : '#f8fafc',
                    borderColor: uploadFiles.length > 0 ? '#86efac' : '#cbd5e1',
                    transition: 'all 0.2s'
                  }}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    style={{ display: 'none' }}
                    onChange={handleFileChange}
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.png,.jpg,.jpeg,.zip,.rar"
                  />
                  {uploadFiles.length > 0 ? (
                    <div>
                      <FileCheck size={40} color="#16a34a" style={{ margin: '0 auto 10px' }} />
                      <div style={{ fontSize: '15px', fontWeight: 600, color: '#166534' }}>
                        Đã chọn {uploadFiles.length} tệp tài liệu
                      </div>
                      <div style={{ fontSize: '12px', color: '#15803d', marginTop: '6px' }}>
                        Tổng dung lượng: {formatFileSize(uploadFiles.reduce((acc, f) => acc + f.size, 0))} • Bấm để chọn lại
                      </div>
                      
                      {/* List selected file names preview */}
                      <div style={{ 
                        marginTop: '14px', 
                        maxHeight: '140px', 
                        overflowY: 'auto', 
                        textAlign: 'left',
                        backgroundColor: '#ffffff',
                        border: '1px solid #bbf7d0',
                        borderRadius: '6px',
                        padding: '8px 12px'
                      }}>
                        {uploadFiles.map((f, idx) => (
                          <div key={idx} style={{ fontSize: '12px', color: '#334155', display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: idx < uploadFiles.length - 1 ? '1px dashed #e2e8f0' : 'none' }}>
                            <span style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '320px' }}>
                              {idx + 1}. {f.name}
                            </span>
                            <span style={{ color: '#64748b', marginLeft: '8px', flexShrink: 0 }}>
                              {formatFileSize(f.size)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div>
                      <Upload size={40} color="#94a3b8" style={{ margin: '0 auto 10px' }} />
                      <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-title)' }}>
                        Nhấp chuột để chọn tệp tài liệu
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '6px' }}>
                        Hỗ trợ chọn nhiều tệp cùng lúc (PDF, Word, Excel, PowerPoint, Ảnh, Zip...)
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setUploadFiles([]);
                    setIsUploadOpen(false);
                  }}
                  disabled={submitting}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submitting || uploadFiles.length === 0}
                >
                  {submitting ? (
                    <>
                      <Loader2 className="animate-spin" size={16} /> Đang tải lên...
                    </>
                  ) : (
                    `Tải lên ngay ${uploadFiles.length > 0 ? `(${uploadFiles.length} tệp)` : ''}`
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: XEM TRƯỚC TÀI LIỆU (PREVIEW MODAL) */}
      {previewFile && (
        <div className="modal-overlay" style={{ zIndex: 1000 }}>
          <div className="modal-content" style={{ maxWidth: '90vw', width: '900px', height: '85vh', display: 'flex', flexDirection: 'column', padding: 0 }}>
            {/* Header */}
            <div className="modal-header" style={{ padding: '14px 20px', backgroundColor: '#f8fafc' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                {getFileIcon(previewFile.file_type)}
                <span className="modal-title" style={{ fontSize: '15px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {previewFile.name}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => handleDownloadFile(previewFile)}
                  className="btn btn-primary"
                  style={{ padding: '6px 12px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}
                >
                  <Download size={14} /> Tải về máy
                </button>
                <button
                  type="button"
                  className="btn-close"
                  onClick={handleClosePreview}
                  title="Đóng"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Viewer Content */}
            <div style={{ flex: 1, backgroundColor: '#334155', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
              {previewLoading ? (
                <div style={{ textAlign: 'center', color: '#ffffff' }}>
                  <Loader2 className="animate-spin" size={40} style={{ margin: '0 auto 12px', opacity: 0.9 }} />
                  <p style={{ fontSize: '14px', color: '#94a3b8' }}>Đang nạp dữ liệu xem trước...</p>
                </div>
              ) : previewBlobUrl ? (
                (previewFile.file_type || '').toLowerCase() === 'pdf' ? (
                  <iframe
                    src={previewBlobUrl}
                    style={{ width: '100%', height: '100%', border: 'none' }}
                    title="PDF Preview"
                  />
                ) : ['png', 'jpg', 'jpeg', 'webp'].includes((previewFile.file_type || '').toLowerCase()) ? (
                  <img
                    src={previewBlobUrl}
                    alt={previewFile.name}
                    style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                  />
                ) : (
                  <div style={{ textAlign: 'center', color: '#ffffff' }}>
                    <FileText size={48} style={{ margin: '0 auto 12px', opacity: 0.8 }} />
                    <p style={{ fontSize: '14px' }}>Không thể xem trước loại tệp này trực tiếp trên trình duyệt.</p>
                    <button
                      type="button"
                      onClick={() => handleDownloadFile(previewFile)}
                      className="btn btn-primary"
                      style={{ marginTop: '12px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                    >
                      <Download size={16} /> Tải về máy để mở
                    </button>
                  </div>
                )
              ) : (
                <div style={{ textAlign: 'center', color: '#ffffff' }}>
                  <AlertCircle size={48} color="#f87171" style={{ margin: '0 auto 12px' }} />
                  <p style={{ fontSize: '14px' }}>Không thể nạp bản xem trước tệp tài liệu.</p>
                  <button
                    type="button"
                    onClick={() => handleDownloadFile(previewFile)}
                    className="btn btn-primary"
                    style={{ marginTop: '12px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <Download size={16} /> Tải về máy để xem
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
