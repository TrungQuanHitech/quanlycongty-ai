export const createDriveFolder = async (token: string, folderName: string, parentId?: string) => {
  const metadata: any = {
    name: folderName,
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId) {
    metadata.parents = [parentId];
  }

  const response = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(metadata),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const errorMessage = errorData.error?.message || response.statusText;
    throw new Error(`Lỗi tạo thư mục ${folderName}: ${errorMessage}`);
  }

  const data = await response.json();
  return data.id;
};

export const getOrCreateDriveFolder = async (token: string, folderName: string, parentId?: string) => {
  let query = `mimeType='application/vnd.google-apps.folder' and name='${folderName}' and trashed=false`;
  if (parentId) {
    query += ` and '${parentId}' in parents`;
  }

  const response = await fetch(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&fields=files(id,name)`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const errorMessage = errorData.error?.message || response.statusText;
    throw new Error(`Lỗi tìm thư mục ${folderName}: ${errorMessage}`);
  }

  const data = await response.json();
  if (data.files && data.files.length > 0) {
    return data.files[0].id; // Trả về ID thư mục đã có
  }

  // Nếu chưa có, tạo mới
  return await createDriveFolder(token, folderName, parentId);
};

export const createStorageStructure = async (token: string, companyName: string) => {
  try {
    // 1. Tạo thư mục gốc (Tên công ty)
    const rootFolderId = await getOrCreateDriveFolder(token, companyName || 'Hệ Thống Quản Lý');
    
    // 2. Tạo thư mục "Hồ sơ" và "Hóa đơn"
    const hoSoFolderId = await getOrCreateDriveFolder(token, 'Hồ sơ', rootFolderId);
    const hoaDonFolderId = await getOrCreateDriveFolder(token, 'Hóa đơn', rootFolderId);
    
    // 3. Tạo thư mục con trong "Hồ sơ"
    await getOrCreateDriveFolder(token, 'Pháp lý', hoSoFolderId);
    await getOrCreateDriveFolder(token, 'Kỹ thuật', hoSoFolderId);
    await getOrCreateDriveFolder(token, 'Khác', hoSoFolderId);
    
    // 4. Tạo thư mục con trong "Hóa đơn"
    await getOrCreateDriveFolder(token, 'Đầu vào', hoaDonFolderId);
    await getOrCreateDriveFolder(token, 'Đầu ra', hoaDonFolderId);

    // 5. Tạo Spreadsheet lưu trữ
    const sheetResponse = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        properties: {
          title: `Database - ${companyName || 'Hệ Thống Quản Lý'}`,
        },
        sheets: [
          { properties: { title: 'CauHinh' } },
          { properties: { title: 'NhanSu' } },
          { properties: { title: 'HoSo' } },
          { properties: { title: 'CongViec' } },
          { properties: { title: 'HoaDon' } }
        ]
      }),
    });

    if (!sheetResponse.ok) {
      const errorData = await sheetResponse.json().catch(() => ({}));
      const errorMessage = errorData.error?.message || sheetResponse.statusText;
      throw new Error(`Lỗi tạo Google Sheet: ${errorMessage}`);
    }

    const sheetData = await sheetResponse.json();
    const spreadsheetId = sheetData.spreadsheetId;

    // Khởi tạo tiêu đề cho các sheet
    await initializeSpreadsheetHeaders(token, spreadsheetId);

    // Di chuyển Spreadsheet vào thư mục gốc
    const moveResponse = await fetch(`https://www.googleapis.com/drive/v3/files/${spreadsheetId}?addParents=${rootFolderId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
      }
    });

    if (!moveResponse.ok) {
      const errorData = await moveResponse.json().catch(() => ({}));
      const errorMessage = errorData.error?.message || moveResponse.statusText;
      throw new Error(`Lỗi di chuyển Google Sheet vào thư mục: ${errorMessage}`);
    }

    return { success: true, rootFolderId, spreadsheetId };
  } catch (error: any) {
    console.error("Error creating storage structure:", error);
    return { success: false, message: error.message };
  }
};

export const appendRowToSheet = async (token: string, spreadsheetId: string, sheetName: string, values: any[]) => {
  try {
    const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${sheetName}!A1:append?valueInputOption=USER_ENTERED`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        values: [values]
      }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(`Lỗi ghi dữ liệu vào Sheet ${sheetName}: ${errorData.error?.message || response.statusText}`);
    }

    return await response.json();
  } catch (error) {
    console.error(`Error appending row to ${sheetName}:`, error);
    return null;
  }
};

export const updateSheetHeaders = async (token: string, spreadsheetId: string, sheetName: string, headers: string[]) => {
  try {
    const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${sheetName}!A1:1?valueInputOption=USER_ENTERED`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        values: [headers]
      }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(`Lỗi cập nhật tiêu đề Sheet ${sheetName}: ${errorData.error?.message || response.statusText}`);
    }

    return await response.json();
  } catch (error) {
    console.error(`Error updating headers for ${sheetName}:`, error);
    return null;
  }
};

export const initializeSpreadsheetHeaders = async (token: string, spreadsheetId: string) => {
  const headerConfigs = [
    { name: 'NhanSu', headers: ['ID', 'Họ tên', 'Chức vụ', 'Phòng ban', 'Ngày sinh', 'Email', 'Số điện thoại', 'Ngày vào làm', 'Trạng thái'] },
    { name: 'HoSo', headers: ['ID', 'Tên hồ sơ', 'Loại', 'Ngày tạo', 'Người tạo', 'Đường dẫn Drive', 'Ghi chú'] },
    { name: 'CongViec', headers: ['ID', 'Tên công việc', 'Người thực hiện', 'Ngày bắt đầu', 'Hạn hoàn thành', 'Trạng thái', 'Ưu tiên', 'Mô tả'] },
    { name: 'HoaDon', headers: ['ID', 'Số hóa đơn', 'Ngày hóa đơn', 'Đơn vị phát hành', 'Nội dung', 'Số tiền', 'Thuế', 'Tổng tiền', 'Loại', 'Đường dẫn Drive'] }
  ];

  for (const config of headerConfigs) {
    await updateSheetHeaders(token, spreadsheetId, config.name, config.headers);
  }
};

export const uploadFileToDrive = async (token: string, file: File, folderId?: string) => {
  const metadata = {
    name: file.name,
    mimeType: file.type,
    parents: folderId ? [folderId] : []
  };

  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', file);

  const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`
    },
    body: form
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(`Lỗi tải file lên Drive: ${errorData.error?.message || response.statusText}`);
  }

  return await response.json(); // { id, webViewLink }
};

export const deleteFileFromDrive = async (token: string, fileId: string) => {
  const response = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`
    }
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    console.error("Failed to delete file from Drive:", errorData);
    // We don't throw an error here so it doesn't block Firestore deletion if Drive fails
  }
  return true;
};
