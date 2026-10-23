/**
 * ManageExcel Google Apps Script Web App.
 * Deploy as the Drive account that must own the generated spreadsheets.
 */

function doPost(e) {
  try {
    var payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    verifyRequest_(payload);
    var result;
    switch (payload.action) {
      case 'health_check':
        result = {
          status: 'ok',
          owner_email: Session.getEffectiveUser().getEmail() || ''
        };
        break;
      case 'copy_report_template':
        result = copyReportTemplate_(payload);
        break;
      case 'create_folder':
        result = createFolder_(payload);
        break;
      case 'create_sheet':
        result = createSheet_(payload);
        break;
      case 'sync_data':
        result = syncData_(payload);
        break;
      case 'delete_object':
        result = deleteObject_(payload);
        break;
      default:
        throw new Error('Action không được hỗ trợ: ' + payload.action);
    }
    return jsonResponse_(Object.assign({ success: true }, result || {}));
  } catch (error) {
    return jsonResponse_({ success: false, error: String(error && error.message || error) });
  }
}

function copyReportTemplate_(payload) {
  requireFields_(payload, ['template_id', 'folder_id', 'file_name', 'report_key']);
  var folder = DriveApp.getFolderById(payload.folder_id);
  var existing = folder.getFilesByName(payload.file_name);
  var file = null;
  var incompleteFiles = [];
  var creatingMarker = payload.report_key + ':creating';

  while (existing.hasNext()) {
    var candidate = existing.next();
    if (candidate.getDescription() === payload.report_key) {
      file = candidate;
      break;
    }
    if (candidate.getDescription() === creatingMarker) {
      incompleteFiles.push(candidate);
    }
  }

  if (file) {
    return { id: file.getId(), url: file.getUrl(), prepared: true, reused: true };
  }
  incompleteFiles.forEach(function(item) { item.setTrashed(true); });

  var template = DriveApp.getFileById(payload.template_id);
  file = template.makeCopy(payload.file_name, folder);
  file.setDescription(creatingMarker);

  var spreadsheet = SpreadsheetApp.openById(file.getId());
  var directory = spreadsheet.getSheetByName(payload.directory_sheet_name || 'DS');
  if (directory) {
    if (spreadsheet.getSheets().length <= 1) {
      throw new Error('File tổng không có tab biểu mẫu để giao cho đơn vị.');
    }
    spreadsheet.deleteSheet(directory);
  }

  ensureCompletionControl_(
    spreadsheet,
    payload.journal_sheet_name || 'Nhật ký',
    payload.completion_named_range || 'MANAGEEXCEL_HOAN_THANH'
  );
  replacePlaceholders_(spreadsheet, {
    '{{TEN_DANG_BO}}': payload.organization_name || '',
    '{{MA_DON_VI}}': payload.organization_code || '',
    '{{KY_BAO_CAO}}': payload.batch_title || '',
    '{{THOI_GIAN_BAT_DAU}}': payload.start_text || '—',
    '{{THOI_GIAN_KET_THUC}}': payload.end_text || '—'
  });
  SpreadsheetApp.flush();
  file.setDescription(payload.report_key);
  return { id: file.getId(), url: file.getUrl(), prepared: true, reused: false };
}

function ensureCompletionControl_(spreadsheet, journalName, namedRangeName) {
  var journal = spreadsheet.getSheetByName(journalName) || spreadsheet.insertSheet(journalName);
  var checked = journal.getRange('B2').getValue() === true;
  var label = journal.getRange('A2');
  var checkbox = journal.getRange('B2');

  label.setValue('Xác nhận hoàn thành')
    .setBackground('#00ffff').setFontColor('#000000').setFontWeight('bold')
    .setFontSize(11).setHorizontalAlignment('center').setVerticalAlignment('middle')
    .setWrap(true);
  checkbox.insertCheckboxes().setValue(checked).setBackground('#00eb00')
    .setHorizontalAlignment('center').setVerticalAlignment('middle');
  journal.setRowHeight(2, 46);
  journal.setColumnWidth(1, 200);
  journal.setColumnWidth(2, 85);
  journal.getRange('A2:B2').setBorder(true, true, true, true, true, true, '#000000', SpreadsheetApp.BorderStyle.SOLID_MEDIUM);

  spreadsheet.getNamedRanges().forEach(function(namedRange) {
    if (namedRange.getName() === namedRangeName) namedRange.remove();
  });
  spreadsheet.setNamedRange(namedRangeName, checkbox);
}

function replacePlaceholders_(spreadsheet, replacements) {
  spreadsheet.getSheets().forEach(function(sheet) {
    Object.keys(replacements).forEach(function(placeholder) {
      sheet.createTextFinder(placeholder)
        .matchCase(true)
        .replaceAllWith(String(replacements[placeholder]));
    });
  });
}

function createFolder_(payload) {
  var parent = payload.parent_id ? DriveApp.getFolderById(payload.parent_id) : DriveApp.getRootFolder();
  var folder = parent.createFolder(payload.name || 'ManageExcel');
  return { id: folder.getId(), url: folder.getUrl() };
}

function createSheet_(payload) {
  var spreadsheet = SpreadsheetApp.create(payload.name || 'ManageExcel');
  var file = DriveApp.getFileById(spreadsheet.getId());
  var folderId = payload.folder_id || payload.parent_id;
  if (folderId) file.moveTo(DriveApp.getFolderById(folderId));
  return { id: spreadsheet.getId(), url: spreadsheet.getUrl() };
}

function syncData_(payload) {
  requireFields_(payload, ['spreadsheet_id', 'values']);
  var spreadsheet = SpreadsheetApp.openById(payload.spreadsheet_id);
  var sheet = payload.sheet_name
    ? spreadsheet.getSheetByName(payload.sheet_name)
    : spreadsheet.getSheets()[0];
  if (!sheet) throw new Error('Không tìm thấy tab cần đồng bộ.');
  var values = payload.values || [];
  if (values.length) {
    var width = values.reduce(function(max, row) { return Math.max(max, row.length); }, 0);
    var normalized = values.map(function(row) {
      var copy = row.slice();
      while (copy.length < width) copy.push('');
      return copy;
    });
    sheet.getRange(1, 1, normalized.length, width).setValues(normalized);
  }
  SpreadsheetApp.flush();
  return { spreadsheet_id: spreadsheet.getId(), rows: values.length };
}

function deleteObject_(payload) {
  requireFields_(payload, ['id']);
  try {
    DriveApp.getFileById(payload.id).setTrashed(true);
  } catch (fileError) {
    DriveApp.getFolderById(payload.id).setTrashed(true);
  }
  return { id: payload.id };
}

function verifyRequest_(payload) {
  var secret = PropertiesService.getScriptProperties().getProperty('MANAGEEXCEL_GAS_TOKEN');
  if (!secret) throw new Error('Apps Script chưa cấu hình MANAGEEXCEL_GAS_TOKEN.');
  if (payload.token !== secret) throw new Error('Token không hợp lệ.');
  if (!payload.timestamp || !payload.nonce || !payload.signature) throw new Error('Thiếu chữ ký request.');
  var timestamp = Number(payload.timestamp);
  if (!timestamp || Math.abs(Math.floor(Date.now() / 1000) - timestamp) > 300) {
    throw new Error('Request đã hết hạn.');
  }
  var replayCache = CacheService.getScriptCache();
  if (replayCache.get(payload.nonce)) throw new Error('Request đã được sử dụng.');

  var params = {};
  Object.keys(payload).forEach(function(key) {
    if (['action', 'token', 'timestamp', 'nonce', 'signature'].indexOf(key) === -1) params[key] = payload[key];
  });
  var message = payload.timestamp + '.' + payload.nonce + '.' + payload.action + '.' + stableStringify_(params);
  var signature = bytesToHex_(Utilities.computeHmacSha256Signature(message, secret, Utilities.Charset.UTF_8));
  if (!constantTimeEquals_(signature, String(payload.signature))) throw new Error('Chữ ký request không hợp lệ.');
  replayCache.put(payload.nonce, '1', 600);
}

function stableStringify_(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stableStringify_).join(',') + ']';
  return '{' + Object.keys(value).sort().map(function(key) {
    return JSON.stringify(key) + ':' + stableStringify_(value[key]);
  }).join(',') + '}';
}

function bytesToHex_(bytes) {
  return bytes.map(function(value) {
    var normalized = value < 0 ? value + 256 : value;
    return ('0' + normalized.toString(16)).slice(-2);
  }).join('');
}

function constantTimeEquals_(left, right) {
  if (left.length !== right.length) return false;
  var result = 0;
  for (var index = 0; index < left.length; index++) result |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return result === 0;
}

function requireFields_(payload, fields) {
  fields.forEach(function(field) {
    if (payload[field] === undefined || payload[field] === null || payload[field] === '') {
      throw new Error('Thiếu trường bắt buộc: ' + field);
    }
  });
}

function jsonResponse_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}
