"""Google Drive/Sheets operations for organization-based reports."""
import os
import re

from django.utils import timezone

from apps.campaigns.google_services import call_gas_api, create_drive_folder, get_google_services, share_drive_object
from apps.core.google_runtime import get_runtime_google_config


DIRECTORY_COLUMNS = {
    'sequence': 'A',
    'organization_code': 'B',
    'organization_name': 'C',
    'sheet_link': 'D',
    'progress': 'E',
    'completed_at': 'F',
    'status': 'G',
    'late_days': 'H',
}


def extract_spreadsheet_id(value: str) -> str:
    value = (value or '').strip()
    match = re.search(r'/spreadsheets/d/([a-zA-Z0-9_-]+)', value)
    return match.group(1) if match else value


def _status_label(status: str) -> str:
    return {
        'PENDING': 'Đang tạo file',
        'READY': 'Chưa nhập số liệu',
        'IN_PROGRESS': 'Đang nhập',
        'COMPLETED': 'Đã hoàn thành biểu',
        'OVERDUE': 'Quá hạn',
        'SYNC_ERROR': 'Lỗi đồng bộ',
    }.get(status, status)


def _late_days(report, now=None) -> int:
    now = now or timezone.now()
    if not report.batch.end_date:
        return 0
    comparison = report.completed_at or now
    if comparison <= report.batch.end_date:
        return 0
    return max(0, (comparison.date() - report.batch.end_date.date()).days)


def _report_display_name(report) -> str:
    # Tên file đơn vị chỉ dùng tên đơn vị theo yêu cầu nghiệp vụ. Mã báo cáo
    # vẫn được lưu ở DB và tab DS, nhưng không xuất hiện trong tên tệp Drive.
    return report.organization.name.strip()


def _report_file_marker(report) -> str:
    return f'manageexcel-report:{report.id}'


def _find_existing_report_file(drive_service, report):
    """Find a previously created copy after a timeout/retry without relying on its name."""
    if not drive_service or not report.batch.drive_folder_id:
        return None
    marker = _report_file_marker(report)
    safe_name = _report_display_name(report).replace("'", "\\'")
    try:
        response = drive_service.files().list(
            q=(
                f"'{report.batch.drive_folder_id}' in parents and trashed = false and "
                f"name = '{safe_name}'"
            ),
            spaces='drive',
            fields='files(id,name,description,appProperties)',
            pageSize=10,
            supportsAllDrives=True,
            includeItemsFromAllDrives=True,
        ).execute()
        for item in response.get('files', []):
            app_marker = (item.get('appProperties') or {}).get('manageexcel_report')
            if app_marker == marker or item.get('description') == marker:
                return item['id']
    except Exception:
        pass
    return None


def _ensure_completion_checkbox(sheets_service, spreadsheet_id, metadata, journal_name, named_range):
    sheets = metadata.get('sheets', [])
    journal = next((sheet for sheet in sheets if sheet.get('properties', {}).get('title') == journal_name), None)
    if not journal:
        add_res = sheets_service.spreadsheets().batchUpdate(
            spreadsheetId=spreadsheet_id,
            body={'requests': [{'addSheet': {'properties': {'title': journal_name}}}]},
        ).execute()
        journal_id = add_res['replies'][0]['addSheet']['properties']['sheetId']
    else:
        journal_id = journal['properties']['sheetId']

    has_named_range = False
    for item in metadata.get('namedRanges', []):
        if item.get('name') == named_range:
            range_data = item.get('range', {})
            if range_data.get('sheetId') != journal_id:
                raise ValueError(f'Tên vùng {named_range} không thuộc tab "{journal_name}".')
            has_named_range = True
            break

    # Reserve A2:B2 for the status control in every generated organization file.
    requests = [
        {
            'setDataValidation': {
                'range': {
                    'sheetId': journal_id,
                    'startRowIndex': 1,
                    'endRowIndex': 2,
                    'startColumnIndex': 1,
                    'endColumnIndex': 2,
                },
                'rule': {
                    'condition': {'type': 'BOOLEAN'},
                    'showCustomUi': True,
                    'strict': True,
                },
            }
        },
        # 1. Format Cell A2: Cyan background (#00FFFF), Bold black text, Centered
        {
            'repeatCell': {
                'range': {
                    'sheetId': journal_id,
                    'startRowIndex': 1,
                    'endRowIndex': 2,
                    'startColumnIndex': 0,
                    'endColumnIndex': 1,
                },
                'cell': {
                    'userEnteredFormat': {
                        'backgroundColor': {'red': 0.0, 'green': 1.0, 'blue': 1.0},
                        'horizontalAlignment': 'CENTER',
                        'verticalAlignment': 'MIDDLE',
                        'textFormat': {'bold': True, 'fontSize': 11, 'foregroundColor': {'red': 0.0, 'green': 0.0, 'blue': 0.0}},
                        'wrapStrategy': 'WRAP',
                    }
                },
                'fields': 'userEnteredFormat(backgroundColor,horizontalAlignment,verticalAlignment,textFormat,wrapStrategy)',
            }
        },
        # 2. Format Cell B2: Bright lime green background (#00F000), Centered checkbox
        {
            'repeatCell': {
                'range': {
                    'sheetId': journal_id,
                    'startRowIndex': 1,
                    'endRowIndex': 2,
                    'startColumnIndex': 1,
                    'endColumnIndex': 2,
                },
                'cell': {
                    'userEnteredFormat': {
                        'backgroundColor': {'red': 0.0, 'green': 0.92, 'blue': 0.0},
                        'horizontalAlignment': 'CENTER',
                        'verticalAlignment': 'MIDDLE',
                    }
                },
                'fields': 'userEnteredFormat(backgroundColor,horizontalAlignment,verticalAlignment)',
            }
        },
        # 3. Solid borders around A2:B2 and between A2 and B2
        {
            'updateBorders': {
                'range': {
                    'sheetId': journal_id,
                    'startRowIndex': 1,
                    'endRowIndex': 2,
                    'startColumnIndex': 0,
                    'endColumnIndex': 2,
                },
                'top': {'style': 'SOLID_MEDIUM', 'color': {'red': 0.0, 'green': 0.0, 'blue': 0.0}},
                'bottom': {'style': 'SOLID_MEDIUM', 'color': {'red': 0.0, 'green': 0.0, 'blue': 0.0}},
                'left': {'style': 'SOLID_MEDIUM', 'color': {'red': 0.0, 'green': 0.0, 'blue': 0.0}},
                'right': {'style': 'SOLID_MEDIUM', 'color': {'red': 0.0, 'green': 0.0, 'blue': 0.0}},
                'innerVertical': {'style': 'SOLID_MEDIUM', 'color': {'red': 0.0, 'green': 0.0, 'blue': 0.0}},
            }
        },
        # 4. Height for Row 2 (46px)
        {
            'updateDimensionProperties': {
                'range': {
                    'sheetId': journal_id,
                    'dimension': 'ROWS',
                    'startIndex': 1,
                    'endIndex': 2,
                },
                'properties': {'pixelSize': 46},
                'fields': 'pixelSize',
            }
        },
        # 5. Width for Column A (200px)
        {
            'updateDimensionProperties': {
                'range': {
                    'sheetId': journal_id,
                    'dimension': 'COLUMNS',
                    'startIndex': 0,
                    'endIndex': 1,
                },
                'properties': {'pixelSize': 200},
                'fields': 'pixelSize',
            }
        },
        # 6. Width for Column B (85px)
        {
            'updateDimensionProperties': {
                'range': {
                    'sheetId': journal_id,
                    'dimension': 'COLUMNS',
                    'startIndex': 1,
                    'endIndex': 2,
                },
                'properties': {'pixelSize': 85},
                'fields': 'pixelSize',
            }
        },
    ]

    if not has_named_range:
        requests.append({
            'addNamedRange': {
                'namedRange': {
                    'name': named_range,
                    'range': {
                        'sheetId': journal_id,
                        'startRowIndex': 1,
                        'endRowIndex': 2,
                        'startColumnIndex': 1,
                        'endColumnIndex': 2,
                    },
                }
            }
        })

    sheets_service.spreadsheets().batchUpdate(spreadsheetId=spreadsheet_id, body={'requests': requests}).execute()

    cur_b2 = False
    try:
        cur_val = sheets_service.spreadsheets().values().get(
            spreadsheetId=spreadsheet_id,
            range=f"'{journal_name}'!B2",
        ).execute().get('values', [])
        if cur_val and cur_val[0] and cur_val[0][0] in [True, 'TRUE', 'true']:
            cur_b2 = True
    except Exception:
        pass

    sheets_service.spreadsheets().values().batchUpdate(
        spreadsheetId=spreadsheet_id,
        body={
            'valueInputOption': 'USER_ENTERED',
            'data': [
                {'range': f"'{journal_name}'!A2", 'values': [['Xác nhận hoàn thành']]},
                {'range': f"'{journal_name}'!B2", 'values': [[cur_b2]]},
            ],
        },
    ).execute()


def _replace_organization_placeholders(sheets_service, spreadsheet_id, report):
    start_text = _format_batch_datetime(report.batch.start_date)
    end_text = _format_batch_datetime(report.batch.end_date)
    replacements = {
        '{{TEN_DANG_BO}}': report.organization.name,
        '{{MA_DON_VI}}': report.organization.code,
        '{{KY_BAO_CAO}}': report.batch.title,
        '{{THOI_GIAN_BAT_DAU}}': start_text,
        '{{THOI_GIAN_KET_THUC}}': end_text,
    }
    requests = [
        {
            'findReplace': {
                'find': placeholder,
                'replacement': value,
                'matchCase': True,
                'allSheets': True,
            }
        }
        for placeholder, value in replacements.items()
    ]
    sheets_service.spreadsheets().batchUpdate(spreadsheetId=spreadsheet_id, body={'requests': requests}).execute()


def validate_master_template(batch):
    """Validate the master Sheet before any organization records are queued."""
    _, sheets_service = get_google_services()
    if not sheets_service or batch.template_spreadsheet_id.startswith('mock_'):
        return True
    metadata = sheets_service.spreadsheets().get(
        spreadsheetId=batch.template_spreadsheet_id,
        fields='sheets.properties.title',
    ).execute()
    titles = [sheet.get('properties', {}).get('title') for sheet in metadata.get('sheets', [])]
    if batch.directory_sheet_name not in titles:
        raise ValueError(f'File tổng không có tab "{batch.directory_sheet_name}".')
    data_entry_tabs = [
        title for title in titles
        if title not in {batch.directory_sheet_name, batch.journal_sheet_name}
    ]
    if not data_entry_tabs:
        raise ValueError(
            'File tổng mới chỉ có tab DS. Hãy mở File tổng và thêm ít nhất một tab biểu mẫu '
            '(ví dụ: Biểu 1) trước khi tạo file cho các đơn vị.'
        )
    return True


def create_organization_report_file(report, mark_ready=True, validate_template=True):
    """Create one private spreadsheet copy and prepare it for one organization."""
    batch = report.batch
    drive_service, sheets_service = get_google_services()
    if not drive_service or not sheets_service:
        # Keep local/mock development deterministic without pretending to contact Google.
        report.spreadsheet_id = f'mock_org_report_{report.id}'
        report.status = 'READY'
        report.sync_error = ''
        report.save(update_fields=['spreadsheet_id', 'status', 'sync_error', 'updated_at'])
        return report.spreadsheet_id

    if not batch.drive_folder_id:
        folder_id = create_drive_folder(batch.title)
        if not folder_id:
            raise RuntimeError('Không thể tạo thư mục Google Drive cho đợt báo cáo.')
        batch.drive_folder_id = folder_id
        batch.save(update_fields=['drive_folder_id', 'updated_at'])

    if validate_template:
        validate_master_template(batch)
    dest_name = _report_display_name(report)
    marker = _report_file_marker(report)
    spreadsheet_id = _find_existing_report_file(drive_service, report)
    is_legacy_gas_created = False
    is_fully_prepared = False

    if not spreadsheet_id:
        gas_res = call_gas_api(
            'copy_report_template',
            template_id=batch.template_spreadsheet_id,
            folder_id=batch.drive_folder_id,
            file_name=dest_name,
            report_key=marker,
            directory_sheet_name=batch.directory_sheet_name,
            journal_sheet_name=batch.journal_sheet_name,
            completion_named_range=batch.completion_named_range,
            organization_name=report.organization.name,
            organization_code=report.organization.code,
            batch_title=batch.title,
            start_text=_format_batch_datetime(batch.start_date),
            end_text=_format_batch_datetime(batch.end_date),
        )
        if gas_res and gas_res.get('id') and gas_res.get('prepared') is True:
            spreadsheet_id = gas_res['id']
            is_fully_prepared = True

    # Older Apps Script deployments do not know copy_report_template but do
    # support create_sheet. Prefer that compatibility path before attempting a
    # service-account Drive copy: many service accounts have no Drive storage
    # quota, so the Drive API would return storageQuotaExceeded even though the
    # user-owned Apps Script can still create the file successfully.
    if not spreadsheet_id and get_runtime_google_config().apps_script_url:
        legacy_gas = call_gas_api(
            'create_sheet', name=dest_name,
            parent_id=batch.drive_folder_id, folder_id=batch.drive_folder_id,
        )
        if legacy_gas and legacy_gas.get('id'):
            spreadsheet_id = legacy_gas['id']
            is_legacy_gas_created = True

    if not spreadsheet_id:
        try:
            # A whole-file Drive copy is much cheaper than one Sheets copyTo
            # request per tab and preserves every format/formula/chart.
            copied = drive_service.files().copy(
                fileId=batch.template_spreadsheet_id,
                body={
                    'name': dest_name,
                    'parents': [batch.drive_folder_id],
                    'description': marker,
                    'appProperties': {'manageexcel_report': marker},
                },
                supportsAllDrives=True,
                fields='id',
            ).execute()
            spreadsheet_id = copied['id']
        except Exception:
            # Last-resort compatibility path when neither the new nor the old
            # Apps Script endpoint is available.
            gas_res = call_gas_api(
                'create_sheet', name=dest_name,
                parent_id=batch.drive_folder_id, folder_id=batch.drive_folder_id,
            )
            if not gas_res or not gas_res.get('id'):
                raise
            spreadsheet_id = gas_res['id']
            is_legacy_gas_created = True

    try:
        if is_fully_prepared:
            pass
        elif is_legacy_gas_created:
            source_metadata = sheets_service.spreadsheets().get(
                spreadsheetId=batch.template_spreadsheet_id,
                fields='sheets.properties,namedRanges',
            ).execute()
            source_sheets = source_metadata.get('sheets', [])
            directory_sheet = next(
                (sheet for sheet in source_sheets if sheet.get('properties', {}).get('title') == batch.directory_sheet_name),
                None,
            )
            if not directory_sheet:
                raise ValueError(f'File tổng không có tab "{batch.directory_sheet_name}".')
            form_sheets = [
                sheet for sheet in source_sheets
                if sheet.get('properties', {}).get('title') != batch.directory_sheet_name
            ]
            dest_meta = sheets_service.spreadsheets().get(spreadsheetId=spreadsheet_id).execute()
            initial_sheet_id = dest_meta['sheets'][0]['properties']['sheetId']

            requests = []
            for sh in form_sheets:
                orig_sh_id = sh['properties']['sheetId']
                orig_title = sh['properties']['title']
                copy_res = sheets_service.spreadsheets().sheets().copyTo(
                    spreadsheetId=batch.template_spreadsheet_id,
                    sheetId=orig_sh_id,
                    body={'destinationSpreadsheetId': spreadsheet_id},
                ).execute()
                new_sh_id = copy_res['sheetId']
                requests.append({
                    'updateSheetProperties': {
                        'properties': {'sheetId': new_sh_id, 'title': orig_title},
                        'fields': 'title',
                    }
                })

            # Xóa tab trống mặc định ban đầu khi tạo file mới
            requests.append({'deleteSheet': {'sheetId': initial_sheet_id}})
            sheets_service.spreadsheets().batchUpdate(spreadsheetId=spreadsheet_id, body={'requests': requests}).execute()
        else:
            copied_metadata = sheets_service.spreadsheets().get(
                spreadsheetId=spreadsheet_id,
                fields='sheets.properties,namedRanges',
            ).execute()
            copied_directory_sheet = next(
                (sheet for sheet in copied_metadata.get('sheets', []) if sheet.get('properties', {}).get('title') == batch.directory_sheet_name),
                None,
            )
            if copied_directory_sheet:
                sheets_service.spreadsheets().batchUpdate(
                    spreadsheetId=spreadsheet_id,
                    body={'requests': [{'deleteSheet': {'sheetId': copied_directory_sheet['properties']['sheetId']}}]},
                ).execute()

        if not is_fully_prepared:
            metadata = sheets_service.spreadsheets().get(
                spreadsheetId=spreadsheet_id,
                fields='sheets.properties,namedRanges',
            ).execute()
            _ensure_completion_checkbox(
                sheets_service,
                spreadsheet_id,
                metadata,
                batch.journal_sheet_name,
                batch.completion_named_range,
            )
            _replace_organization_placeholders(sheets_service, spreadsheet_id, report)
    except Exception:
        # Dọn dẹp tệp nếu gặp lỗi trong quá trình khởi tạo
        try:
            call_gas_api('delete_object', id=spreadsheet_id)
            if drive_service:
                drive_service.files().delete(fileId=spreadsheet_id, supportsAllDrives=True).execute()
        except Exception:
            pass
        raise

    report.spreadsheet_id = spreadsheet_id
    report.status = 'READY' if mark_ready else 'PENDING'
    report.sync_error = ''
    report.save(update_fields=['spreadsheet_id', 'status', 'sync_error', 'updated_at'])
    return spreadsheet_id


def sync_report_permissions(report, raise_errors=False):
    if not report.spreadsheet_id:
        return False
    drive_service, _ = get_google_services()
    editors = list(report.editors.select_related('user'))
    if not drive_service or report.spreadsheet_id.startswith('mock_'):
        for editor in editors:
            editor.permission_status = 'GRANTED'
            editor.permission_error = ''
        if editors:
            type(editors[0]).objects.bulk_update(editors, ['permission_status', 'permission_error'])
        return True

    admin_emails = {
        (report.batch.created_by.email or '').strip().lower() if report.batch.created_by else '',
        get_runtime_google_config().admin_email,
    }
    editor_by_email = {}
    for editor in editors:
        email = (editor.user.email or '').strip().lower()
        if not email:
            editor.permission_status = 'FAILED'
            editor.permission_error = 'Tài khoản chưa có Gmail.'
        else:
            editor_by_email[email] = editor

    target_emails = set(filter(None, admin_emails)) | set(editor_by_email)
    failures = []
    try:
        permissions = drive_service.permissions().list(
            fileId=report.spreadsheet_id,
            fields='permissions(id,emailAddress,role,type)',
        ).execute().get('permissions', [])
        permissions_by_email = {
            (permission.get('emailAddress') or '').strip().lower(): permission
            for permission in permissions
            if permission.get('type') == 'user' and permission.get('emailAddress')
        }
        for email in sorted(target_emails):
            try:
                permission = permissions_by_email.get(email)
                if permission and permission.get('role') in {'owner', 'writer'}:
                    pass
                elif permission:
                    drive_service.permissions().update(
                        fileId=report.spreadsheet_id,
                        permissionId=permission['id'],
                        body={'role': 'writer'},
                    ).execute()
                else:
                    drive_service.permissions().create(
                        fileId=report.spreadsheet_id,
                        body={'type': 'user', 'role': 'writer', 'emailAddress': email},
                        sendNotificationEmail=False,
                        fields='id',
                    ).execute()
                if email in editor_by_email:
                    editor_by_email[email].permission_status = 'GRANTED'
                    editor_by_email[email].permission_error = ''
            except Exception as exc:
                failures.append(f'{email}: {exc}')
                if email in editor_by_email:
                    editor_by_email[email].permission_status = 'FAILED'
                    editor_by_email[email].permission_error = 'Không thể cấp quyền Google Drive cho Gmail này.'
    except Exception as exc:
        failures.append(str(exc))
        for editor in editor_by_email.values():
            editor.permission_status = 'FAILED'
            editor.permission_error = 'Không thể kiểm tra quyền Google Drive.'

    if editors:
        type(editors[0]).objects.bulk_update(editors, ['permission_status', 'permission_error'])
    if failures and raise_errors:
        raise RuntimeError('Không thể cấp đủ quyền chỉnh sửa: ' + '; '.join(failures))
    return not failures


def lock_report_editor_permissions(report):
    """Downgrade every assigned officer to reader while preserving admin writers."""
    if not report.spreadsheet_id:
        return 0
    drive_service, _ = get_google_services()
    editor_emails = {
        (editor.user.email or '').strip().lower()
        for editor in report.editors.select_related('user')
        if (editor.user.email or '').strip()
    }
    admin_emails = {
        (report.batch.created_by.email or '').strip().lower() if report.batch.created_by else '',
        get_runtime_google_config().admin_email,
    }
    target_emails = editor_emails - set(filter(None, admin_emails))
    if not drive_service or report.spreadsheet_id.startswith('mock_'):
        return len(target_emails)

    permissions = drive_service.permissions().list(
        fileId=report.spreadsheet_id,
        fields='permissions(id,emailAddress,role,type)',
    ).execute().get('permissions', [])
    permissions_by_email = {
        (permission.get('emailAddress') or '').strip().lower(): permission
        for permission in permissions
        if permission.get('type') == 'user' and permission.get('emailAddress')
    }
    updated = 0
    for email in target_emails:
        permission = permissions_by_email.get(email)
        # No direct permission means this assignment is not currently granting
        # edit access, so there is nothing to downgrade.
        if not permission or permission.get('role') == 'reader':
            continue
        if permission.get('role') == 'owner':
            raise RuntimeError(f'Không thể khóa quyền chủ sở hữu {email}.')
        drive_service.permissions().update(
            fileId=report.spreadsheet_id,
            permissionId=permission['id'],
            body={'role': 'reader'},
        ).execute()
        updated += 1
    return updated


def _directory_row_values(report, unit_number):
    completed_text = timezone.localtime(report.completed_at).strftime('%d/%m/%Y %H:%M') if report.completed_at else ''
    return [
        unit_number, unit_number, report.organization.name,
        report.spreadsheet_url,
        f'{report.progress_percent}%', completed_text, _status_label(report.status), _late_days(report),
    ]


def _resolve_directory_rows(sheets_service, batch, reports):
    missing_reports = [report for report in reports if not report.directory_row]
    if not missing_reports:
        return
    organization_names = sheets_service.spreadsheets().values().get(
        spreadsheetId=batch.template_spreadsheet_id,
        range=f"'{batch.directory_sheet_name}'!C2:C",
        valueRenderOption='FORMATTED_VALUE',
    ).execute().get('values', [])
    rows_by_name = {
        str(item[0]).strip(): row
        for row, item in enumerate(organization_names, start=2)
        if item and str(item[0]).strip()
    }
    next_row = len(organization_names) + 2
    changed = []
    for report in missing_reports:
        row = rows_by_name.get(report.organization.name.strip())
        if not row:
            row = next_row
            next_row += 1
        report.directory_row = row
        changed.append(report)
    if changed:
        type(changed[0]).objects.bulk_update(changed, ['directory_row'])


def update_directory_rows(reports):
    """Write many report rows to DS with one Sheets batch request."""
    reports = list(reports)
    if not reports:
        return 0
    batch = reports[0].batch
    if any(report.batch_id != batch.id for report in reports):
        raise ValueError('Các báo cáo cập nhật DS phải thuộc cùng một đợt.')
    _, sheets_service = get_google_services()
    if not sheets_service or batch.template_spreadsheet_id.startswith('mock_'):
        return len(reports)
    _resolve_directory_rows(sheets_service, batch, reports)
    data = [
        {
            'range': f"'{batch.directory_sheet_name}'!A{report.directory_row}:H{report.directory_row}",
            'values': [_directory_row_values(report, report.directory_row - 1)],
        }
        for report in reports
    ]
    sheets_service.spreadsheets().values().batchUpdate(
        spreadsheetId=batch.template_spreadsheet_id,
        body={'valueInputOption': 'USER_ENTERED', 'data': data},
    ).execute()
    return len(reports)


def update_directory_row(report):
    """Upsert this report's row in the protected DS tab of the master file."""
    batch = report.batch
    _, sheets_service = get_google_services()
    if not sheets_service or not report.spreadsheet_id:
        return
    row = report.directory_row
    organization_names = []
    if not row:
        organization_names = sheets_service.spreadsheets().values().get(
            spreadsheetId=batch.template_spreadsheet_id,
            range=f"'{batch.directory_sheet_name}'!C2:C",
            valueRenderOption='FORMATTED_VALUE',
        ).execute().get('values', [])
        for offset, item in enumerate(organization_names, start=2):
            if item and str(item[0]).strip() == report.organization.name.strip():
                row = offset
                report.directory_row = row
                report.save(update_fields=['directory_row', 'updated_at'])
                break

    unit_number = row - 1 if row else sum(1 for item in organization_names if item and item[0]) + 1
    values = [_directory_row_values(report, unit_number)]
    if row:
        sheets_service.spreadsheets().values().update(
            spreadsheetId=batch.template_spreadsheet_id,
            range=f"'{batch.directory_sheet_name}'!A{row}:H{row}",
            valueInputOption='USER_ENTERED',
            body={'values': values},
        ).execute()
        return

    response = sheets_service.spreadsheets().values().append(
        spreadsheetId=batch.template_spreadsheet_id,
        range=f"'{batch.directory_sheet_name}'!A:H",
        valueInputOption='USER_ENTERED',
        insertDataOption='INSERT_ROWS',
        body={'values': values},
    ).execute()
    updated_range = response.get('updates', {}).get('updatedRange', '')
    match = re.search(r'![A-Z]+(\d+)', updated_range)
    if match:
        report.directory_row = int(match.group(1))
        report.save(update_fields=['directory_row', 'updated_at'])


def mark_report_sync_error(report, exc):
    report.status = 'SYNC_ERROR'
    report.sync_error = str(exc)
    report.last_synced_at = timezone.now()
    report.save(update_fields=['status', 'sync_error', 'last_synced_at', 'updated_at'])


def sync_report_progress(report, update_directory=True, raise_errors=False):
    """Read the fixed named checkbox and update the system plus DS row."""
    _, sheets_service = get_google_services()
    now = timezone.now()
    if not report.spreadsheet_id:
        return False
    if not sheets_service or report.spreadsheet_id.startswith('mock_'):
        report.last_synced_at = now
        report.save(update_fields=['last_synced_at', 'updated_at'])
        return True

    try:
        result = sheets_service.spreadsheets().values().get(
            spreadsheetId=report.spreadsheet_id,
            range=report.batch.completion_named_range,
            valueRenderOption='UNFORMATTED_VALUE',
        ).execute()
        values = result.get('values', [])
        completed = bool(values and values[0] and values[0][0] is True)
        if not completed and values and values[0]:
            completed = str(values[0][0]).strip().lower() == 'true'

        if completed:
            report.status = 'COMPLETED'
            report.progress_percent = 100
            report.completed_at = report.completed_at or now
        else:
            report.completed_at = None
            report.progress_percent = 0
            report.status = 'OVERDUE' if report.batch.end_date and now > report.batch.end_date else 'IN_PROGRESS'
        report.last_synced_at = now
        report.sync_error = ''
        report.save(update_fields=['status', 'progress_percent', 'completed_at', 'last_synced_at', 'sync_error', 'updated_at'])
        if update_directory:
            update_directory_row(report)

        # A deployment can be marked FAILED when the initial DS write or a
        # transient Drive/Sheets request fails, even though the unit file is
        # subsequently usable.  The scheduled/manual progress sync is the
        # first reliable signal that the file is healthy again.  Re-open the
        # batch once every unit has a file and no deployment error remains so
        # the admin UI does not stay stuck on a stale FAILED state.
        if report.batch.status == 'FAILED':
            unresolved = report.batch.organization_reports.filter(
                status__in=['PENDING', 'SYNC_ERROR'],
            ).exists()
            missing_file = report.batch.organization_reports.filter(
                spreadsheet_id='',
            ).exists()
            if not unresolved and not missing_file and report.batch.organization_reports.exists():
                type(report.batch).objects.filter(
                    id=report.batch_id, status='FAILED',
                ).update(status='ACTIVE', updated_at=now)
        return True
    except Exception as exc:
        if raise_errors:
            raise
        mark_report_sync_error(report, exc)
        return False


def _format_directory_sheet(sheets_service, spreadsheet_id, sheet_id, row_count, conditional_rule_count=0):
    """Apply a readable, repeatable visual system to the master DS tab."""
    border = {'style': 'SOLID', 'color': {'red': 0.78, 'green': 0.82, 'blue': 0.88}}
    table_range = {
        'sheetId': sheet_id,
        'startRowIndex': 0,
        'endRowIndex': max(row_count, 2),
        'startColumnIndex': 0,
        'endColumnIndex': 8,
    }
    requests = [
        *[
            {'deleteConditionalFormatRule': {'sheetId': sheet_id, 'index': index}}
            for index in reversed(range(conditional_rule_count))
        ],
        {
            'updateSheetProperties': {
                'properties': {'sheetId': sheet_id, 'gridProperties': {'frozenRowCount': 1}},
                'fields': 'gridProperties.frozenRowCount',
            }
        },
        {
            'repeatCell': {
                'range': table_range,
                'cell': {'userEnteredFormat': {
                    'backgroundColor': {'red': 1, 'green': 1, 'blue': 1},
                    'textFormat': {
                        'fontFamily': 'Arial', 'fontSize': 11,
                        'foregroundColor': {'red': 0.12, 'green': 0.16, 'blue': 0.23},
                    },
                    'verticalAlignment': 'MIDDLE',
                    'wrapStrategy': 'WRAP',
                    'borders': {'top': border, 'bottom': border, 'left': border, 'right': border},
                }},
                'fields': 'userEnteredFormat',
            }
        },
        {
            'repeatCell': {
                'range': {**table_range, 'endRowIndex': 1},
                'cell': {'userEnteredFormat': {
                    'backgroundColor': {'red': 0.05, 'green': 0.42, 'blue': 0.55},
                    'textFormat': {
                        'fontFamily': 'Arial', 'fontSize': 11, 'bold': True,
                        'foregroundColor': {'red': 1, 'green': 1, 'blue': 1},
                    },
                    'horizontalAlignment': 'CENTER',
                    'verticalAlignment': 'MIDDLE',
                    'wrapStrategy': 'WRAP',
                    'borders': {'top': border, 'bottom': border, 'left': border, 'right': border},
                }},
                'fields': 'userEnteredFormat',
            }
        },
        {
            'updateDimensionProperties': {
                'range': {'sheetId': sheet_id, 'dimension': 'ROWS', 'startIndex': 0, 'endIndex': 1},
                'properties': {'pixelSize': 52}, 'fields': 'pixelSize',
            }
        },
        {
            'updateDimensionProperties': {
                'range': {'sheetId': sheet_id, 'dimension': 'ROWS', 'startIndex': 1, 'endIndex': max(row_count, 2)},
                'properties': {'pixelSize': 34}, 'fields': 'pixelSize',
            }
        },
    ]

    # Light zebra stripes improve row tracking without overpowering status colors.
    for row_index in range(2, row_count, 2):
        requests.append({
            'repeatCell': {
                'range': {
                    'sheetId': sheet_id, 'startRowIndex': row_index, 'endRowIndex': row_index + 1,
                    'startColumnIndex': 0, 'endColumnIndex': 8,
                },
                'cell': {'userEnteredFormat': {'backgroundColor': {'red': 0.94, 'green': 0.98, 'blue': 0.99}}},
                'fields': 'userEnteredFormat.backgroundColor',
            }
        })

    for start_column, end_column in [(0, 2), (4, 8)]:
        requests.append({
            'repeatCell': {
                'range': {
                    'sheetId': sheet_id, 'startRowIndex': 1, 'endRowIndex': max(row_count, 2),
                    'startColumnIndex': start_column, 'endColumnIndex': end_column,
                },
                'cell': {'userEnteredFormat': {'horizontalAlignment': 'CENTER'}},
                'fields': 'userEnteredFormat.horizontalAlignment',
            }
        })

    column_widths = [55, 70, 230, 245, 115, 180, 165, 105]
    for index, width in enumerate(column_widths):
        requests.append({
            'updateDimensionProperties': {
                'range': {'sheetId': sheet_id, 'dimension': 'COLUMNS', 'startIndex': index, 'endIndex': index + 1},
                'properties': {'pixelSize': width}, 'fields': 'pixelSize',
            }
        })
    # Remove the old hidden technical field and leave all columns after H as
    # ordinary empty spreadsheet columns.
    requests.append({
        'updateDimensionProperties': {
            'range': {'sheetId': sheet_id, 'dimension': 'COLUMNS', 'startIndex': 8, 'endIndex': 11},
            'properties': {'hiddenByUser': False}, 'fields': 'hiddenByUser',
        }
    })

    status_range = {
        'sheetId': sheet_id, 'startRowIndex': 1, 'endRowIndex': max(row_count, 2),
        'startColumnIndex': 6, 'endColumnIndex': 7,
    }
    status_styles = [
        ('Đã hoàn thành biểu', {'red': 0.82, 'green': 0.96, 'blue': 0.88}, {'red': 0.02, 'green': 0.38, 'blue': 0.20}),
        ('Quá hạn', {'red': 1.0, 'green': 0.89, 'blue': 0.89}, {'red': 0.72, 'green': 0.11, 'blue': 0.11}),
        ('Chưa nhập số liệu', {'red': 1.0, 'green': 0.96, 'blue': 0.78}, {'red': 0.57, 'green': 0.32, 'blue': 0.02}),
        ('Đang nhập', {'red': 0.86, 'green': 0.92, 'blue': 1.0}, {'red': 0.12, 'green': 0.31, 'blue': 0.68}),
    ]
    for text, background, foreground in status_styles:
        requests.append({
            'addConditionalFormatRule': {
                'index': 0,
                'rule': {
                    'ranges': [status_range],
                    'booleanRule': {
                        'condition': {'type': 'TEXT_EQ', 'values': [{'userEnteredValue': text}]},
                        'format': {
                            'backgroundColor': background,
                            'textFormat': {'foregroundColor': foreground, 'bold': True},
                        },
                    },
                },
            }
        })

    sheets_service.spreadsheets().batchUpdate(
        spreadsheetId=spreadsheet_id,
        body={'requests': requests},
    ).execute()


def _format_batch_datetime(value):
    if not value:
        return '—'
    return timezone.localtime(value).strftime('%d/%m/%Y %H:%M')


def create_skeleton_template(batch, organizations=None) -> str:
    """Tạo file Google Sheet tổng theo khung mẫu chỉ gồm tab DS."""
    from apps.campaigns.google_services import call_gas_api, create_drive_folder, share_drive_object
    from apps.organizations.models import Organization

    drive_service, sheets_service = get_google_services()

    # 1. Đảm bảo đợt báo cáo có thư mục Google Drive
    if not batch.drive_folder_id:
        folder_id = create_drive_folder(batch.title)
        if not folder_id:
            raise RuntimeError('Không thể tạo thư mục Google Drive cho đợt báo cáo.')
        batch.drive_folder_id = folder_id
        batch.save(update_fields=['drive_folder_id', 'updated_at'])

    file_title = f'{batch.title} - File tổng'
    # Reuse the persisted file when the action is retried. The DS tab will be
    # refreshed and restyled, but a duplicate spreadsheet will not be created.
    spreadsheet_id = batch.template_spreadsheet_id or None

    # 2. Tạo file qua Google Apps Script (sở hữu bởi tài khoản cá nhân của admin)
    gas_res = None
    if not spreadsheet_id:
        gas_res = call_gas_api('create_sheet', name=file_title, parent_id=batch.drive_folder_id, folder_id=batch.drive_folder_id)
    if not spreadsheet_id and gas_res and gas_res.get('id'):
        spreadsheet_id = gas_res['id']
    elif not spreadsheet_id and drive_service:
        # Fallback tạo qua Drive API nếu không có GAS
        file_metadata = {
            'name': file_title,
            'mimeType': 'application/vnd.google-apps.spreadsheet',
            'parents': [batch.drive_folder_id],
        }
        try:
            created = drive_service.files().create(body=file_metadata, fields='id', supportsAllDrives=True).execute()
            spreadsheet_id = created.get('id')
        except Exception as e:
            print(f"[REPORTS] Fallback drive create error: {e}")

    if not spreadsheet_id:
        # Giả lập ID nếu ở môi trường mock
        spreadsheet_id = f'mock_template_{batch.id}_{os.urandom(4).hex()}'
        batch.template_spreadsheet_id = spreadsheet_id
        batch.save(update_fields=['template_spreadsheet_id', 'updated_at'])
        return spreadsheet_id

    # Đảm bảo tab đầu tiên có tên chính xác là DS
    if sheets_service and not spreadsheet_id.startswith('mock_'):
        try:
            meta = sheets_service.spreadsheets().get(spreadsheetId=spreadsheet_id).execute()
            sheets = meta.get('sheets', [])
            if sheets:
                first_sheet = sheets[0]
                first_sheet_id = first_sheet['properties']['sheetId']
                first_sheet_title = first_sheet['properties'].get('title', '')
                if first_sheet_title != batch.directory_sheet_name:
                    sheets_service.spreadsheets().batchUpdate(
                        spreadsheetId=spreadsheet_id,
                        body={'requests': [{
                            'updateSheetProperties': {
                                'properties': {'sheetId': first_sheet_id, 'title': batch.directory_sheet_name},
                                'fields': 'title',
                            }
                        }]}
                    ).execute()
        except Exception as e:
            print(f"[REPORTS] Rename initial sheet to {batch.directory_sheet_name} error: {e}")


    # 3. Chuẩn bị bảng dữ liệu khung tab DS
    headers = [
        'STT', 'Mã ĐV', 'Đảng bộ', 'Link File nhập số liệu',
        'Tỷ lệ hoàn thành', 'Ngày xác nhận hoàn thành', 'Trạng thái', 'Số ngày chậm'
    ]
    rows = [headers]
    orgs = list(organizations) if organizations is not None else list(Organization.objects.all().order_by('id'))
    for i, org in enumerate(orgs, 1):
        rows.append([
            str(i),
            str(i),
            org.name,
            '',
            '0%',
            '',
            'Chưa nhập số liệu',
            '0',
        ])

    # Ghi dữ liệu vào tab DS qua GAS hoặc Sheets API
    synced = False
    if sheets_service and not spreadsheet_id.startswith('mock_'):
        try:
            meta = sheets_service.spreadsheets().get(spreadsheetId=spreadsheet_id).execute()
            directory_sheet = next(
                sheet for sheet in meta.get('sheets', [])
                if sheet.get('properties', {}).get('title') == batch.directory_sheet_name
            )
            sheets_service.spreadsheets().batchUpdate(
                spreadsheetId=spreadsheet_id,
                body={'requests': [{'unmergeCells': {'range': {
                    'sheetId': directory_sheet['properties']['sheetId'],
                    'startRowIndex': 0, 'endRowIndex': 2,
                    'startColumnIndex': 0, 'endColumnIndex': 8,
                }}}]},
            ).execute()
        except Exception as e:
            print(f"[REPORTS] Unmerge old DS header error: {e}")
        try:
            sheets_service.spreadsheets().values().clear(
                spreadsheetId=spreadsheet_id,
                range=f"'{batch.directory_sheet_name}'!A:K",
                body={},
            ).execute()
        except Exception as e:
            print(f"[REPORTS] Clear old DS values error: {e}")
    try:
        sync_res = call_gas_api('sync_data', spreadsheet_id=spreadsheet_id, sheet_name=batch.directory_sheet_name, values=rows)
        synced = bool(sync_res and sync_res.get('success'))
    except Exception as e:
        print(f"[REPORTS] GAS sync_data error: {e}")

    if not synced and sheets_service and not spreadsheet_id.startswith('mock_'):
        try:
            sheets_service.spreadsheets().values().update(
                spreadsheetId=spreadsheet_id,
                range=f"'{batch.directory_sheet_name}'!A1",
                valueInputOption='USER_ENTERED',
                body={'values': rows},
            ).execute()
        except Exception as e:
            print(f"[REPORTS] Sheets API values update error: {e}")

    if sheets_service and not spreadsheet_id.startswith('mock_'):
        try:
            meta = sheets_service.spreadsheets().get(spreadsheetId=spreadsheet_id).execute()
            directory_sheet = next(
                sheet for sheet in meta.get('sheets', [])
                if sheet.get('properties', {}).get('title') == batch.directory_sheet_name
            )
            _format_directory_sheet(
                sheets_service,
                spreadsheet_id,
                directory_sheet['properties']['sheetId'],
                len(rows),
                len(directory_sheet.get('conditionalFormats', [])),
            )
        except Exception as e:
            raise RuntimeError(f'Không thể định dạng tab {batch.directory_sheet_name}: {e}') from e

    # 4. Tự động chia sẻ quyền truy cập
    share_email = get_runtime_google_config().admin_email
    creator_email = (batch.created_by.email or '').strip().lower() if batch.created_by else ''
    if share_email and not spreadsheet_id.startswith('mock_'):
        share_drive_object(spreadsheet_id, email=share_email, role='writer', perm_type='user')
    if creator_email and creator_email != share_email and not creator_email.endswith('@example.com') and not spreadsheet_id.startswith('mock_'):
        share_drive_object(spreadsheet_id, email=creator_email, role='writer', perm_type='user')

    # 5. Lưu vào batch
    batch.template_spreadsheet_id = spreadsheet_id
    batch.save(update_fields=['template_spreadsheet_id', 'updated_at'])
    return spreadsheet_id
