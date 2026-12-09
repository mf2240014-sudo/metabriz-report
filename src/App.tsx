/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  FileSpreadsheet,
  MessageCircle,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import StarryNightCanvas from './components/StarryNightCanvas';

type ExecutiveStatus = 'Active' | 'On Break' | 'Offline';

interface DailyReportMetrics {
  date: string;
  name: string;
  totalId: number;
  usaId: number;
  bdId: number;
  warmupId: number;
  dlSubmitted: number;
  dlSuccessful: number;
  liveId: number;
  marketplacePosts: number;
  leadsGenerated: number;
}

interface StickyNoteItem {
  id: string;
  text: string;
  createdAt: string;
}

interface ToastMessage {
  id: number;
  title: string;
  subtitle?: string;
}

const STORAGE_KEYS = {
  metrics: 'metabriz_daily_metrics_v2',
  stickyNotes: 'metabriz_sticky_notes_v2',
  legacyNotes: 'metabriz_important_notes_v1',
  profilePhoto: 'metabriz_profile_photo_v1',
  execStatus: 'metabriz_executive_status_v1',
  sheetUrl: 'metabriz_google_sheet_url_v1',
  dailyPostSheetUrl: 'metabriz_daily_post_sheet_url_v1',
  lastSync: 'metabriz_google_sheet_last_sync_v1',
  sheetDeadId: 'metabriz_sheet_dead_id_v1',
};

function formatTodayReportDate(): string {
  const now = new Date();
  const day = now.getDate();
  const month = now.toLocaleString('en-US', { month: 'long' });
  const year = now.getFullYear();
  return `${day} ${month} ${year}`;
}

function getDefaultMetrics(): DailyReportMetrics {
  return {
    date: '10 December 2026',
    name: 'Rahim',
    totalId: 38,
    usaId: 38,
    bdId: 0,
    warmupId: 14,
    dlSubmitted: 0,
    dlSuccessful: 0,
    liveId: 24,
    marketplacePosts: 57,
    leadsGenerated: 0,
  };
}

const DEFAULT_STICKY_NOTES: StickyNoteItem[] = [
  {
    id: 'note-1',
    text: 'Monitor warmup queue before US peak marketplace hours.',
    createdAt: 'Pinned',
  },
  {
    id: 'note-2',
    text: 'Verify warmup and active ID status after daily marketplace posting.',
    createdAt: 'Pinned',
  },
];

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function readInitialStickyNotes(): StickyNoteItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.stickyNotes);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as StickyNoteItem[];
    }
    const legacy = localStorage.getItem(STORAGE_KEYS.legacyNotes);
    if (legacy && legacy.trim()) {
      return legacy
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((text, idx) => ({
          id: `migrated-${Date.now()}-${idx}`,
          text,
          createdAt: 'Saved',
        }));
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_STICKY_NOTES;
}

function getConditionMeta(percent: number) {
  if (percent >= 70) {
    return {
      label: 'Strong Condition',
      icon: CheckCircle2,
      textClass: 'text-emerald-300',
      strokeFrom: '#22d3ee',
      strokeTo: '#34d399',
    };
  }
  if (percent >= 45) {
    return {
      label: 'Moderate Condition',
      icon: AlertTriangle,
      textClass: 'text-cyan-300',
      strokeFrom: '#38bdf8',
      strokeTo: '#22d3ee',
    };
  }
  return {
    label: 'Needs Attention',
    icon: ShieldAlert,
    textClass: 'text-rose-300',
    strokeFrom: '#fb7185',
    strokeTo: '#f59e0b',
  };
}

function getStatusMeta(status: ExecutiveStatus) {
  if (status === 'Active') {
    return {
      dotClass: 'bg-[#00f3ff] drop-shadow-[0_0_8px_rgba(0,243,255,0.95)]',
      pillClass:
        'border-[#00f3ff]/75 bg-transparent text-[#d8fbff] neon-cyan-glow hover:border-[#00f3ff] drop-shadow-[0_0_8px_rgba(0,243,255,0.55)]',
      label: 'Active Status',
    };
  }
  if (status === 'On Break') {
    return {
      dotClass: 'bg-[#ffd700] drop-shadow-[0_0_8px_rgba(255,215,0,0.95)]',
      pillClass:
        'border-[#ffd700]/75 bg-transparent text-[#fef08a] neon-gold-glow hover:border-[#ffd700] drop-shadow-[0_0_8px_rgba(255,215,0,0.5)]',
      label: 'On Break',
    };
  }
  return {
    dotClass: 'bg-rose-400 drop-shadow-[0_0_8px_rgba(251,113,133,0.95)]',
    pillClass:
      'border-rose-400/70 bg-transparent text-rose-200 hover:border-rose-300 drop-shadow-[0_0_7px_rgba(251,113,133,0.5)]',
    label: 'Offline',
  };
}

function resizeImageToDataUrl(file: File, maxSize = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}



const US_STATE_NAMES = [
  'alabama',
  'alaska',
  'arizona',
  'arkansas',
  'california',
  'colorado',
  'connecticut',
  'delaware',
  'florida',
  'georgia',
  'hawaii',
  'idaho',
  'illinois',
  'indiana',
  'iowa',
  'kansas',
  'kentucky',
  'louisiana',
  'maine',
  'maryland',
  'massachusetts',
  'michigan',
  'minnesota',
  'mississippi',
  'missouri',
  'montana',
  'nebraska',
  'nevada',
  'new hampshire',
  'new jersey',
  'new mexico',
  'new york',
  'north carolina',
  'north dakota',
  'ohio',
  'oklahoma',
  'oregon',
  'pennsylvania',
  'rhode island',
  'south carolina',
  'south dakota',
  'tennessee',
  'texas',
  'utah',
  'vermont',
  'virginia',
  'washington',
  'west virginia',
  'wisconsin',
  'wyoming',
  'district of columbia',
  'washington dc',
  'washington d c',
];

const US_STATE_ABBR_LIST = [
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA',
  'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD',
  'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ',
  'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC',
  'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
  'DC',
];

const US_STATE_ABBREVIATIONS = new Set(US_STATE_ABBR_LIST.map((c) => c.toLowerCase()));
const US_STATE_PAREN_REGEX = new RegExp(`\\(\\s*(${US_STATE_ABBR_LIST.join('|')})\\s*\\)`, 'i');
const US_STATE_TRAILING_UPPER_REGEX = new RegExp(`(?:^|[\\s,])${`(${US_STATE_ABBR_LIST.join('|')})`}\\b`);

function isValidUsState(rawCell: string): boolean {
  if (!rawCell) return false;
  const trimmed = rawCell.trim();
  if (!trimmed) return false;

  const lower = trimmed
    .toLowerCase()
    .replace(/[.,()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!lower || lower === 'state' || lower === 'states' || lower === 'us state' || lower === 'us states') {
    return false;
  }

  // Match parenthesized US State abbreviations like "(CA)", "Los Angeles (CA)", "(NY)", "(TX)"
  if (US_STATE_PAREN_REGEX.test(trimmed)) return true;

  // Match standalone 2-letter US State codes like "CA", "NY", "TX", "FL", "PA"
  if (US_STATE_ABBREVIATIONS.has(lower)) return true;

  // Match uppercase trailing state codes like "Miami, FL" or "Austin TX"
  if (US_STATE_TRAILING_UPPER_REGEX.test(trimmed)) return true;

  // Match full US State names anywhere in the cell
  if (US_STATE_NAMES.includes(lower)) return true;
  for (const name of US_STATE_NAMES) {
    const escaped = name.replace(/\s+/g, '\\s+');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(lower)) {
      return true;
    }
  }
  return false;
}

const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

function normalizeBengaliDigits(text: string): string {
  return text.replace(/[০-৯]/g, (ch) => String(BENGALI_DIGITS.indexOf(ch)));
}

function cleanCsvCell(raw: string): string {
  if (!raw) return '';
  return normalizeBengaliDigits(raw.normalize('NFC'))
    .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, ' ')
    .replace(/["']/g, '')
    // Merge thousands-grouped numbers like "1,057" -> "1057" before stripping remaining commas
    .replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1')
    .replace(/,/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseDelimitedRows(rawText: string): string[][] {
  const cleanInput = rawText.replace(/^\uFEFF/, '');
  if (!cleanInput.trim()) return [];

  if (cleanInput.includes('\t') && !cleanInput.includes(',')) {
    return cleanInput
      .split(/\r?\n/)
      .map((line) => line.split('\t').map(cleanCsvCell))
      .filter((row) => row.some(Boolean));
  }

  // RFC-4180 CSV parser preserving exact column positions and collapsing quoted multi-line cells
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < cleanInput.length; i++) {
    const ch = cleanInput[i];
    if (ch === '"') {
      if (inQuotes && cleanInput[i + 1] === '"') {
        currentCell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      currentRow.push(cleanCsvCell(currentCell));
      currentCell = '';
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && cleanInput[i + 1] === '\n') {
        i++;
      }
      currentRow.push(cleanCsvCell(currentCell));
      if (currentRow.some(Boolean)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else if ((ch === '\n' || ch === '\r') && inQuotes) {
      currentCell += ' ';
    } else {
      currentCell += ch;
    }
  }

  currentRow.push(cleanCsvCell(currentCell));
  if (currentRow.some(Boolean)) {
    rows.push(currentRow);
  }

  return rows;
}

function normalizeStatusCell(cell: string): string {
  return cell
    .replace(/['"✓✔]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function isStateHeaderCell(cell: string): boolean {
  const lower = normalizeStatusCell(cell);
  return /^(?:us\s*)?states?$/.test(lower);
}

function isTPostHeaderCell(cell: string): boolean {
  const lower = normalizeStatusCell(cell);
  return /^(?:t\.?\s*posts?|total\s*posts?|মোট\s*পোস্ট)$/iu.test(lower);
}

function isIgnoredHeaderRow(row: string[]): boolean {
  for (const cell of row) {
    const trimmed = cell.trim();
    if (!trimmed) continue;
    const norm = normalizeStatusCell(trimmed);

    if (
      (/(?:^|\b)states(?:\b|$)/i.test(norm) && !/united\s+states/i.test(norm)) ||
      norm.includes('post status') ||
      norm.includes('id status') ||
      norm.includes('grand total') ||
      /মোট\s*id/iu.test(norm)
    ) {
      return true;
    }
  }
  return false;
}

function detectTableSplitIndex(rows: string[][]): number {
  let maxCols = 0;
  for (const row of rows) {
    if (row.length > maxCols) maxCols = row.length;

    const stateCols: number[] = [];
    for (let i = 0; i < row.length; i++) {
      if (isStateHeaderCell(row[i])) stateCols.push(i);
    }
    if (stateCols.length >= 2) {
      const first = stateCols[0];
      const second = stateCols[1];
      for (let k = first + 2; k <= second - 2; k++) {
        if (!row[k]) return k;
      }
    }
  }

  for (const row of rows) {
    for (let i = 12; i < row.length; i++) {
      if (isStateHeaderCell(row[i])) return 11;
    }
  }

  // Left table: columns 0-10 (K = 10); Col 11 separator; Right table: columns 12-22 (W = 22)
  return maxCols > 11 ? 11 : -1;
}

interface CellStatusClassification {
  isLive: boolean;
  isWarmup: boolean;
  isDead: boolean;
  isDlSubmit: boolean;
}

function classifyCellStatus(cell: string): CellStatusClassification {
  const norm = normalizeStatusCell(cell);
  if (!norm) {
    return { isLive: false, isWarmup: false, isDead: false, isDlSubmit: false };
  }

  if (norm.includes('no post live id') || norm === 'new id') {
    return { isLive: false, isWarmup: true, isDead: false, isDlSubmit: false };
  }
  if (norm.includes('post live id') || norm === 'live id') {
    return { isLive: true, isWarmup: false, isDead: false, isDlSubmit: false };
  }
  if (norm.includes('disable') || norm.includes('video selfie')) {
    return { isLive: false, isWarmup: false, isDead: true, isDlSubmit: false };
  }
  if (norm.includes('dl submit')) {
    return { isLive: false, isWarmup: false, isDead: false, isDlSubmit: true };
  }

  return { isLive: false, isWarmup: false, isDead: false, isDlSubmit: false };
}

function isSliceValidDataRow(cells: string[]): boolean {
  for (let i = 0; i < cells.length; i++) {
    const val = (cells[i] ?? '').trim();
    if (!val) continue;
    const status = classifyCellStatus(val);
    if (status.isLive || status.isWarmup || status.isDead || status.isDlSubmit) {
      return true;
    }
    if (isValidUsState(val)) {
      return true;
    }
    if (/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(val)) {
      return true;
    }
    if (i > 0 && /^\d{6,}$/.test(val)) {
      return true;
    }
  }
  return false;
}

function parseNumericPostCount(cell: string): number {
  const trimmed = (cell ?? '').replace(/['"✓✔]/g, '').trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) return 0;
  return Math.max(0, parseInt(trimmed, 10));
}

function analyzeSheetRowsOverall(rows: string[][]): {
  totalValidRows: number;
  liveCount: number;
  warmupCount: number;
  dlSubmittedCount: number;
  deadCount: number;
  marketplacePostsSum: number;
} | null {
  const splitIdx = detectTableSplitIndex(rows);

  // Default T. Post columns: K (index 10) and W (index 22), or detected dynamically from T. Post headers
  let leftTPostCol = splitIdx === -1 ? -1 : 10;
  let rightTPostCol = splitIdx === -1 ? -1 : 22;

  let liveCount = 0;
  let warmupCount = 0;
  let dlSubmittedCount = 0;
  let deadCount = 0;
  let marketplacePostsSum = 0;

  for (const row of rows) {
    if (!row.some(Boolean)) continue;

    // Detect T. Post header columns before ignoring header rows
    for (let i = 0; i < row.length; i++) {
      if (isTPostHeaderCell(row[i])) {
        if (splitIdx === -1 || i < splitIdx) {
          leftTPostCol = i;
        } else if (i > splitIdx) {
          rightTPostCol = i;
        }
      }
    }

    // Ignore all header / summary rows ("States", "Post Status", "ID Status", "Grand Total", "মোট ID")
    if (isIgnoredHeaderRow(row)) {
      continue;
    }

    // Scan every cell in the row for normalized status phrases
    for (const cell of row) {
      const status = classifyCellStatus(cell);
      if (status.isWarmup) {
        warmupCount += 1;
      } else if (status.isLive) {
        liveCount += 1;
      } else if (status.isDead) {
        deadCount += 1;
      } else if (status.isDlSubmit) {
        dlSubmittedCount += 1;
      }
    }

    // Sum T. Post columns (cols K & W, indices 10 & 22) for valid data rows only
    if (splitIdx === -1) {
      if (leftTPostCol >= 0 && leftTPostCol < row.length && isSliceValidDataRow(row)) {
        marketplacePostsSum += parseNumericPostCount(row[leftTPostCol] ?? '');
      }
    } else {
      const leftSlice = row.slice(0, splitIdx);
      if (leftTPostCol >= 0 && leftTPostCol < splitIdx && isSliceValidDataRow(leftSlice)) {
        marketplacePostsSum += parseNumericPostCount(row[leftTPostCol] ?? '');
      }

      const rightSlice = row.length > splitIdx + 1 ? row.slice(splitIdx + 1) : [];
      if (rightTPostCol > splitIdx && rightTPostCol < row.length && isSliceValidDataRow(rightSlice)) {
        marketplacePostsSum += parseNumericPostCount(row[rightTPostCol] ?? '');
      }
    }
  }

  const totalValidRows = liveCount + warmupCount + deadCount;
  if (totalValidRows === 0) {
    return null;
  }

  return {
    totalValidRows,
    liveCount,
    warmupCount,
    dlSubmittedCount,
    deadCount,
    marketplacePostsSum,
  };
}

function parseSheetTextToUpdates(rawText: string): {
  metricsPartial: Partial<DailyReportMetrics> | null;
  deadCount: number | null;
  summary: string;
} {
  const rows = parseDelimitedRows(rawText);

  if (rows.length === 0) {
    return {
      metricsPartial: null,
      deadCount: null,
      summary: 'No rows found to parse in CSV.',
    };
  }

  const analysis = analyzeSheetRowsOverall(rows);
  if (!analysis) {
    return {
      metricsPartial: null,
      deadCount: null,
      summary:
        'No matching ID status cells found ("Post Live ID", "Live ID", "No Post Live ID", "New ID", "Disable", "Video Selfie"). Check your CSV data.',
    };
  }

  const metricsPartial: Partial<DailyReportMetrics> = {
    totalId: analysis.totalValidRows,
    usaId: analysis.totalValidRows,
    liveId: analysis.liveCount,
    warmupId: analysis.warmupCount,
    dlSubmitted: analysis.dlSubmittedCount,
    marketplacePosts: analysis.marketplacePostsSum,
  };

  return {
    metricsPartial,
    deadCount: analysis.deadCount,
    summary: `Synced ${analysis.totalValidRows} Total IDs (${analysis.liveCount} Live · ${analysis.warmupCount} Warmup · ${analysis.deadCount} Disabled · ${analysis.dlSubmittedCount} DL · ${analysis.marketplacePostsSum} Posts).`,
  };
}

const MONTH_NAME_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function formatReportDateToDdMmYyyy(dateStr: string): string | null {
  const trimmed = normalizeBengaliDigits(dateStr).trim();
  if (!trimmed) return null;

  // Match DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    return `${dmyMatch[1].padStart(2, '0')}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[3]}`;
  }

  // Match YYYY-MM-DD
  const ymdMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (ymdMatch) {
    return `${ymdMatch[3].padStart(2, '0')}-${ymdMatch[2].padStart(2, '0')}-${ymdMatch[1]}`;
  }

  // Match "10 December 2026" or "9 Dec 2026"
  const textDmyMatch = trimmed.match(/^(\d{1,2})\s+([a-zA-Z]+),?\s+(\d{4})$/);
  if (textDmyMatch) {
    const monthNum = MONTH_NAME_MAP[textDmyMatch[2].toLowerCase()];
    if (monthNum) {
      return `${textDmyMatch[1].padStart(2, '0')}-${String(monthNum).padStart(2, '0')}-${textDmyMatch[3]}`;
    }
  }

  // Match "December 10, 2026"
  const textMdyMatch = trimmed.match(/^([a-zA-Z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (textMdyMatch) {
    const monthNum = MONTH_NAME_MAP[textMdyMatch[1].toLowerCase()];
    if (monthNum) {
      return `${textMdyMatch[2].padStart(2, '0')}-${String(monthNum).padStart(2, '0')}-${textMdyMatch[3]}`;
    }
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const dd = String(parsed.getDate()).padStart(2, '0');
    const mm = String(parsed.getMonth() + 1).padStart(2, '0');
    const yyyy = String(parsed.getFullYear());
    return `${dd}-${mm}-${yyyy}`;
  }

  return null;
}

function parseDailyPostReportTab(
  rawText: string,
  targetReportDateStr: string
): {
  postCount: number;
  matchedDate: string;
  usedFallbackLatest: boolean;
} | null {
  const rows = parseDelimitedRows(rawText);
  if (rows.length === 0) return null;

  const dateBlocks: { date: string; count: number }[] = [];
  let activeBlock: { date: string; count: number } | null = null;

  for (const row of rows) {
    const colA = (row[0] ?? '').replace(/['"✓✔]/g, '').trim();
    const colC = (row[2] ?? '').replace(/['"✓✔]/g, '').trim();

    // Detect DD-MM-YYYY date section header in Column A
    const dateMatch = colA.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{4})\b/);
    if (dateMatch && !/zillow\.com/i.test(colC)) {
      const normalizedDate = `${dateMatch[1].padStart(2, '0')}-${dateMatch[2].padStart(2, '0')}-${dateMatch[3]}`;
      const existingIdx = dateBlocks.findIndex((b) => b.date === normalizedDate);
      if (existingIdx !== -1) {
        activeBlock = dateBlocks[existingIdx];
      } else {
        activeBlock = { date: normalizedDate, count: 0 };
        dateBlocks.push(activeBlock);
      }
      continue;
    }

    if (!activeBlock) continue;

    // Skip obvious sub-header rows inside a date block
    const colALower = colA.toLowerCase();
    if (/^(?:id|sl|no|date|total|link|url|post|serial)$/i.test(colALower)) {
      continue;
    }

    // Count rows belonging to this date: ID number in Column A + Zillow URL in Column C
    const hasIdInColA = /\d/.test(colA);
    const hasZillowInColC = /zillow\.com/i.test(colC) || (/zillow/i.test(colC) && /\//.test(colC));
    const hasHttpUrlInColC = /^https?:\/\//i.test(colC);

    if ((hasIdInColA && (hasZillowInColC || hasHttpUrlInColC)) || hasZillowInColC) {
      activeBlock.count += 1;
    }
  }

  if (dateBlocks.length === 0) {
    return null;
  }

  const targetDdMmYyyy = formatReportDateToDdMmYyyy(targetReportDateStr);
  if (targetDdMmYyyy) {
    const exactBlock = dateBlocks.find((b) => b.date === targetDdMmYyyy);
    if (exactBlock) {
      return {
        postCount: exactBlock.count,
        matchedDate: exactBlock.date,
        usedFallbackLatest: false,
      };
    }
  }

  // Default to the latest / bottom-most date block in the sheet if selected date isn't found yet
  const latestBlock = dateBlocks[dateBlocks.length - 1];
  return {
    postCount: latestBlock.count,
    matchedDate: latestBlock.date,
    usedFallbackLatest: true,
  };
}

function normalizeGoogleSheetCsvUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const pubMatch = trimmed.match(
    /docs\.google\.com\/spreadsheets\/d\/e\/([a-zA-Z0-9-_]+)\/pub(?:html)?/
  );
  if (pubMatch) {
    const gidMatch = trimmed.match(/gid=(\d+)/);
    const gidParam = gidMatch ? `&gid=${gidMatch[1]}&single=true` : '';
    return `https://docs.google.com/spreadsheets/d/e/${pubMatch[1]}/pub?output=csv${gidParam}`;
  }

  const sheetMatch = trimmed.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (sheetMatch && !trimmed.includes('output=csv') && !trimmed.includes('format=csv')) {
    const gidMatch = trimmed.match(/gid=(\d+)/);
    const gidParam = gidMatch ? `&gid=${gidMatch[1]}` : '';
    return `https://docs.google.com/spreadsheets/d/${sheetMatch[1]}/export?format=csv${gidParam}`;
  }

  return trimmed;
}

/** Thin Glowing Robotic HUD Circuit Line Divider for Section Headers */
function HudCircuitLine({ accent = 'cyan' }: { accent?: 'cyan' | 'gold' }) {
  const nodeColor = accent === 'gold' ? '#ffd700' : '#00f3ff';
  return (
    <div className="relative w-full h-3 overflow-hidden pointer-events-none select-none" aria-hidden="true">
      <svg
        viewBox="0 0 420 12"
        preserveAspectRatio="none"
        className="w-full h-full"
        style={{ filter: 'drop-shadow(0 0 5px rgba(0, 243, 255, 0.7))' }}
      >
        {/* Left crosshair tick + circuit trace */}
        <line x1="0" y1="6" x2="10" y2="6" stroke="#00f3ff" strokeWidth="1.2" />
        <line x1="5" y1="2" x2="5" y2="10" stroke="#00f3ff" strokeWidth="1" />
        <polyline
          points="14,6 135,6 143,10 295,10 301,6 412,6"
          fill="none"
          stroke="rgba(0, 243, 255, 0.65)"
          strokeWidth="1"
        />
        {/* Electric-blue secondary echo trace */}
        <line
          x1="150"
          y1="6"
          x2="288"
          y2="6"
          stroke="rgba(56, 189, 248, 0.32)"
          strokeWidth="0.8"
          strokeDasharray="4 4"
        />
        {/* Precision circuit nodes */}
        <circle cx="14" cy="6" r="1.8" fill={nodeColor} />
        <circle cx="301" cy="6" r="1.5" fill="#ffd700" />
        <rect x="413" y="4.5" width="3" height="3" fill="#00f3ff" />
      </svg>
    </div>
  );
}

/** Unified Overall Fleet Summary Bar */
function FleetSummaryBar({
  label,
  count,
  total,
  pct,
  colorClass,
  barGradient,
  borderClass,
}: {
  label: string;
  count: number;
  total: number;
  pct: number;
  colorClass: string;
  barGradient: string;
  borderClass: string;
}) {
  const clampedPct = Math.min(100, Math.max(0, pct));

  return (
    <div className="cosmic-capsule py-2 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-100 truncate">{label}</span>
        <span className={`font-mono text-xs font-bold tabular-nums shrink-0 ${colorClass}`}>
          {count}/{total} ({clampedPct}%)
        </span>
      </div>

      <div
        className={`w-full h-2 rounded-full bg-transparent border overflow-hidden ${borderClass}`}
        role="progressbar"
        aria-label={label}
        aria-valuenow={clampedPct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={`h-full rounded-full bg-gradient-to-r transition-all duration-300 hud-progress-glow ${barGradient}`}
          style={{ width: `${clampedPct}%` }}
        />
      </div>
    </div>
  );
}

function CompactMetricInput({
  id,
  label,
  value,
  onChange,
  className = '',
}: {
  id: string;
  label: string;
  value: number;
  onChange: (val: number) => void;
  className?: string;
}) {
  return (
    <div className={`cosmic-input px-1 py-2 flex flex-col justify-between gap-1.5 ${className}`}>
      <label
        htmlFor={id}
        className="text-[11px] font-medium text-cyan-200/85 select-none cursor-pointer truncate"
      >
        {label}
      </label>
      <div className="flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={() => onChange(Math.max(0, value - 1))}
          aria-label={`Decrease ${label}`}
          className="w-6 h-6 flex items-center justify-center rounded-md bg-transparent border border-cyan-400/40 text-slate-100 hover:border-cyan-300 active:scale-95 transition-all cursor-pointer shrink-0"
        >
          <Minus className="w-3 h-3" />
        </button>
        <input
          id={id}
          type="number"
          min={0}
          value={value}
          onChange={(e) => {
            const parsed = parseInt(e.target.value, 10);
            onChange(Number.isNaN(parsed) ? 0 : Math.max(0, parsed));
          }}
          className="w-full min-w-0 text-center font-mono text-sm font-bold tabular-nums bg-transparent text-white focus:outline-none"
        />
        <button
          type="button"
          onClick={() => onChange(value + 1)}
          aria-label={`Increase ${label}`}
          className="w-6 h-6 flex items-center justify-center rounded-md bg-transparent border border-cyan-400/40 text-slate-100 hover:border-cyan-300 active:scale-95 transition-all cursor-pointer shrink-0"
        >
          <Plus className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}

export default function App() {
  const [profilePhoto, setProfilePhoto] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.profilePhoto) ?? '';
    } catch {
      return '';
    }
  });

  const [execStatus, setExecStatus] = useState<ExecutiveStatus>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.execStatus) as ExecutiveStatus | null;
      if (saved === 'Active' || saved === 'On Break' || saved === 'Offline') return saved;
    } catch {
      // ignore
    }
    return 'Active';
  });

  const [metrics, setMetrics] = useState<DailyReportMetrics>(() =>
    safeReadJson<DailyReportMetrics>(STORAGE_KEYS.metrics, getDefaultMetrics())
  );
  const [stickyNotes, setStickyNotes] = useState<StickyNoteItem[]>(() => readInitialStickyNotes());
  const [newNoteText, setNewNoteText] = useState('');

  const [nowEst, setNowEst] = useState<{ time: string; zone: string }>({
    time: '',
    zone: 'EST',
  });
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const [sheetDeadId, setSheetDeadId] = useState<number | null>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.sheetDeadId);
      if (raw !== null) {
        const parsed = Number(raw);
        if (!Number.isNaN(parsed) && parsed >= 0) return parsed;
      }
    } catch {
      // ignore
    }
    return null;
  });

  // Google Sheet Sync Modal States
  const [sheetModalOpen, setSheetModalOpen] = useState(false);
  const [sheetUrl, setSheetUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.sheetUrl) ?? '';
    } catch {
      return '';
    }
  });
  const [dailyPostSheetUrl, setDailyPostSheetUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.dailyPostSheetUrl) ?? '';
    } catch {
      return '';
    }
  });
  const [sheetPasteText, setSheetPasteText] = useState<string>(
    'SL,Email/ID,Password,Cookies,2FA,States,ID Status,Post Status,Note,Link,T. Post\n1,10008492011,,,,Los Angeles (CA),Post Live ID,Active,,,4\n2,10008492012,,,,Dallas (TX),No Post Live ID,Warmup,,,0\n3,10008492013,,,,Miami (FL),Disable,ID Gone,,,0'
  );
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );
  const [lastSyncTime, setLastSyncTime] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.lastSync) ?? '';
    } catch {
      return '';
    }
  });
  const [rowCopied, setRowCopied] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const triggerToast = (title: string, subtitle?: string) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), title, subtitle });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3000);
  };

  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  useEffect(() => {
    try {
      if (profilePhoto) localStorage.setItem(STORAGE_KEYS.profilePhoto, profilePhoto);
      else localStorage.removeItem(STORAGE_KEYS.profilePhoto);
    } catch {
      // ignore
    }
  }, [profilePhoto]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.execStatus, execStatus);
    } catch {
      // ignore
    }
  }, [execStatus]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.metrics, JSON.stringify(metrics));
    } catch {
      // ignore
    }
  }, [metrics]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.stickyNotes, JSON.stringify(stickyNotes));
    } catch {
      // ignore
    }
  }, [stickyNotes]);

  useEffect(() => {
    try {
      if (sheetDeadId === null) localStorage.removeItem(STORAGE_KEYS.sheetDeadId);
      else localStorage.setItem(STORAGE_KEYS.sheetDeadId, String(sheetDeadId));
    } catch {
      // ignore
    }
  }, [sheetDeadId]);

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      const timeStr = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      }).format(now);

      const zoneParts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York',
        timeZoneName: 'short',
      }).formatToParts(now);
      const zoneName = zoneParts.find((p) => p.type === 'timeZoneName')?.value || 'EST';

      setNowEst({ time: timeStr, zone: zoneName });
    };

    updateClock();
    const interval = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handlePhotoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const resized = await resizeImageToDataUrl(file, 256);
      setProfilePhoto(resized);
      triggerToast('Profile Photo Saved', 'Auto-saved to browser localStorage');
    } catch {
      triggerToast('Upload Failed', 'Please choose a valid image file');
    } finally {
      event.target.value = '';
    }
  };

  const handleCycleStatus = () => {
    const nextMap: Record<ExecutiveStatus, ExecutiveStatus> = {
      Active: 'On Break',
      'On Break': 'Offline',
      Offline: 'Active',
    };
    const next = nextMap[execStatus];
    setExecStatus(next);
    triggerToast('Status Switched', `Current status: ${next}`);
  };

  const livePercentage = useMemo(() => {
    if (metrics.totalId <= 0) return 0;
    return Math.min(100, Math.max(0, Math.round((metrics.liveId / metrics.totalId) * 100)));
  }, [metrics.liveId, metrics.totalId]);

  const deadRestrictedIds = useMemo(() => {
    if (sheetDeadId !== null) return sheetDeadId;
    return Math.max(0, metrics.totalId - (metrics.liveId + metrics.warmupId));
  }, [sheetDeadId, metrics.totalId, metrics.liveId, metrics.warmupId]);

  const warmupPercentage = useMemo(() => {
    if (metrics.totalId <= 0) return 0;
    return Math.min(100, Math.max(0, Math.round((metrics.warmupId / metrics.totalId) * 100)));
  }, [metrics.warmupId, metrics.totalId]);

  const deadPercentage = useMemo(() => {
    if (metrics.totalId <= 0) return 0;
    return Math.min(100, Math.max(0, Math.round((deadRestrictedIds / metrics.totalId) * 100)));
  }, [deadRestrictedIds, metrics.totalId]);

  const avgPostsPerLiveId = useMemo(() => {
    if (metrics.liveId <= 0) return '0.00';
    return (metrics.marketplacePosts / metrics.liveId).toFixed(2);
  }, [metrics.marketplacePosts, metrics.liveId]);

  const conditionMeta = useMemo(() => getConditionMeta(livePercentage), [livePercentage]);
  const ConditionIcon = conditionMeta.icon;
  const statusMeta = useMemo(() => getStatusMeta(execStatus), [execStatus]);

  // Orbital Center Ring Math
  const orbitalRadius = 86;
  const orbitalCircumference = 2 * Math.PI * orbitalRadius;
  const orbitalDashOffset = orbitalCircumference * (1 - livePercentage / 100);

  // EXACT Plain-Text Report Format (no extra markdown)
  const formattedReport = useMemo(() => {
    return [
      `Date: ${metrics.date}`,
      `Name: ${metrics.name}`,
      `1. Total ID: ${metrics.totalId}`,
      `2. USA ID: ${metrics.usaId}`,
      `3. BD ID: ${metrics.bdId}`,
      `4. Warmup ID: ${metrics.warmupId}`,
      `5. DL Submitted: ${metrics.dlSubmitted}`,
      `6. DL Successful: ${metrics.dlSuccessful}`,
      `7. Live ID: ${metrics.liveId}`,
      `8. Marketplace Posts: ${metrics.marketplacePosts}`,
      `9. Leads Generated: ${metrics.leadsGenerated}`,
    ].join('\n');
  }, [metrics]);

  const whatsappDesktopUrl = useMemo(() => {
    return `whatsapp://send?text=${encodeURIComponent(formattedReport)}`;
  }, [formattedReport]);

  const updateMetric = <K extends keyof DailyReportMetrics>(
    field: K,
    value: DailyReportMetrics[K]
  ) => {
    if (field === 'totalId' || field === 'liveId' || field === 'warmupId') {
      setSheetDeadId(null);
    }
    setMetrics((prev) => ({ ...prev, [field]: value }));
  };

  const copyPlainReportToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(formattedReport);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = formattedReport;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
  };

  const handleCopyReport = async () => {
    await copyPlainReportToClipboard();
    setCopied(true);
    triggerToast('Copied!', 'Plain-text office report copied to clipboard');
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleWhatsAppSend = async () => {
    await copyPlainReportToClipboard();
    triggerToast('Copied & Launching WhatsApp', 'Desktop WhatsApp opened with pre-filled report');
  };

  const handleOpenSheetSync = () => {
    setSyncFeedback(null);
    setSheetModalOpen(true);
  };

  const handleResetDefaults = () => {
    setSheetDeadId(null);
    setMetrics(getDefaultMetrics());
    triggerToast('Metrics Reset', 'Restored default daily office values');
  };

  const handleAddStickyNote = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = newNoteText.trim();
    if (!trimmed) return;
    const timestamp = new Date().toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const nextNote: StickyNoteItem = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: trimmed,
      createdAt: timestamp,
    };
    setStickyNotes((prev) => [nextNote, ...prev]);
    setNewNoteText('');
  };

  const handleDeleteStickyNote = (id: string) => {
    setStickyNotes((prev) => prev.filter((item) => item.id !== id));
  };

  const fetchCsvTextFromUrl = async (rawUrl: string, tabLabel: string): Promise<string> => {
    const fetchUrl = normalizeGoogleSheetCsvUrl(rawUrl);
    const cacheBustedUrl = `${fetchUrl}${fetchUrl.includes('?') ? '&' : '?'}_ts=${Date.now()}`;
    const response = await fetch(cacheBustedUrl);
    if (!response.ok) {
      throw new Error(`${tabLabel}: HTTP ${response.status} — Ensure the sheet is published to web as CSV.`);
    }
    const csvText = await response.text();
    const trimmedPreview = csvText.trim().slice(0, 200).toLowerCase();
    if (trimmedPreview.startsWith('<!doctype') || trimmedPreview.startsWith('<html')) {
      throw new Error(
        `${tabLabel}: Received an HTML webpage instead of CSV. Use "File → Share → Publish to web → Comma-separated values (.csv)".`
      );
    }
    return csvText;
  };

  const handleFetchGoogleSheet = async () => {
    const trimmedFleetUrl = sheetUrl.trim();
    const trimmedDailyUrl = dailyPostSheetUrl.trim();

    if (!trimmedFleetUrl && !trimmedDailyUrl) {
      setSyncFeedback({
        type: 'error',
        message: 'Enter at least one published Google Sheet CSV URL or paste rows below.',
      });
      return;
    }

    setSyncLoading(true);
    setSyncFeedback(null);
    try {
      localStorage.setItem(STORAGE_KEYS.sheetUrl, trimmedFleetUrl);
      localStorage.setItem(STORAGE_KEYS.dailyPostSheetUrl, trimmedDailyUrl);
    } catch {
      // ignore
    }

    try {
      let nextMetricsPartial: Partial<DailyReportMetrics> = {};
      let nextDeadCount: number | null = null;
      const summaryParts: string[] = [];

      // 1. Parse Tab 1 ("FB ID 2" - Overall ID Fleet) if provided
      if (trimmedFleetUrl) {
        const fleetCsv = await fetchCsvTextFromUrl(trimmedFleetUrl, 'Overall Fleet Tab');
        const fleetResult = parseSheetTextToUpdates(fleetCsv);
        if (!fleetResult.metricsPartial) {
          throw new Error(fleetResult.summary);
        }
        nextMetricsPartial = { ...fleetResult.metricsPartial };
        nextDeadCount = fleetResult.deadCount;
        summaryParts.push(
          `${fleetResult.metricsPartial.totalId} Total IDs (${fleetResult.metricsPartial.liveId} Live · ${fleetResult.metricsPartial.warmupId} Warmup · ${fleetResult.deadCount ?? 0} Disabled · ${fleetResult.metricsPartial.dlSubmitted} DL)`
        );
      }

      // 2. Parse Tab 2 ("Daily Post report" - Date-Wise Today's Posts) if provided
      if (trimmedDailyUrl) {
        const dailyCsv = await fetchCsvTextFromUrl(trimmedDailyUrl, 'Daily Post Report Tab');
        const dailyResult = parseDailyPostReportTab(dailyCsv, metrics.date);
        if (!dailyResult) {
          throw new Error(
            'Daily Post Report Tab: No DD-MM-YYYY date blocks or Zillow post rows found in Column A / C.'
          );
        }
        nextMetricsPartial.marketplacePosts = dailyResult.postCount;
        const dateNote = dailyResult.usedFallbackLatest
          ? `${dailyResult.matchedDate} latest`
          : dailyResult.matchedDate;
        summaryParts.push(`Daily Posts (${dateNote}): ${dailyResult.postCount}`);
      } else if (nextMetricsPartial.marketplacePosts !== undefined) {
        summaryParts.push(`${nextMetricsPartial.marketplacePosts} Posts`);
      }

      if (nextDeadCount !== null) setSheetDeadId(nextDeadCount);
      setMetrics((prev) => ({ ...prev, ...nextMetricsPartial }));

      const timestamp = new Date().toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
      });
      setLastSyncTime(timestamp);
      try {
        localStorage.setItem(STORAGE_KEYS.lastSync, timestamp);
      } catch {
        // ignore
      }

      const combinedSummary = `Synced ${summaryParts.join(' · ')}.`;
      setSyncFeedback({ type: 'success', message: combinedSummary });
      triggerToast('Google Sheet Synced', combinedSummary);
    } catch (err) {
      setSyncFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? `${err.message} (Tip: Publish to web as CSV or paste rows below.)`
            : 'Failed to fetch Google Sheet CSV.',
      });
    } finally {
      setSyncLoading(false);
    }
  };

  const handleApplyPastedRows = () => {
    const result = parseSheetTextToUpdates(sheetPasteText);
    if (!result.metricsPartial) {
      const dailyResult = parseDailyPostReportTab(sheetPasteText, metrics.date);
      if (dailyResult) {
        setMetrics((prev) => ({ ...prev, marketplacePosts: dailyResult.postCount }));
        const timestamp = new Date().toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
        });
        setLastSyncTime(timestamp);
        try {
          localStorage.setItem(STORAGE_KEYS.lastSync, timestamp);
        } catch {
          // ignore
        }
        const dateNote = dailyResult.usedFallbackLatest
          ? `${dailyResult.matchedDate} latest`
          : dailyResult.matchedDate;
        const msg = `Synced Daily Posts (${dateNote}): ${dailyResult.postCount} Marketplace Posts.`;
        setSyncFeedback({ type: 'success', message: msg });
        triggerToast('Daily Posts Synced', msg);
        return;
      }

      setSyncFeedback({ type: 'error', message: result.summary });
      return;
    }
    if (result.deadCount !== null) setSheetDeadId(result.deadCount);
    setMetrics((prev) => ({ ...prev, ...result.metricsPartial }));
    const timestamp = new Date().toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });
    setLastSyncTime(timestamp);
    try {
      localStorage.setItem(STORAGE_KEYS.lastSync, timestamp);
    } catch {
      // ignore
    }
    setSyncFeedback({ type: 'success', message: result.summary });
    triggerToast('Google Sheet Synced', result.summary);
  };

  const handleCopySheetRow = async () => {
    const tsvRow = [
      metrics.date,
      metrics.name,
      metrics.totalId,
      metrics.usaId,
      metrics.bdId,
      metrics.warmupId,
      metrics.dlSubmitted,
      metrics.dlSuccessful,
      metrics.liveId,
      metrics.marketplacePosts,
      metrics.leadsGenerated,
    ].join('\t');

    try {
      await navigator.clipboard.writeText(tsvRow);
      setRowCopied(true);
      triggerToast('Sheet Row Copied', 'Tab-separated row ready for Google Sheets');
      window.setTimeout(() => setRowCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const displayName = metrics.name.trim() || 'Rahim';
  const initials = displayName.slice(0, 1).toUpperCase();

  return (
    <div className="relative min-h-screen text-slate-100 pb-10">
      {/* 1. Animated Starry Night & Shooting Stars Canvas Background */}
      <StarryNightCanvas />

      {/* 2. Top Navigation Bar */}
      <div className="sticky top-0 z-30 pt-3.5 px-4 sm:px-6 lg:px-8">
        <header className="max-w-[1400px] mx-auto cosmic-panel px-2 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-4">
          {/* Left: Logo badge "M" and title */}
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-xl bg-transparent border border-[#00f3ff]/75 text-[#00f3ff] neon-cyan-glow flex items-center justify-center font-bold text-base shrink-0 drop-shadow-[0_0_8px_rgba(0,243,255,0.65)]"
              aria-hidden="true"
            >
              M
            </div>
            <h1 className="text-sm sm:text-base font-bold tracking-[0.08em] text-white neon-cyan-glow truncate">
              METABRIZ // LEAD GENERATION WORKSPACE
            </h1>
          </div>

          {/* Right: Live pulsing neon dot + US EST clock, and luminous Sync Google Sheet button */}
          <div className="flex items-center gap-4 shrink-0">
            <div
              className="cosmic-capsule py-1.5 flex items-center gap-2.5 whitespace-nowrap shrink-0"
              aria-label="Live US EST Digital Clock"
            >
              <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#00f3ff] opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.95)]" />
              </span>
              <Clock className="w-3.5 h-3.5 text-[#00f3ff] drop-shadow-[0_0_6px_rgba(0,243,255,0.85)] shrink-0" />
              <span className="font-mono text-xs sm:text-sm font-semibold tabular-nums text-white neon-cyan-glow">
                {nowEst.time || '--:--:-- --'}
              </span>
              <span className="font-mono text-[11px] font-medium text-[#ffd700] neon-gold-glow">
                US {nowEst.zone}
              </span>
            </div>

            <button
              type="button"
              onClick={handleOpenSheetSync}
              className="hud-action-cyan inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold border whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00f3ff]"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0 text-[#00f3ff]" />
              <span>Sync Google Sheet</span>
            </button>
          </div>
        </header>
      </div>

      {/* Main Workspace Container */}
      <main className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-8">
        {/* 3. Hero Section - "RAHIM'S FB DATA PROFILE" */}
        <section
          aria-labelledby="orbital-core-heading"
          className="cosmic-panel p-2 sm:p-4 space-y-6"
        >
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span
                  className="inline-block w-2 h-2 rotate-45 border border-[#00f3ff] bg-[#ffd700]/80 drop-shadow-[0_0_6px_rgba(255,215,0,0.9)]"
                  aria-hidden="true"
                />
                <h2
                  id="orbital-core-heading"
                  className="font-mono text-base sm:text-xl font-bold tracking-[0.2em] uppercase golden-cyan-shimmer"
                >
                  RAHIM&apos;S FB DATA PROFILE
                </h2>
              </div>
              <div className="flex items-center gap-2 text-xs font-medium text-cyan-100">
                <ConditionIcon className={`w-4 h-4 ${conditionMeta.textClass} drop-shadow-[0_0_6px_rgba(0,243,255,0.65)]`} />
                <span className={`${conditionMeta.textClass} neon-cyan-glow`}>{conditionMeta.label}</span>
                <span className="text-[#00f3ff]/60">·</span>
                <span className="font-mono tabular-nums text-[#ffd700] neon-gold-glow">
                  {metrics.usaId} USA IDs
                </span>
              </div>
            </div>
            <HudCircuitLine accent="gold" />
          </div>

          {/* Left Telemetry Stats | Center Orbital Ring | Right ID Batch Gauges */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            {/* Left Telemetry Stats */}
            <div className="lg:col-span-4 space-y-4">
              {/* Stat 1: Live IDs (%) */}
              <div className="cosmic-capsule py-2 flex items-center justify-between gap-4 border-b border-[#00f3ff]/25">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#00f3ff] neon-cyan-glow">Active Live IDs</div>
                  <div className="font-mono text-base sm:text-lg font-bold tabular-nums text-white mt-0.5">
                    {metrics.liveId}/{metrics.totalId} Live IDs ({livePercentage}%)
                  </div>
                  <div className="font-mono text-[11px] text-slate-300/90 tabular-nums mt-0.5">
                    Post Rate: {avgPostsPerLiveId}/ID · {metrics.marketplacePosts} Posts
                  </div>
                </div>
                <div className="font-mono text-sm font-bold text-[#00f3ff] neon-cyan-glow tabular-nums shrink-0">
                  {livePercentage}%
                </div>
              </div>

              {/* Stat 2: Warmup / No Post */}
              <div className="cosmic-capsule py-2 flex items-center justify-between gap-4 border-b border-[#00f3ff]/25">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#ffd700] neon-gold-glow">No Post Live Queue</div>
                  <div className="font-mono text-base sm:text-lg font-bold tabular-nums text-white mt-0.5">
                    {metrics.warmupId} Warmup / No Post
                  </div>
                  <div className="text-[11px] text-slate-300/90 mt-0.5">
                    Aging &amp; warmup profiles
                  </div>
                </div>
                <div className="font-mono text-sm font-bold text-[#ffd700] neon-gold-glow tabular-nums shrink-0">
                  {metrics.warmupId}
                </div>
              </div>

              {/* Stat 3: Dead / Disabled */}
              <div className="cosmic-capsule py-2 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-rose-300 drop-shadow-[0_0_6px_rgba(251,113,133,0.75)]">
                    Restricted / Check
                  </div>
                  <div className="font-mono text-base sm:text-lg font-bold tabular-nums text-white mt-0.5">
                    {deadRestrictedIds} Dead / Disabled
                  </div>
                  <div className="font-mono text-[11px] text-slate-300/90 tabular-nums mt-0.5">
                    {sheetDeadId !== null
                      ? 'Disable / Video Selfie status rows'
                      : `${metrics.totalId} Total − (${metrics.liveId} + ${metrics.warmupId})`}
                  </div>
                </div>
                <div className="font-mono text-sm font-bold text-rose-300 drop-shadow-[0_0_8px_rgba(251,113,133,0.75)] tabular-nums shrink-0">
                  {deadRestrictedIds}
                </div>
              </div>
            </div>

            {/* Center Orbital Ring: Robotic AI HUD Reticles, Radar Scanner Arc & Profile Core */}
            <div className="lg:col-span-4 flex flex-col items-center justify-center py-1">
              <div className="relative w-60 h-60 flex items-center justify-center">
                <svg
                  viewBox="0 0 260 260"
                  className="absolute inset-0 w-full h-full"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="orbitalCyanEmerald" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#00f3ff" />
                      <stop offset="55%" stopColor="#34d399" />
                      <stop offset="100%" stopColor="#ffd700" />
                    </linearGradient>
                    <linearGradient id="radarScannerGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#00f3ff" stopOpacity="0.95" />
                      <stop offset="65%" stopColor="#38bdf8" stopOpacity="0.4" />
                      <stop offset="100%" stopColor="#00f3ff" stopOpacity="0" />
                    </linearGradient>
                  </defs>

                  {/* Precision Robotic Crosshair Ticks (N, E, S, W) */}
                  <g
                    className="hud-reticle-pulse"
                    style={{ filter: 'drop-shadow(0 0 5px rgba(0, 243, 255, 0.85))' }}
                  >
                    {/* North tick */}
                    <line x1="130" y1="4" x2="130" y2="18" stroke="#00f3ff" strokeWidth="1.5" />
                    <line x1="126" y1="9" x2="134" y2="9" stroke="#ffd700" strokeWidth="1" />
                    {/* South tick */}
                    <line x1="130" y1="242" x2="130" y2="256" stroke="#00f3ff" strokeWidth="1.5" />
                    <line x1="126" y1="251" x2="134" y2="251" stroke="#ffd700" strokeWidth="1" />
                    {/* West circuit stub & tick */}
                    <line x1="4" y1="130" x2="19" y2="130" stroke="#00f3ff" strokeWidth="1.5" />
                    <circle cx="4" cy="130" r="2" fill="#ffd700" />
                    {/* East circuit stub & tick */}
                    <line x1="241" y1="130" x2="256" y2="130" stroke="#00f3ff" strokeWidth="1.5" />
                    <circle cx="256" cy="130" r="2" fill="#ffd700" />

                    {/* Diagonal Robotic HUD Corner Brackets */}
                    <polyline points="26,44 26,26 44,26" fill="none" stroke="rgba(0, 243, 255, 0.72)" strokeWidth="1.3" />
                    <polyline points="216,26 234,26 234,44" fill="none" stroke="rgba(0, 243, 255, 0.72)" strokeWidth="1.3" />
                    <polyline points="26,216 26,234 44,234" fill="none" stroke="rgba(0, 243, 255, 0.72)" strokeWidth="1.3" />
                    <polyline points="216,234 234,234 234,216" fill="none" stroke="rgba(0, 243, 255, 0.72)" strokeWidth="1.3" />
                    <circle cx="26" cy="26" r="1.6" fill="#ffd700" />
                    <circle cx="234" cy="26" r="1.6" fill="#ffd700" />
                    <circle cx="26" cy="234" r="1.6" fill="#ffd700" />
                    <circle cx="234" cy="234" r="1.6" fill="#ffd700" />
                  </g>

                  {/* Animated Radar Scanner Arc (No Solid Fill) */}
                  <g
                    className="hud-radar-sweep"
                    style={{ filter: 'drop-shadow(0 0 8px rgba(0, 243, 255, 0.85))' }}
                  >
                    <path
                      d="M 130 18 A 112 112 0 0 1 224 70"
                      fill="none"
                      stroke="url(#radarScannerGrad)"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />
                    <path
                      d="M 130 25 A 105 105 0 0 1 208 61"
                      fill="none"
                      stroke="rgba(255, 215, 0, 0.55)"
                      strokeWidth="1"
                      strokeDasharray="3 6"
                    />
                    <circle cx="130" cy="18" r="2.4" fill="#00f3ff" />
                  </g>

                  {/* Outer Dashed Cyan Radar Ring (Clockwise) */}
                  <circle
                    cx="130"
                    cy="130"
                    r="104"
                    fill="none"
                    stroke="rgba(0, 243, 255, 0.65)"
                    strokeWidth="1.4"
                    strokeDasharray="6 8"
                    className="orbit-spin-cw"
                    style={{ filter: 'drop-shadow(0 0 6px rgba(0, 243, 255, 0.55))' }}
                  />

                  {/* Middle Emerald Calibration Tick Ring (Counter-Clockwise) */}
                  <circle
                    cx="130"
                    cy="130"
                    r="96"
                    fill="none"
                    stroke="rgba(52, 211, 153, 0.68)"
                    strokeWidth="2.2"
                    strokeDasharray="2 10"
                    className="orbit-spin-ccw"
                    style={{ filter: 'drop-shadow(0 0 6px rgba(52, 211, 153, 0.55))' }}
                  />

                  {/* Inner Track Ring */}
                  <circle
                    cx="130"
                    cy="130"
                    r={orbitalRadius}
                    fill="none"
                    stroke="rgba(0, 243, 255, 0.16)"
                    strokeWidth="6"
                  />

                  {/* Live Percentage Glowing Neon-Cyan / Gold Arc */}
                  <motion.circle
                    cx="130"
                    cy="130"
                    r={orbitalRadius}
                    fill="none"
                    stroke="url(#orbitalCyanEmerald)"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={orbitalCircumference}
                    initial={false}
                    animate={{ strokeDashoffset: orbitalDashOffset }}
                    transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
                    transform="rotate(-90 130 130)"
                    style={{
                      filter:
                        'drop-shadow(0 0 10px rgba(0, 243, 255, 0.8)) drop-shadow(0 0 18px rgba(255, 215, 0, 0.3))',
                    }}
                  />
                </svg>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                  aria-label="Upload profile photo"
                />

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Upload profile photo"
                  className="group relative w-32 h-32 rounded-full overflow-hidden bg-transparent ring-2 ring-[#00f3ff]/70 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#00f3ff] z-10 drop-shadow-[0_0_14px_rgba(0,243,255,0.45)]"
                >
                  {profilePhoto ? (
                    <img
                      src={profilePhoto}
                      alt={`${displayName} profile`}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-4xl font-bold text-[#00f3ff] neon-cyan-glow select-none">
                      {initials}
                    </span>
                  )}
                  <div className="absolute inset-0 bg-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-150 flex items-center justify-center">
                    <Camera className="w-6 h-6 text-[#00f3ff] drop-shadow-[0_0_8px_rgba(0,243,255,0.9)]" />
                  </div>
                </button>
              </div>

              {/* Directly below photo: Name, Role "FB Data", Interactive Status Pill */}
              <div className="text-center mt-1.5 space-y-1.5">
                <h3 className="text-xl font-bold tracking-tight text-white neon-cyan-glow">{displayName}</h3>
                <p className="text-xs font-semibold tracking-[0.18em] uppercase text-[#ffd700] neon-gold-glow">
                  FB Data
                </p>

                <div className="flex items-center justify-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={handleCycleStatus}
                    title="Click to toggle Active / On Break / Offline"
                    className={`inline-flex items-center gap-2 px-3.5 py-1 rounded-full border text-xs font-semibold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00f3ff] ${statusMeta.pillClass}`}
                  >
                    <span className={`w-2 h-2 rounded-full ${statusMeta.dotClass}`} aria-hidden="true" />
                    <span>{statusMeta.label}</span>
                  </button>

                  {profilePhoto && (
                    <button
                      type="button"
                      onClick={() => {
                        setProfilePhoto('');
                        triggerToast('Profile Photo Removed', 'Restored initial badge');
                      }}
                      title="Remove profile photo"
                      aria-label="Remove profile photo"
                      className="w-7 h-7 rounded-full border border-[#00f3ff]/40 bg-transparent text-slate-300 hover:text-rose-300 hover:border-rose-400/60 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Right Overall Fleet Summary (Combined Sheet Totals) */}
            <div className="lg:col-span-4 space-y-3">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#00f3ff] neon-cyan-glow">
                  OVERALL FLEET SUMMARY
                </h3>
                <span className="font-mono text-[11px] font-semibold text-[#ffd700] neon-gold-glow tabular-nums">
                  {metrics.totalId} Total IDs
                </span>
              </div>

              <div className="space-y-3">
                <FleetSummaryBar
                  label="Active Post Live IDs"
                  count={metrics.liveId}
                  total={metrics.totalId}
                  pct={livePercentage}
                  colorClass="text-emerald-300 drop-shadow-[0_0_8px_rgba(52,211,153,0.75)]"
                  barGradient="from-emerald-400 to-green-500"
                  borderClass="border-emerald-400/50"
                />

                <FleetSummaryBar
                  label="Warmup / No Post IDs"
                  count={metrics.warmupId}
                  total={metrics.totalId}
                  pct={warmupPercentage}
                  colorClass="text-amber-300 drop-shadow-[0_0_8px_rgba(251,191,36,0.75)]"
                  barGradient="from-amber-400 to-yellow-500"
                  borderClass="border-amber-400/50"
                />

                <FleetSummaryBar
                  label="Disabled / Restricted IDs"
                  count={deadRestrictedIds}
                  total={metrics.totalId}
                  pct={deadPercentage}
                  colorClass="text-rose-300 drop-shadow-[0_0_8px_rgba(251,113,133,0.75)]"
                  barGradient="from-rose-500 to-red-500"
                  borderClass="border-rose-400/50"
                />

                {/* Total Marketplace Posts & Avg Posts per Live ID */}
                <div className="cosmic-capsule py-2 space-y-2 border-t border-[#00f3ff]/25">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-100">
                      Total Marketplace Posts
                    </span>
                    <span className="font-mono text-sm font-bold tabular-nums text-[#00f3ff] neon-cyan-glow">
                      {metrics.marketplacePosts} Posts
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                    <span className="text-slate-300/90">Avg Posts per Live ID</span>
                    <span className="font-bold text-[#ffd700] neon-gold-glow">
                      {avgPostsPerLiveId} / ID
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4. Bottom 3-Column 100% Transparent Floating HUD Sections */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-stretch">
          {/* Column 1: Daily Metrics & Input Form */}
          <section
            aria-labelledby="daily-metrics-heading"
            className="cosmic-panel p-2 sm:p-4 flex flex-col gap-4"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 id="daily-metrics-heading" className="text-base font-bold text-white neon-cyan-glow">
                    Daily Metrics &amp; Input Form
                  </h2>
                  <p className="text-xs text-slate-300/85 mt-0.5">
                    Live numbers sync automatically with core telemetry
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleResetDefaults}
                  className="hud-action-cyan inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#00f3ff]" />
                  <span>Reset</span>
                </button>
              </div>
              <HudCircuitLine />
            </div>

            <form
              onSubmit={(e) => e.preventDefault()}
              className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 flex-1"
              aria-label="Daily metrics input form"
            >
              {/* Date */}
              <div className="cosmic-input px-1 py-2 flex flex-col justify-between gap-1">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="report-date" className="text-[11px] font-medium text-cyan-200/85">
                    Date
                  </label>
                  <button
                    type="button"
                    onClick={() => updateMetric('date', formatTodayReportDate())}
                    className="text-[10px] font-semibold text-cyan-300 hover:underline cursor-pointer"
                  >
                    Today
                  </button>
                </div>
                <input
                  id="report-date"
                  type="text"
                  value={metrics.date}
                  onChange={(e) => updateMetric('date', e.target.value)}
                  className="w-full bg-transparent text-sm font-semibold text-white focus:outline-none"
                />
              </div>

              {/* Name */}
              <div className="cosmic-input px-1 py-2 flex flex-col justify-between gap-1">
                <label htmlFor="agent-name" className="text-[11px] font-medium text-cyan-200/85">
                  Name
                </label>
                <input
                  id="agent-name"
                  type="text"
                  value={metrics.name}
                  onChange={(e) => updateMetric('name', e.target.value)}
                  className="w-full bg-transparent text-sm font-semibold text-white focus:outline-none"
                />
              </div>

              {/* 1. Total ID through 9. Leads Generated */}
              <CompactMetricInput
                id="field-total-id"
                label="1. Total ID"
                value={metrics.totalId}
                onChange={(v) => updateMetric('totalId', v)}
              />
              <CompactMetricInput
                id="field-usa-id"
                label="2. USA ID"
                value={metrics.usaId}
                onChange={(v) => updateMetric('usaId', v)}
              />
              <CompactMetricInput
                id="field-bd-id"
                label="3. BD ID"
                value={metrics.bdId}
                onChange={(v) => updateMetric('bdId', v)}
              />
              <CompactMetricInput
                id="field-warmup-id"
                label="4. Warmup ID"
                value={metrics.warmupId}
                onChange={(v) => updateMetric('warmupId', v)}
              />
              <CompactMetricInput
                id="field-dl-submitted"
                label="5. DL Submitted"
                value={metrics.dlSubmitted}
                onChange={(v) => updateMetric('dlSubmitted', v)}
              />
              <CompactMetricInput
                id="field-dl-successful"
                label="6. DL Successful"
                value={metrics.dlSuccessful}
                onChange={(v) => updateMetric('dlSuccessful', v)}
              />
              <CompactMetricInput
                id="field-live-id"
                label="7. Live ID"
                value={metrics.liveId}
                onChange={(v) => updateMetric('liveId', v)}
              />
              <CompactMetricInput
                id="field-marketplace-posts"
                label="8. Marketplace Posts"
                value={metrics.marketplacePosts}
                onChange={(v) => updateMetric('marketplacePosts', v)}
              />
              <CompactMetricInput
                id="field-leads-generated"
                label="9. Leads Generated"
                value={metrics.leadsGenerated}
                onChange={(v) => updateMetric('leadsGenerated', v)}
                className="sm:col-span-2"
              />
            </form>
          </section>

          {/* Column 2: Report Output */}
          <section
            aria-labelledby="report-output-heading"
            className="cosmic-panel p-2 sm:p-4 flex flex-col gap-4"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 id="report-output-heading" className="text-base font-bold text-white neon-cyan-glow">
                    Report Output
                  </h2>
                  <p className="text-xs text-slate-300/85 mt-0.5">
                    Exact plain-text daily office report
                  </p>
                </div>
                <span className="font-mono text-[11px] font-medium text-[#ffd700] neon-gold-glow">
                  Plain Text
                </span>
              </div>
              <HudCircuitLine accent="gold" />
            </div>

            <div className="cosmic-capsule py-2 flex-1 flex flex-col justify-center">
              <pre
                aria-label="Formatted office report preview"
                className="font-mono text-[13px] leading-[1.75] text-slate-100 whitespace-pre-wrap select-all tabular-nums"
              >
                {formattedReport}
              </pre>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={handleCopyReport}
                className="hud-action-cyan inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00f3ff]"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 shrink-0 text-[#ffd700]" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <ClipboardCopy className="w-4 h-4 shrink-0 text-[#00f3ff]" />
                    <span>Copy Office Report</span>
                  </>
                )}
              </button>

              <a
                href={whatsappDesktopUrl}
                onClick={handleWhatsAppSend}
                className="hud-action-emerald inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
              >
                <MessageCircle className="w-4 h-4 shrink-0 text-emerald-300" />
                <span>Send on WhatsApp</span>
              </a>
            </div>
          </section>

          {/* Column 3: Quick Sticky Notes */}
          <section
            aria-labelledby="sticky-notes-heading"
            className="cosmic-panel p-2 sm:p-4 flex flex-col gap-4"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <StickyNote className="w-4 h-4 text-[#00f3ff] drop-shadow-[0_0_6px_rgba(0,243,255,0.85)] shrink-0" />
                  <div>
                    <h2 id="sticky-notes-heading" className="text-base font-bold text-white neon-cyan-glow">
                      Quick Sticky Notes
                    </h2>
                    <p className="text-xs text-slate-300/85 mt-0.5">
                      Auto-saved to browser localStorage
                    </p>
                  </div>
                </div>
                <span className="font-mono text-[11px] font-medium text-[#ffd700] neon-gold-glow shrink-0">
                  {stickyNotes.length} {stickyNotes.length === 1 ? 'note' : 'notes'}
                </span>
              </div>
              <HudCircuitLine />
            </div>

            {/* Interactive Transparent Floating Memo List */}
            <div className="cosmic-scroll flex-1 max-h-[340px] overflow-y-auto pr-1 space-y-2">
              {stickyNotes.length === 0 ? (
                <div className="h-full min-h-[160px] bg-transparent flex flex-col items-center justify-center text-center p-5">
                  <StickyNote className="w-6 h-6 text-[#00f3ff]/65 mb-2 drop-shadow-[0_0_6px_rgba(0,243,255,0.5)]" />
                  <p className="text-xs font-medium text-slate-200">No sticky notes pinned</p>
                  <p className="text-[11px] text-slate-300/80 mt-1">
                    Type below and click + Add to save a reminder.
                  </p>
                </div>
              ) : (
                <AnimatePresence initial={false}>
                  {stickyNotes.map((note) => (
                    <motion.div
                      key={note.id}
                      layout
                      initial={{ opacity: 0, y: 8, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.94 }}
                      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      className="cosmic-note-card py-2.5 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-xs sm:text-[13px] leading-relaxed text-slate-100 break-words">
                          {note.text}
                        </p>
                        <div className="font-mono text-[10px] text-[#00f3ff]/85">
                          {note.createdAt}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteStickyNote(note.id)}
                        aria-label="Delete sticky note"
                        title="Delete note"
                        className="w-7 h-7 rounded-lg flex items-center justify-center bg-transparent border border-transparent hover:border-rose-400/50 text-slate-300 hover:text-rose-300 transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </motion.div>
                  ))}
                </AnimatePresence>
              )}
            </div>

            {/* Bottom Input Bar + "+ Add" Button */}
            <form onSubmit={handleAddStickyNote} className="flex items-center gap-2.5 pt-1 mt-auto">
              <input
                type="text"
                value={newNoteText}
                onChange={(e) => setNewNoteText(e.target.value)}
                placeholder="Type a new note..."
                aria-label="Type a new note"
                className="cosmic-input flex-1 min-w-0 h-10 px-1 text-xs sm:text-sm text-white placeholder:text-slate-400 focus:outline-none"
              />
              <button
                type="submit"
                className="hud-action-cyan inline-flex items-center gap-1 h-10 px-4 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00f3ff]"
              >
                <Plus className="w-3.5 h-3.5 text-[#00f3ff]" />
                <span>Add</span>
              </button>
            </form>
          </section>
        </div>
      </main>

      {/* Bottom-Right Quick-Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 18, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.95 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            role="status"
            aria-live="polite"
            className="fixed bottom-5 right-5 z-50 cosmic-panel px-3 py-2 flex items-center gap-2.5 max-w-sm"
          >
            <Check className="w-4 h-4 stroke-[2.5] text-emerald-300 shrink-0" />
            <div className="min-w-0 pr-1">
              <p className="text-xs sm:text-sm font-semibold text-white leading-tight truncate">
                {toast.title}
              </p>
              {toast.subtitle && (
                <p className="text-[11px] text-slate-200 truncate">{toast.subtitle}</p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Google Sheet Sync Modal */}
      <AnimatePresence>
        {sheetModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#03060f]/80"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sheet-sync-title"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-lg max-h-[90vh] overflow-y-auto cosmic-scroll cosmic-panel p-6 space-y-5"
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <SlidersHorizontal className="w-4 h-4 text-[#00f3ff] drop-shadow-[0_0_6px_rgba(0,243,255,0.85)] shrink-0" />
                    <div>
                      <h3 id="sheet-sync-title" className="text-base font-bold text-white neon-cyan-glow">
                        Sync Google Sheet
                      </h3>
                      <p className="text-xs text-slate-300">
                        {lastSyncTime
                          ? `Last synced at ${lastSyncTime} · Dual-tab CSV sync`
                          : 'Sync Overall Fleet (Tab 1) & Daily Post Report (Tab 2)'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSheetModalOpen(false)}
                    aria-label="Close modal"
                    className="hud-action-cyan w-8 h-8 rounded-lg flex items-center justify-center border cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <HudCircuitLine />
              </div>

              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="google-sheet-url"
                    className="block text-xs font-semibold text-cyan-200"
                  >
                    Overall ID Fleet Tab CSV URL (&quot;FB ID 2&quot;)
                  </label>
                  <input
                    id="google-sheet-url"
                    type="url"
                    value={sheetUrl}
                    onChange={(e) => setSheetUrl(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/.../pub?gid=0&single=true&output=csv"
                    className="cosmic-input w-full h-9 px-1 text-xs sm:text-sm text-white placeholder:text-slate-400 focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="daily-post-sheet-url"
                      className="block text-xs font-semibold text-cyan-200"
                    >
                      Daily Post Report Tab CSV URL
                    </label>
                    <span className="text-[11px] text-[#ffd700]">Optional · Matches {metrics.date}</span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      id="daily-post-sheet-url"
                      type="url"
                      value={dailyPostSheetUrl}
                      onChange={(e) => setDailyPostSheetUrl(e.target.value)}
                      placeholder="https://docs.google.com/spreadsheets/d/.../pub?gid=...&single=true&output=csv"
                      className="cosmic-input flex-1 h-9 px-1 text-xs sm:text-sm text-white placeholder:text-slate-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleFetchGoogleSheet}
                      disabled={syncLoading}
                      className="hud-action-cyan inline-flex items-center gap-1.5 px-4 h-9 rounded-xl text-xs font-semibold border disabled:opacity-60 whitespace-nowrap cursor-pointer shrink-0"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 text-[#00f3ff] ${syncLoading ? 'animate-spin' : ''}`} />
                      <span>{syncLoading ? 'Fetching...' : 'Fetch Sheet'}</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="sheet-paste-area"
                    className="text-xs font-semibold text-cyan-200"
                  >
                    Or Paste CSV / Sheet Rows
                  </label>
                  <span className="text-[11px] text-slate-300">Combined Sheet Totals</span>
                </div>
                <textarea
                  id="sheet-paste-area"
                  rows={5}
                  value={sheetPasteText}
                  onChange={(e) => setSheetPasteText(e.target.value)}
                  className="cosmic-input w-full p-2 font-mono text-xs text-slate-100 focus:outline-none"
                />
                <div className="flex items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleCopySheetRow}
                    className="hud-action-cyan inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border cursor-pointer"
                  >
                    {rowCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#ffd700]" />
                        <span>Row Copied!</span>
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-3.5 h-3.5 text-[#00f3ff]" />
                        <span>Copy Today&apos;s Row</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleApplyPastedRows}
                    className="hud-action-cyan inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-semibold border cursor-pointer"
                  >
                    <span>Parse &amp; Sync</span>
                  </button>
                </div>
              </div>

              {syncFeedback && (
                <div
                  role="status"
                  className={`py-2.5 flex items-start gap-2 text-xs font-medium bg-transparent border-b ${
                    syncFeedback.type === 'success'
                      ? 'border-emerald-400/60 text-emerald-200'
                      : 'border-rose-400/60 text-rose-200'
                  }`}
                >
                  {syncFeedback.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  )}
                  <span>{syncFeedback.message}</span>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
