import * as XLSX from 'xlsx';

export const EXCEL_COLUMNS = [
  'Organization Name',
  'Contact Person',
  'Phone',
  'Address',
  'Source',
  'Category',
  'City',
  'Maps Link',
  'Email',
  'Remarks'
];

export const REQUIRED_EXCEL_COLUMNS = [
  'Organization Name',
  'Contact Person',
  'Phone',
  'Address',
  'Source'
];

export const ALLOWED_LEAD_SOURCES = ['Google', 'Referral', 'Other'];

/**
 * Helper to look up a cell value by any of several possible column header names (case/whitespace insensitive)
 */
function getCellValue(rawRow, candidates) {
  if (!rawRow || typeof rawRow !== 'object') return '';
  const normalizedMap = {};
  for (const key of Object.keys(rawRow)) {
    normalizedMap[key.trim().toLowerCase()] = rawRow[key];
  }
  for (const c of candidates) {
    const val = normalizedMap[c.toLowerCase()];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return val;
    }
  }
  return '';
}

/**
 * Clean and format phone number from Excel raw value
 */
export function cleanExcelPhone(value) {
  if (value === null || value === undefined) return '';
  let str = String(value).trim();
  // If Excel parsed as scientific notation or float (e.g. 9.87654321E9)
  if (/^\d+\.?\d*e\+\d+$/i.test(str)) {
    str = Number(value).toFixed(0);
  }
  // Remove decimal point from float representation (e.g. "9876543210.0")
  if (str.endsWith('.0')) {
    str = str.slice(0, -2);
  }
  return str;
}

/**
 * Validate a single parsed Excel row
 */
export function validateLeadRow(rawRow, rowIndex) {
  const errors = [];
  const fieldErrors = {};

  // Extract raw values with trimmed/flexible column headers
  const orgName = String(getCellValue(rawRow, ['Organization Name', 'Organization', 'Org Name', 'Hospital Name'])).trim();
  const contactPerson = String(getCellValue(rawRow, ['Contact Person', 'Contact Name', 'Name', 'Primary Contact'])).trim();
  const rawPhone = cleanExcelPhone(getCellValue(rawRow, ['Phone', 'Phone Number', 'Mobile', 'Contact Number']));
  const address = String(getCellValue(rawRow, ['Address', 'Full Address'])).trim();
  const rawLeadSource = String(getCellValue(rawRow, ['Source', 'Lead Source'])).trim();
  const specifySource = String(getCellValue(rawRow, ['Please Specify Source', 'Specify Source', 'Custom Source'])).trim();
  const category = String(getCellValue(rawRow, ['Category', 'Organization Type', 'Type'])).trim();
  const city = String(getCellValue(rawRow, ['City', 'Town', 'Location'])).trim();
  const mapsLink = String(getCellValue(rawRow, ['Maps Link', 'Google Maps Link', 'Google Maps URL', 'Map Link', 'Maps'])).trim();
  const email = String(getCellValue(rawRow, ['Email', 'Email Address'])).trim();
  const remarks = String(getCellValue(rawRow, ['Remarks', 'Notes', 'Remark'])).trim();

  // 1. Organization Name validation
  if (!orgName) {
    errors.push('Organization Name is required');
    fieldErrors.organizationName = 'Required';
  }

  // 2. Contact Person validation
  if (!contactPerson) {
    errors.push('Contact Person is required');
    fieldErrors.contactPerson = 'Required';
  }

  // 3. Phone Number validation
  if (!rawPhone) {
    errors.push('Phone is required');
    fieldErrors.phone = 'Required';
  } else {
    const digits = rawPhone.replace(/\D/g, '');
    const isValidFormat = /^\+?[0-9\s\-()]{7,20}$/.test(rawPhone) && digits.length >= 7 && digits.length <= 15;
    if (!isValidFormat) {
      errors.push('Phone must be valid (7-15 digits)');
      fieldErrors.phone = 'Invalid (7-15 digits)';
    }
  }

  // 4. Address validation
  if (!address && !city) {
    errors.push('Address is required');
    fieldErrors.address = 'Required';
  }

  // 5. Email validation (optional, but must be valid if provided)
  if (email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      errors.push('Invalid email format');
      fieldErrors.email = 'Invalid email';
    }
  }

  // 6. Maps Link validation (optional, must look like URL if provided)
  if (mapsLink && !/^https?:\/\//i.test(mapsLink)) {
    errors.push('Maps Link must start with http:// or https://');
    fieldErrors.mapsLink = 'Invalid URL';
  }

  // 7. Source validation (supports Google, Referral, Other, or any custom source directly from sheet)
  let finalLeadSource = '';
  if (!rawLeadSource) {
    errors.push('Source is required');
    fieldErrors.leadSource = 'Required';
  } else {
    const matchSource = ALLOWED_LEAD_SOURCES.find(
      (s) => s.toLowerCase() === rawLeadSource.toLowerCase()
    );

    if (matchSource === 'Other') {
      finalLeadSource = specifySource || 'Other';
    } else if (matchSource) {
      finalLeadSource = matchSource;
    } else {
      finalLeadSource = rawLeadSource;
    }
  }

  const isValid = errors.length === 0;
  const fullAddress = address || city;

  return {
    rowNumber: rowIndex + 1,
    isValid,
    errors,
    fieldErrors,
    display: {
      organizationName: orgName,
      contactPerson,
      phone: rawPhone,
      address: fullAddress,
      leadSource: rawLeadSource,
      specifySource,
      finalLeadSource,
      category,
      city,
      mapsLink,
      email,
      remarks,
    },
    payload: isValid ? {
      organizationName: orgName,
      contactNumber: rawPhone,
      phone: rawPhone,
      address: fullAddress,
      city,
      category,
      organizationType: category,
      mapsLink,
      googleMapsUrl: mapsLink,
      leadSource: finalLeadSource,
      remarks,
      contacts: [{
        name: contactPerson,
        phone: rawPhone,
        email: email || undefined,
        designation: '',
        altPhone: '',
      }]
    } : null,
  };
}

/**
 * Parse an uploaded Excel file (.xlsx, .xls) and validate rows
 */
export async function parseExcelFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: 'array' });

        if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
          return reject(new Error('Excel file contains no worksheets.'));
        }

        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const rawRows = XLSX.utils.sheet_to_json(worksheet, { defval: '' })
          .filter((row) => Object.values(row).some((val) => String(val ?? '').trim() !== ''));

        if (!rawRows || rawRows.length === 0) {
          return reject(new Error('The uploaded Excel sheet is empty. Please add lead rows to import.'));
        }

        // Validate each row and detect duplicates within the Excel sheet
        const seenOrgs = new Map();
        const seenPhones = new Map();
        const normalizeOrgKey = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
        const normalizePhoneKey = (s) => {
          const d = String(s || '').replace(/\D/g, '');
          return d.length >= 10 ? d.slice(-10) : d;
        };

        const validatedRows = rawRows.map((row, idx) => {
          const item = validateLeadRow(row, idx);
          if (!item.isValid) {
            return { ...item, isDuplicate: false, duplicateReason: '' };
          }

          const oKey = normalizeOrgKey(item.display.organizationName);
          const pKey = normalizePhoneKey(item.display.phone);

          if (oKey && seenOrgs.has(oKey)) {
            const firstRow = seenOrgs.get(oKey);
            const reason = `Duplicate in Excel sheet (same Organization Name as Row #${firstRow})`;
            return {
              ...item,
              isValid: false,
              isDuplicate: true,
              duplicateReason: reason,
              errors: [reason],
            };
          }
          if (pKey && pKey.length >= 7 && seenPhones.has(pKey)) {
            const firstRow = seenPhones.get(pKey);
            const reason = `Duplicate in Excel sheet (same Phone as Row #${firstRow})`;
            return {
              ...item,
              isValid: false,
              isDuplicate: true,
              duplicateReason: reason,
              errors: [reason],
            };
          }

          if (oKey) seenOrgs.set(oKey, item.rowNumber);
          if (pKey && pKey.length >= 7) seenPhones.set(pKey, item.rowNumber);

          return { ...item, isDuplicate: false, duplicateReason: '' };
        });

        const validCount = validatedRows.filter((r) => r.isValid).length;
        const duplicateCount = validatedRows.filter((r) => r.isDuplicate).length;
        const invalidCount = validatedRows.filter((r) => !r.isValid && !r.isDuplicate).length;

        resolve({
          fileName: file.name,
          sheetName: firstSheetName,
          totalRows: validatedRows.length,
          validCount,
          duplicateCount,
          invalidCount,
          rows: validatedRows,
        });
      } catch (err) {
        reject(new Error(`Failed to parse Excel file: ${err.message}`));
      }
    };

    reader.onerror = () => {
      reject(new Error('Failed to read the file. Please check file permissions and try again.'));
    };

    reader.readAsArrayBuffer(file);
  });
}

/**
 * Generate and download standard Excel template with exact required columns
 */
export function downloadExcelTemplate() {
  const headers = [
    'Organization Name',
    'Contact Person',
    'Phone',
    'Address',
    'Source',
    'Category',
    'City',
    'Maps Link',
    'Email',
    'Remarks'
  ];

  const sampleData = [
    {
      'Organization Name': 'Apex Healthcare Clinic',
      'Contact Person': 'Dr. Rajesh Sharma',
      'Phone': '9876543210',
      'Address': '123 MG Road, Sector 14',
      'Source': 'Google',
      'Category': 'Clinic',
      'City': 'Gurugram',
      'Maps Link': 'https://www.google.com/maps/search/?api=1&query=28.4595,77.0266',
      'Email': 'rajesh@apexhealth.com',
      'Remarks': 'Interested in CRM billing and patient scheduling module'
    },
    {
      'Organization Name': 'Care Plus Diagnostic Centre',
      'Contact Person': 'Ananya Verma',
      'Phone': '9811223344',
      'Address': 'Sector 18, Main Market',
      'Source': 'Referral',
      'Category': 'Diagnostic Centre',
      'City': 'Noida',
      'Maps Link': 'https://www.google.com/maps/search/?api=1&query=Care+Plus+Diagnostic+Noida',
      'Email': 'ananya@careplus.in',
      'Remarks': 'Referred by Dr. Batra, requested product walkthrough'
    },
    {
      'Organization Name': 'Metro Multispeciality Hospital',
      'Contact Person': 'Vikram Malhotra',
      'Phone': '9822334455',
      'Address': 'Park Street',
      'Source': 'Medical Expo 2026',
      'Category': 'Hospital',
      'City': 'Kolkata',
      'Maps Link': '',
      'Email': 'vikram@metrohospital.org',
      'Remarks': 'Met at trade expo, interested in multi-branch setup'
    }
  ];

  const worksheet = XLSX.utils.json_to_sheet(sampleData, { header: headers });

  // Set column widths for clean readability in Excel
  worksheet['!cols'] = [
    { wch: 30 }, // Organization Name
    { wch: 22 }, // Contact Person
    { wch: 16 }, // Phone
    { wch: 30 }, // Address
    { wch: 18 }, // Source
    { wch: 20 }, // Category
    { wch: 16 }, // City
    { wch: 38 }, // Maps Link
    { wch: 26 }, // Email
    { wch: 42 }, // Remarks
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Leads Template');

  try {
    const wbout = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbout], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'telecrm_lead_import_template.xlsx');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => window.URL.revokeObjectURL(url), 1000);
  } catch (err) {
    XLSX.writeFile(workbook, 'telecrm_lead_import_template.xlsx');
  }
}
