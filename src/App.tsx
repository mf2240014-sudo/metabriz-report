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

interface BatchBreakdownItem {
  name: string;
  live: number;
  warmup: number;
  dead: number;
  dlSubmitted: number;
  total: number;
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
  lastSync: 'metabriz_google_sheet_last_sync_v1',
  sheetDeadId: 'metabriz_sheet_dead_id_v1',
  batchBreakdown: 'metabriz_batch_breakdown_v1',
  lastAutoDate: 'metabriz_last_auto_date_v1',
};

function formatReportDate(date: Date): string {
  const day = date.getDate();
  const month = date.toLocaleString('en-US', { month: 'long' });
  const year = date.getFullYear();
  return `${day} ${month} ${year}`;
}

function getTodayReportDate(now = new Date()): string {
  return formatReportDate(now);
}

function getYesterdayReportDate(now = new Date()): string {
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  return formatReportDate(y);
}

function getSmartAutoReportDate(now = new Date()): { dateStr: string; isNightShift: boolean } {
  const isNightShift = now.getHours() < 8;
  return {
    dateStr: isNightShift ? getYesterdayReportDate(now) : getTodayReportDate(now),
    isNightShift,
  };
}

function getDefaultMetrics(): DailyReportMetrics {
  return {
    date: getSmartAutoReportDate().dateStr,
    name: 'Rahim',
    totalId: 36,
    usaId: 36,
    bdId: 0,
    warmupId: 14,
    dlSubmitted: 0,
    dlSuccessful: 0,
    liveId: 22,
    marketplacePosts: 6,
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
      dotClass: 'bg-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.95)]',
      pillClass:
        'border-[#00f0ff]/65 bg-transparent text-[#d8fbff] neon-cyan-glow hover:border-[#00f0ff]',
      label: 'ONLINE // ACTIVE',
    };
  }
  if (status === 'On Break') {
    return {
      dotClass: 'bg-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.95)]',
      pillClass:
        'border-amber-400/75 bg-transparent text-amber-200 neon-gold-glow hover:border-amber-300',
      label: 'ON BREAK',
    };
  }
  return {
    dotClass: 'bg-rose-400 drop-shadow-[0_0_8px_rgba(251,113,133,0.95)]',
    pillClass:
      'border-rose-400/70 bg-transparent text-rose-200 hover:border-rose-300',
    label: 'OFFLINE',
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



const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

function normalizeBengaliDigits(text: string): string {
  return text.replace(/[০-৯]/g, (ch) => String(BENGALI_DIGITS.indexOf(ch)));
}

function cleanCsvCell(raw: string): string {
  if (!raw) return '';
  return normalizeBengaliDigits(raw.normalize('NFC'))
    .replace(/[\u00A0\u200B-\u200D\uFEFF\uFE0E\uFE0F]/g, ' ')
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

  // Prefer tab delimiter when pasted from Google Sheets (Ctrl+A, Ctrl+C), even if cells contain commas
  const delimiter = cleanInput.includes('\t') ? '\t' : ',';

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < cleanInput.length; i++) {
    const ch = cleanInput[i];
    if (ch === '"' && !inQuotes && currentCell === '') {
      inQuotes = true;
    } else if (ch === '"' && inQuotes) {
      if (cleanInput[i + 1] === '"') {
        currentCell += '"';
        i++;
      } else {
        inQuotes = false;
      }
    } else if (ch === delimiter && !inQuotes) {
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

const NON_BATCH_ID_LABELS = new Set([
  'new id',
  'live id',
  'total id',
  'usa id',
  'bd id',
  'warmup id',
  'dead id',
  'post live id',
  'no post live id',
  'মোট id',
]);

function extractBatchNameFromCell(cell: string): string | null {
  const trimmed = cell.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();

  // Primary rule: cell contains "ID |" or "ID|" (e.g., "Atik ID | মোট: 8...", "Firefox ID | মোট: 22...")
  const pipeMatch = trimmed.match(/^([^|]*?\bid)\s*\|/i);
  if (pipeMatch && pipeMatch[1]) {
    return pipeMatch[1].replace(/\s+/g, ' ').trim();
  }

  const idPipeIdx = lower.indexOf('id |');
  if (idPipeIdx !== -1) {
    return trimmed.slice(0, idPipeIdx + 2).replace(/\s+/g, ' ').trim();
  }

  const idCompactIdx = lower.indexOf('id|');
  if (idCompactIdx !== -1) {
    return trimmed.slice(0, idCompactIdx + 2).replace(/\s+/g, ' ').trim();
  }

  return null;
}

function detectBatchBannerInSection(sectionCols: string[]): string | null {
  for (const cell of sectionCols) {
    if (!cell) continue;
    const extracted = extractBatchNameFromCell(cell);
    if (extracted) return extracted;
  }

  // Fallback for bare batch banner cells like "780780 ID" or "Pikka ID" when no status/header text exists in the section
  const nonEmpty = sectionCols.map((c) => c.trim()).filter(Boolean);
  if (nonEmpty.length === 1) {
    const candidate = nonEmpty[0];
    const lower = candidate.toLowerCase();
    if (
      !NON_BATCH_ID_LABELS.has(lower) &&
      /^[a-z0-9@._-]+\s+id$/i.test(candidate)
    ) {
      return candidate.replace(/\s+/g, ' ').trim();
    }
  }

  return null;
}

function isSectionHeaderOrSummary(sectionCols: string[]): {
  isHeader: boolean;
  idStatusOffset: number | null;
  postStatusOffset: number | null;
} {
  let isHeader = false;
  let idStatusOffset: number | null = null;
  let postStatusOffset: number | null = null;

  for (let i = 0; i < sectionCols.length; i++) {
    const clean = normalizeStatusCell(sectionCols[i]);
    if (!clean) continue;

    if (clean === 'id status') {
      isHeader = true;
      idStatusOffset = i;
    } else if (clean === 'post status') {
      isHeader = true;
      postStatusOffset = i;
    } else if (
      (/(?:^|\b)states(?:\b|$)/i.test(clean) && !/united\s+states/i.test(clean)) ||
      clean.includes('grand total') ||
      /মোট\s*id/iu.test(clean) ||
      clean === 'total' ||
      clean === 'মোট'
    ) {
      isHeader = true;
    }
  }

  return { isHeader, idStatusOffset, postStatusOffset };
}

function classifyIdStatus(rawStatus: string): 'warmup' | 'live' | 'dead' | null {
  const clean = normalizeStatusCell(rawStatus);
  if (!clean) return null;

  if (clean.includes('no post live') || clean === 'new id') {
    return 'warmup';
  }
  if (clean.includes('post live') || clean === 'live id') {
    return 'live';
  }
  if (
    clean.includes('disable') ||
    clean.includes('video selfie') ||
    clean.includes('password incorrect') ||
    clean.includes('gone')
  ) {
    return 'dead';
  }
  return null;
}

function analyzeSheetRowsWithBatches(rows: string[][]): {
  totalValidRows: number;
  liveCount: number;
  warmupCount: number;
  dlSubmittedCount: number;
  deadCount: number;
  batches: BatchBreakdownItem[];
} | null {
  let leftBatch = '';
  let rightBatch = '';

  // Default column indices for Left Table (0–10) and Right Table (12–22)
  let leftPostStatusIdx = 4;
  let leftIdStatusIdx = 5;
  let rightPostStatusIdx = 16;
  let rightIdStatusIdx = 17;

  let liveCount = 0;
  let warmupCount = 0;
  let dlSubmittedCount = 0;
  let deadCount = 0;

  const batchMap = new Map<string, BatchBreakdownItem>();

  const getOrCreateBatch = (batchName: string): BatchBreakdownItem => {
    const existing = batchMap.get(batchName);
    if (existing) return existing;
    const created: BatchBreakdownItem = {
      name: batchName,
      live: 0,
      warmup: 0,
      dead: 0,
      dlSubmitted: 0,
      total: 0,
    };
    batchMap.set(batchName, created);
    return created;
  };

  for (const row of rows) {
    if (!row.some(Boolean)) continue;

    // --- LEFT TABLE (columns 0–10) ---
    const leftCols = row.slice(0, 11);
    if (leftCols.some(Boolean)) {
      const detectedLeftBatch = detectBatchBannerInSection(leftCols);
      if (detectedLeftBatch) {
        leftBatch = detectedLeftBatch;
        getOrCreateBatch(leftBatch);
      } else {
        const leftHeader = isSectionHeaderOrSummary(leftCols);
        if (leftHeader.isHeader) {
          if (leftHeader.idStatusOffset !== null) leftIdStatusIdx = leftHeader.idStatusOffset;
          if (leftHeader.postStatusOffset !== null) leftPostStatusIdx = leftHeader.postStatusOffset;
        } else {
          const idStatusCell = row[leftIdStatusIdx] ?? '';
          const postStatusCell = row[leftPostStatusIdx] ?? '';
          const statusKind = classifyIdStatus(idStatusCell);
          const hasDlSubmit = normalizeStatusCell(postStatusCell).includes('dl submit');

          if (statusKind !== null || hasDlSubmit) {
            const targetBatchName = leftBatch || 'Main Batch ID';
            const batch = getOrCreateBatch(targetBatchName);

            if (statusKind === 'warmup') {
              warmupCount += 1;
              batch.warmup += 1;
              batch.total += 1;
            } else if (statusKind === 'live') {
              liveCount += 1;
              batch.live += 1;
              batch.total += 1;
            } else if (statusKind === 'dead') {
              deadCount += 1;
              batch.dead += 1;
              batch.total += 1;
            }

            if (hasDlSubmit) {
              dlSubmittedCount += 1;
              batch.dlSubmitted += 1;
            }
          }
        }
      }
    }

    // --- RIGHT TABLE (columns 12–22) ---
    const rightCols = row.slice(12, 23);
    if (rightCols.some(Boolean)) {
      const detectedRightBatch = detectBatchBannerInSection(rightCols);
      if (detectedRightBatch) {
        rightBatch = detectedRightBatch;
        getOrCreateBatch(rightBatch);
      } else {
        const rightHeader = isSectionHeaderOrSummary(rightCols);
        if (rightHeader.isHeader) {
          if (rightHeader.idStatusOffset !== null) rightIdStatusIdx = 12 + rightHeader.idStatusOffset;
          if (rightHeader.postStatusOffset !== null) rightPostStatusIdx = 12 + rightHeader.postStatusOffset;
        } else {
          const idStatusCell = row[rightIdStatusIdx] ?? '';
          const postStatusCell = row[rightPostStatusIdx] ?? '';
          const statusKind = classifyIdStatus(idStatusCell);
          const hasDlSubmit = normalizeStatusCell(postStatusCell).includes('dl submit');

          if (statusKind !== null || hasDlSubmit) {
            const targetBatchName = rightBatch || 'Secondary Batch ID';
            const batch = getOrCreateBatch(targetBatchName);

            if (statusKind === 'warmup') {
              warmupCount += 1;
              batch.warmup += 1;
              batch.total += 1;
            } else if (statusKind === 'live') {
              liveCount += 1;
              batch.live += 1;
              batch.total += 1;
            } else if (statusKind === 'dead') {
              deadCount += 1;
              batch.dead += 1;
              batch.total += 1;
            }

            if (hasDlSubmit) {
              dlSubmittedCount += 1;
              batch.dlSubmitted += 1;
            }
          }
        }
      }
    }
  }

  const totalValidRows = liveCount + warmupCount + deadCount;
  if (totalValidRows === 0) {
    return null;
  }

  const batches = Array.from(batchMap.values()).filter((b) => b.total > 0 || b.dlSubmitted > 0);

  return {
    totalValidRows,
    liveCount,
    warmupCount,
    dlSubmittedCount,
    deadCount,
    batches,
  };
}

function parseSheetTextToUpdates(rawText: string): {
  metricsPartial: Partial<DailyReportMetrics> | null;
  deadCount: number | null;
  batches: BatchBreakdownItem[];
  summary: string;
} {
  const rows = parseDelimitedRows(rawText);

  if (rows.length === 0) {
    return {
      metricsPartial: null,
      deadCount: null,
      batches: [],
      summary: 'No rows found to parse. Paste your Google Sheet (Ctrl+A → Ctrl+C) or CSV data.',
    };
  }

  const analysis = analyzeSheetRowsWithBatches(rows);
  if (!analysis) {
    return {
      metricsPartial: null,
      deadCount: null,
      batches: [],
      summary:
        'No matching ID status cells found in Left (col 6 / index 5) or Right (col 18 / index 17). Check for "Post Live", "No Post Live", "Disable", "Video Selfie", "Password Incorrect", or "Gone".',
    };
  }

  const activeReportTotal = analysis.liveCount + analysis.warmupCount;

  // Update ONLY ID counts; preserve Marketplace Posts & Leads Generated for manual entry.
  // 1. Total ID & 2. USA ID strictly equal Live ID + Warmup ID (Disabled/Dead excluded from report).
  const metricsPartial: Partial<DailyReportMetrics> = {
    totalId: activeReportTotal,
    usaId: activeReportTotal,
    liveId: analysis.liveCount,
    warmupId: analysis.warmupCount,
    dlSubmitted: analysis.dlSubmittedCount,
  };

  return {
    metricsPartial,
    deadCount: analysis.deadCount,
    batches: analysis.batches,
    summary: `Synced ${activeReportTotal} Report IDs (${analysis.liveCount} Live + ${analysis.warmupCount} Warmup; ${analysis.deadCount} Dead excluded from report) across ${analysis.batches.length} ${analysis.batches.length === 1 ? 'batch' : 'batches'} · ${analysis.dlSubmittedCount} DL. Posts & Leads kept manual.`,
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

/** Glowing Cyan & Gold Wireframe Corner Brackets */
function WireframeCorners({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const dim = size === 'sm' ? 'w-2 h-2' : 'w-3 h-3';
  return (
    <>
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -top-px -left-px ${dim} border-t-[1.5px] border-l-[1.5px] border-[#00f0ff] drop-shadow-[0_0_4px_rgba(0,240,255,0.85)]`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -top-px -right-px ${dim} border-t-[1.5px] border-r-[1.5px] border-amber-300/90 drop-shadow-[0_0_4px_rgba(251,191,36,0.75)]`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -bottom-px -left-px ${dim} border-b-[1.5px] border-l-[1.5px] border-amber-300/90 drop-shadow-[0_0_4px_rgba(251,191,36,0.75)]`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -bottom-px -right-px ${dim} border-b-[1.5px] border-r-[1.5px] border-[#00f0ff] drop-shadow-[0_0_4px_rgba(0,240,255,0.85)]`}
      />
    </>
  );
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

  const [metrics, setMetrics] = useState<DailyReportMetrics>(() => {
    const loaded = safeReadJson<DailyReportMetrics>(STORAGE_KEYS.metrics, getDefaultMetrics());
    const activeTotal = loaded.liveId + loaded.warmupId;
    const smartDate = getSmartAutoReportDate().dateStr;
    let resolvedDate = loaded.date || smartDate;

    try {
      const savedAutoDate = localStorage.getItem(STORAGE_KEYS.lastAutoDate);
      if (savedAutoDate !== smartDate) {
        resolvedDate = smartDate;
        localStorage.setItem(STORAGE_KEYS.lastAutoDate, smartDate);
      }
    } catch {
      resolvedDate = smartDate;
    }

    return {
      ...loaded,
      date: resolvedDate,
      totalId: activeTotal,
      usaId: activeTotal,
    };
  });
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
      if (localStorage.getItem(STORAGE_KEYS.metrics) === null) {
        return 7;
      }
    } catch {
      // ignore
    }
    return null;
  });

  const [batchBreakdown, setBatchBreakdown] = useState<BatchBreakdownItem[]>(() =>
    safeReadJson<BatchBreakdownItem[]>(STORAGE_KEYS.batchBreakdown, [])
  );

  // Google Sheet Sync Modal States
  const [sheetModalOpen, setSheetModalOpen] = useState(false);
  const [sheetUrl, setSheetUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.sheetUrl) ?? '';
    } catch {
      return '';
    }
  });
  const [sheetPasteText, setSheetPasteText] = useState<string>('');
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
    try {
      if (batchBreakdown.length === 0) localStorage.removeItem(STORAGE_KEYS.batchBreakdown);
      else localStorage.setItem(STORAGE_KEYS.batchBreakdown, JSON.stringify(batchBreakdown));
    } catch {
      // ignore
    }
  }, [batchBreakdown]);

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

  const totalTrackedWithDead = metrics.totalId + deadRestrictedIds;

  const deadPercentage = useMemo(() => {
    if (totalTrackedWithDead <= 0) return 0;
    return Math.min(100, Math.max(0, Math.round((deadRestrictedIds / totalTrackedWithDead) * 100)));
  }, [deadRestrictedIds, totalTrackedWithDead]);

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
    setMetrics((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'liveId' || field === 'warmupId') {
        const activeTotal = next.liveId + next.warmupId;
        next.totalId = activeTotal;
        next.usaId = activeTotal;
      }
      return next;
    });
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
    setBatchBreakdown([]);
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

  const handleFetchGoogleSheet = async () => {
    const trimmed = sheetUrl.trim();
    if (!trimmed) {
      setSyncFeedback({
        type: 'error',
        message: 'Enter a published Google Sheet CSV URL or paste rows below.',
      });
      return;
    }

    setSyncLoading(true);
    setSyncFeedback(null);
    try {
      localStorage.setItem(STORAGE_KEYS.sheetUrl, trimmed);
    } catch {
      // ignore
    }

    try {
      const fetchUrl = normalizeGoogleSheetCsvUrl(trimmed);
      const cacheBustedUrl = `${fetchUrl}${fetchUrl.includes('?') ? '&' : '?'}_ts=${Date.now()}`;
      const response = await fetch(cacheBustedUrl);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} — Ensure the sheet is published to web as CSV.`);
      }
      const csvText = await response.text();
      const trimmedPreview = csvText.trim().slice(0, 200).toLowerCase();
      if (trimmedPreview.startsWith('<!doctype') || trimmedPreview.startsWith('<html')) {
        throw new Error(
          'Received an HTML webpage instead of CSV. Use "File → Share → Publish to web → Comma-separated values (.csv)".'
        );
      }

      const result = parseSheetTextToUpdates(csvText);

      if (!result.metricsPartial) {
        setSyncFeedback({ type: 'error', message: result.summary });
      } else {
        if (result.deadCount !== null) setSheetDeadId(result.deadCount);
        setBatchBreakdown(result.batches);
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
      }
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
      setSyncFeedback({ type: 'error', message: result.summary });
      return;
    }
    if (result.deadCount !== null) setSheetDeadId(result.deadCount);
    setBatchBreakdown(result.batches);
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

  const handleDirectPasteSync = async () => {
    try {
      const clipboardText = await navigator.clipboard.readText();
      if (!clipboardText || !clipboardText.trim()) {
        triggerToast('Clipboard Empty', 'Copy your Google Sheet (Ctrl+A → Ctrl+C) first');
        return;
      }

      setSheetPasteText(clipboardText);
      const result = parseSheetTextToUpdates(clipboardText);

      if (!result.metricsPartial) {
        setSyncFeedback({ type: 'error', message: result.summary });
        triggerToast('No Sheet Data Found', result.summary);
        return;
      }

      if (result.deadCount !== null) setSheetDeadId(result.deadCount);
      setBatchBreakdown(result.batches);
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
      triggerToast('Clipboard Synced!', result.summary);
    } catch {
      setSyncFeedback({
        type: 'error',
        message: 'Clipboard access blocked — press Ctrl+V below and click Analyze & Sync.',
      });
      setSheetModalOpen(true);
      triggerToast('Clipboard Permission Needed', 'Paste inside the Sync Google Sheet modal');
    }
  };

  const yesterdayDateStr = getYesterdayReportDate();
  const todayDateStr = getTodayReportDate();
  const isDateShiftedMinusOneDay = metrics.date.trim() === yesterdayDateStr;

  const handleToggleShiftDate = () => {
    const nextDate = isDateShiftedMinusOneDay ? todayDateStr : yesterdayDateStr;
    updateMetric('date', nextDate);
    triggerToast(
      isDateShiftedMinusOneDay ? 'Date Restored to Today' : 'Date Shifted (-1d)',
      nextDate
    );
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
    <div className="relative min-h-screen text-slate-100 pb-10 hud-text-shadow">
      {/* 1. Hyper-Realistic Starry Night Sky, Cosmic Nebula & 3D Moon Viewport */}
      <StarryNightCanvas />

      {/* 2. Wireframe Top Command Bar */}
      <div className="sticky top-0 z-30 pt-3 px-4 sm:px-6 lg:px-8">
        <header className="max-w-[1400px] mx-auto stark-glass-panel rounded-[2px] px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-4">
          <WireframeCorners size="md" />
          {/* Left: Circular Glowing "M" Badge, Title & Subtitle */}
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className="w-10 h-10 rounded-full border border-[#00f0ff]/80 bg-transparent text-[#00f3ff] neon-cyan-glow flex items-center justify-center font-bold text-base shrink-0"
              aria-hidden="true"
            >
              M
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold tracking-[0.14em] text-white neon-cyan-glow truncate">
                METABRIZ // FB ID DATABASE
              </h1>
              <p className="font-mono text-[10px] sm:text-[11px] font-medium tracking-[0.18em] text-amber-300/90 uppercase truncate">
                STARK-GRADE LEAD GENERATION TELEMETRY
              </p>
            </div>
          </div>

          {/* Right: Live Pulsing US EST Clock & Glowing Gold "📋 PASTE & SYNC SHEET" Button */}
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div
              className="stark-glass-card rounded-[2px] px-3 py-1.5 flex items-center gap-2.5 whitespace-nowrap shrink-0"
              aria-label="Live US EST Digital Clock"
            >
              <WireframeCorners size="sm" />
              <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.95)]" />
              </span>
              <Clock className="w-3.5 h-3.5 text-[#00f3ff] shrink-0" />
              <span className="font-mono text-xs sm:text-sm font-semibold tabular-nums text-white neon-cyan-glow">
                {nowEst.time || '--:--:-- --'}
              </span>
              <span className="font-mono text-[11px] font-semibold text-amber-300 neon-gold-glow">
                US {nowEst.zone}
              </span>
            </div>

            <button
              type="button"
              onClick={handleDirectPasteSync}
              title="Read Google Sheet from clipboard and sync immediately"
              className="stark-gold-btn inline-flex items-center gap-2 px-4 py-2 rounded-[2px] text-xs sm:text-sm font-bold tracking-wide whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
            >
              <span aria-hidden="true">📋</span>
              <span>PASTE &amp; SYNC SHEET</span>
            </button>

            <button
              type="button"
              onClick={handleOpenSheetSync}
              title="Open fallback Google Sheet paste or CSV URL modal"
              aria-label="Open Google Sheet sync modal"
              className="hud-action-cyan w-9 h-9 rounded-[2px] border flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00f3ff]"
            >
              <FileSpreadsheet className="w-4 h-4 text-[#00f3ff]" />
            </button>
          </div>
        </header>
      </div>

      {/* Main Command Deck Container */}
      <main className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        {/* 3. Hero Section ("Rahim Profile") */}
        <section
          aria-labelledby="orbital-core-heading"
          className="stark-glass-panel rounded-[2px] p-4 sm:p-6 space-y-5"
        >
          <WireframeCorners size="md" />
          <div className="flex flex-wrap items-center justify-between gap-3 pb-1 border-b border-[#00f0ff]/25">
            <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.16em] uppercase text-cyan-200/90">
              <ConditionIcon className={`w-4 h-4 ${conditionMeta.textClass}`} />
              <span className={conditionMeta.textClass}>{conditionMeta.label}</span>
              <span className="text-cyan-500/60">·</span>
              <span className="tabular-nums text-amber-300">{metrics.usaId} USA IDS ACTIVE</span>
            </div>
            <div className="font-mono text-[11px] tracking-[0.14em] text-slate-300 tabular-nums pr-1">
              {lastSyncTime ? `LAST SYNC ${lastSyncTime}` : 'READY FOR SHEET SYNC'}
            </div>
          </div>

          {/* Left Telemetry Cards | Center Calligraphic Avatar Core | Right Batch Wireframe Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            {/* Left Telemetry Cards (3 Transparent Wireframe Cards) */}
            <div className="lg:col-span-4 space-y-3">
              {/* Card 1: Live IDs */}
              <div className="stark-glass-card rounded-[2px] px-4 py-3 flex items-center justify-between gap-4">
                <WireframeCorners size="sm" />
                <div className="min-w-0">
                  <div className="font-mono text-[10px] tracking-[0.16em] uppercase text-[#00f3ff] neon-cyan-glow">
                    ACTIVE LIVE FLEET
                  </div>
                  <div className="font-mono text-base sm:text-lg font-bold tabular-nums text-white mt-0.5">
                    {metrics.liveId} / {metrics.totalId} LIVE IDS ({livePercentage}%)
                  </div>
                  <div className="font-mono text-[11px] text-slate-300/90 tabular-nums mt-0.5">
                    Post Rate: {avgPostsPerLiveId}/ID · {metrics.marketplacePosts} Posts
                  </div>
                </div>
                <div className="font-mono text-base font-bold text-[#00f3ff] neon-cyan-glow tabular-nums shrink-0">
                  {livePercentage}%
                </div>
              </div>

              {/* Card 2: Warmup / No Post */}
              <div className="stark-glass-card rounded-[2px] px-4 py-3 flex items-center justify-between gap-4">
                <WireframeCorners size="sm" />
                <div className="min-w-0">
                  <div className="font-mono text-[10px] tracking-[0.16em] uppercase text-amber-300 neon-gold-glow">
                    WARMUP QUEUE
                  </div>
                  <div className="font-mono text-base sm:text-lg font-bold tabular-nums text-white mt-0.5">
                    {metrics.warmupId} WARMUP / NO POST
                  </div>
                  <div className="font-mono text-[11px] text-slate-300/90 mt-0.5">
                    Included in report totals
                  </div>
                </div>
                <div className="font-mono text-base font-bold text-amber-300 neon-gold-glow tabular-nums shrink-0">
                  {metrics.warmupId}
                </div>
              </div>

              {/* Card 3: Disabled */}
              <div className="stark-glass-card rounded-[2px] px-4 py-3 flex items-center justify-between gap-4">
                <WireframeCorners size="sm" />
                <div className="min-w-0">
                  <div className="font-mono text-[10px] tracking-[0.16em] uppercase text-rose-300 drop-shadow-[0_0_6px_rgba(251,113,133,0.75)]">
                    RESTRICTED / DEAD
                  </div>
                  <div className="font-mono text-base sm:text-lg font-bold tabular-nums text-white mt-0.5">
                    {deadRestrictedIds} DISABLED
                  </div>
                  <div className="font-mono text-[11px] text-slate-300/90 tabular-nums mt-0.5">
                    Excluded from office report totals
                  </div>
                </div>
                <div className="font-mono text-base font-bold text-rose-300 drop-shadow-[0_0_8px_rgba(251,113,133,0.75)] tabular-nums shrink-0">
                  {deadRestrictedIds}
                </div>
              </div>
            </div>

            {/* Center Orbital Core: Luxury Calligraphic "Rahim Profile" + Counter-Rotating Cyan & Amber-Gold Rings */}
            <div className="lg:col-span-4 flex flex-col items-center justify-center py-1">
              <h2
                id="orbital-core-heading"
                className="luxury-profile-title text-4xl sm:text-5xl leading-tight px-2 mb-1 text-center select-none"
              >
                {displayName} Profile
              </h2>

              <div className="relative w-60 h-60 flex items-center justify-center">
                <svg
                  viewBox="0 0 260 260"
                  className="absolute inset-0 w-full h-full"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="orbitalCyanGold" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#00f3ff" />
                      <stop offset="52%" stopColor="#38bdf8" />
                      <stop offset="100%" stopColor="#fbbf24" />
                    </linearGradient>
                    <linearGradient id="radarScannerGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#00f3ff" stopOpacity="0.95" />
                      <stop offset="65%" stopColor="#fbbf24" stopOpacity="0.45" />
                      <stop offset="100%" stopColor="#00f3ff" stopOpacity="0" />
                    </linearGradient>
                  </defs>

                  {/* Precision Holographic Crosshair Ticks & Corner Brackets */}
                  <g
                    className="hud-reticle-pulse"
                    style={{ filter: 'drop-shadow(0 0 5px rgba(0, 243, 255, 0.85))' }}
                  >
                    <line x1="130" y1="4" x2="130" y2="18" stroke="#00f3ff" strokeWidth="1.5" />
                    <line x1="126" y1="9" x2="134" y2="9" stroke="#fbbf24" strokeWidth="1" />
                    <line x1="130" y1="242" x2="130" y2="256" stroke="#00f3ff" strokeWidth="1.5" />
                    <line x1="126" y1="251" x2="134" y2="251" stroke="#fbbf24" strokeWidth="1" />
                    <line x1="4" y1="130" x2="19" y2="130" stroke="#00f3ff" strokeWidth="1.5" />
                    <circle cx="4" cy="130" r="2" fill="#fbbf24" />
                    <line x1="241" y1="130" x2="256" y2="130" stroke="#00f3ff" strokeWidth="1.5" />
                    <circle cx="256" cy="130" r="2" fill="#fbbf24" />

                    <polyline points="26,44 26,26 44,26" fill="none" stroke="rgba(0, 243, 255, 0.72)" strokeWidth="1.3" />
                    <polyline points="216,26 234,26 234,44" fill="none" stroke="rgba(251, 191, 36, 0.72)" strokeWidth="1.3" />
                    <polyline points="26,216 26,234 44,234" fill="none" stroke="rgba(251, 191, 36, 0.72)" strokeWidth="1.3" />
                    <polyline points="216,234 234,234 234,216" fill="none" stroke="rgba(0, 243, 255, 0.72)" strokeWidth="1.3" />
                    <circle cx="26" cy="26" r="1.6" fill="#fbbf24" />
                    <circle cx="234" cy="26" r="1.6" fill="#00f3ff" />
                    <circle cx="26" cy="234" r="1.6" fill="#00f3ff" />
                    <circle cx="234" cy="234" r="1.6" fill="#fbbf24" />
                  </g>

                  {/* Animated Radar Scanner Arc */}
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
                    <circle cx="130" cy="18" r="2.4" fill="#00f3ff" />
                  </g>

                  {/* Outer Cyan Concentric Radar Ring (Clockwise) */}
                  <circle
                    cx="130"
                    cy="130"
                    r="105"
                    fill="none"
                    stroke="rgba(0, 243, 255, 0.72)"
                    strokeWidth="1.6"
                    strokeDasharray="10 6 3 6"
                    className="orbit-spin-cw"
                    style={{ filter: 'drop-shadow(0 0 7px rgba(0, 243, 255, 0.6))' }}
                  />

                  {/* Middle Amber-Gold Holographic Ring (Counter-Clockwise) */}
                  <circle
                    cx="130"
                    cy="130"
                    r="96"
                    fill="none"
                    stroke="rgba(251, 191, 36, 0.75)"
                    strokeWidth="2"
                    strokeDasharray="4 9 14 6"
                    className="orbit-spin-ccw"
                    style={{ filter: 'drop-shadow(0 0 7px rgba(251, 191, 36, 0.55))' }}
                  />

                  {/* Inner Track Ring */}
                  <circle
                    cx="130"
                    cy="130"
                    r={orbitalRadius}
                    fill="none"
                    stroke="rgba(0, 243, 255, 0.18)"
                    strokeWidth="5.5"
                  />

                  {/* Live Percentage Glowing Cyan-Gold Progress Arc */}
                  <motion.circle
                    cx="130"
                    cy="130"
                    r={orbitalRadius}
                    fill="none"
                    stroke="url(#orbitalCyanGold)"
                    strokeWidth="5.5"
                    strokeLinecap="round"
                    strokeDasharray={orbitalCircumference}
                    initial={false}
                    animate={{ strokeDashoffset: orbitalDashOffset }}
                    transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
                    transform="rotate(-90 130 130)"
                    style={{
                      filter:
                        'drop-shadow(0 0 10px rgba(0, 243, 255, 0.85)) drop-shadow(0 0 18px rgba(251, 191, 36, 0.35))',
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
                  className="group relative w-32 h-32 rounded-full overflow-hidden bg-transparent border border-[#00f0ff]/75 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#00f3ff] z-10"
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

              {/* Underneath Avatar: "RAHIM // FB DATA" & Interactive "● ONLINE // ACTIVE" Status Pill */}
              <div className="text-center mt-1.5 space-y-2">
                <p className="font-mono text-xs sm:text-sm font-bold tracking-[0.22em] uppercase text-white neon-cyan-glow">
                  {displayName.toUpperCase()} // FB DATA
                </p>

                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleCycleStatus}
                    title="Click to cycle status"
                    className={`inline-flex items-center gap-2 px-3.5 py-1 rounded-full border font-mono text-[11px] font-bold tracking-[0.12em] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00f3ff] ${statusMeta.pillClass}`}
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

            {/* Right Batch Cards (Wireframe Batch Breakdown, shifted slightly down on desktop to leave upper-right sky clear for the 3D Moon) */}
            <div className="lg:col-span-4 lg:pt-14 space-y-2.5">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <h3 className="font-mono text-xs font-bold uppercase tracking-[0.14em] text-[#00f3ff] neon-cyan-glow">
                  ID BATCH BREAKDOWN
                </h3>
                <span className="font-mono text-[11px] font-semibold text-amber-300 neon-gold-glow tabular-nums">
                  {batchBreakdown.length > 0
                    ? `${batchBreakdown.length} ${batchBreakdown.length === 1 ? 'BATCH' : 'BATCHES'} · ${totalTrackedWithDead} IDS`
                    : `${metrics.totalId} REPORT IDS`}
                </span>
              </div>

              {batchBreakdown.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[320px] overflow-y-auto cosmic-scroll pr-0.5">
                  {batchBreakdown.map((batch) => {
                    const batchLivePct =
                      batch.total > 0 ? Math.round((batch.live / batch.total) * 100) : 0;
                    const liveWidth = batch.total > 0 ? (batch.live / batch.total) * 100 : 0;
                    const warmupWidth = batch.total > 0 ? (batch.warmup / batch.total) * 100 : 0;
                    const deadWidth = batch.total > 0 ? (batch.dead / batch.total) * 100 : 0;

                    return (
                      <div
                        key={batch.name}
                        className="stark-glass-card rounded-[2px] px-3 py-2.5 space-y-1.5"
                      >
                        <WireframeCorners size="sm" />
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white neon-cyan-glow truncate">
                            {batch.name}
                          </span>
                          <span className="font-mono text-[10px] font-bold tabular-nums text-emerald-300 shrink-0">
                            {batchLivePct}%
                          </span>
                        </div>

                        <div
                          className="w-full h-1.5 rounded-full bg-transparent border border-[#00f0ff]/30 overflow-hidden flex"
                          role="progressbar"
                          aria-label={`${batch.name} live ratio`}
                          aria-valuenow={batchLivePct}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        >
                          {liveWidth > 0 && (
                            <div
                              className="h-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-all duration-300"
                              style={{ width: `${liveWidth}%` }}
                            />
                          )}
                          {warmupWidth > 0 && (
                            <div
                              className="h-full bg-gradient-to-r from-amber-400 to-yellow-400 transition-all duration-300"
                              style={{ width: `${warmupWidth}%` }}
                            />
                          )}
                          {deadWidth > 0 && (
                            <div
                              className="h-full bg-gradient-to-r from-rose-500 to-red-500 transition-all duration-300"
                              style={{ width: `${deadWidth}%` }}
                            />
                          )}
                        </div>

                        <div className="font-mono text-[10px] tabular-nums text-slate-200 flex items-center justify-between gap-1">
                          <span className="truncate">
                            L:<strong className="text-emerald-300">{batch.live}</strong>
                            <span className="text-slate-500 mx-1">|</span>
                            W:<strong className="text-amber-300">{batch.warmup}</strong>
                            <span className="text-slate-500 mx-1">|</span>
                            D:<strong className="text-rose-300">{batch.dead}</strong>
                          </span>
                          <span className="font-semibold text-amber-300 shrink-0">
                            ({batch.total})
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="stark-glass-card rounded-[2px] p-4 space-y-3">
                  <WireframeCorners size="sm" />
                  <div className="space-y-2.5">
                    <FleetSummaryBar
                      label="Active Post Live IDs"
                      count={metrics.liveId}
                      total={metrics.totalId}
                      pct={livePercentage}
                      colorClass="text-emerald-300"
                      barGradient="from-emerald-400 to-cyan-400"
                      borderClass="border-emerald-400/50"
                    />
                    <FleetSummaryBar
                      label="Warmup / No Post IDs"
                      count={metrics.warmupId}
                      total={metrics.totalId}
                      pct={warmupPercentage}
                      colorClass="text-amber-300"
                      barGradient="from-amber-400 to-yellow-400"
                      borderClass="border-amber-400/50"
                    />
                    <FleetSummaryBar
                      label="Disabled / Dead (Personal)"
                      count={deadRestrictedIds}
                      total={totalTrackedWithDead}
                      pct={deadPercentage}
                      colorClass="text-rose-300"
                      barGradient="from-rose-500 to-red-500"
                      borderClass="border-rose-400/50"
                    />
                  </div>
                  <div className="pt-2 border-t border-[#00f0ff]/25 flex items-center justify-between gap-2 text-[11px] font-mono text-slate-300">
                    <span>Paste sheet to view 6 batch cards</span>
                    <button
                      type="button"
                      onClick={handleDirectPasteSync}
                      className="text-amber-300 hover:text-amber-200 font-semibold cursor-pointer shrink-0"
                    >
                      Paste Now →
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 4. Bottom 3-Column Wireframe Command Panels */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
          {/* Column 1: 01 // METRICS MATRIX */}
          <section
            aria-labelledby="daily-metrics-heading"
            className="stark-glass-panel rounded-[2px] p-4 sm:p-5 flex flex-col gap-4"
          >
            <WireframeCorners size="md" />
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2
                    id="daily-metrics-heading"
                    className="font-mono text-sm sm:text-base font-bold tracking-[0.1em] text-white neon-cyan-glow"
                  >
                    01 // METRICS MATRIX
                  </h2>
                  <p className="text-xs text-slate-300/85 mt-0.5">
                    Total &amp; USA ID auto-calc as Live + Warmup
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleToggleShiftDate}
                    title="Toggle between yesterday (-1d night shift) and today"
                    aria-pressed={isDateShiftedMinusOneDay}
                    className={`px-2.5 py-1.5 rounded-[2px] border bg-transparent font-mono text-[10px] font-bold tracking-wider transition-colors cursor-pointer whitespace-nowrap ${
                      isDateShiftedMinusOneDay
                        ? 'border-amber-400/85 text-amber-200 neon-gold-glow'
                        : 'border-[#00f0ff]/50 text-cyan-200 hover:border-[#00f0ff]'
                    }`}
                  >
                    SHIFT DATE (-1D)
                  </button>
                  <button
                    type="button"
                    onClick={handleResetDefaults}
                    aria-label="Reset metrics"
                    title="Reset to default metrics"
                    className="hud-action-cyan inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[2px] border font-mono text-[10px] font-bold tracking-wider cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3 text-[#00f3ff]" />
                    <span>RESET</span>
                  </button>
                </div>
              </div>
              <HudCircuitLine />
            </div>

            <form
              onSubmit={(e) => e.preventDefault()}
              className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1"
              aria-label="Daily metrics input form"
            >
              {/* Date */}
              <div className="cosmic-input px-2.5 py-2 flex flex-col justify-between gap-1">
                <label htmlFor="report-date" className="text-[11px] font-medium text-cyan-200/85">
                  Date
                </label>
                <input
                  id="report-date"
                  type="text"
                  value={metrics.date}
                  onChange={(e) => updateMetric('date', e.target.value)}
                  className="w-full bg-transparent text-sm font-semibold text-white focus:outline-none"
                />
              </div>

              {/* Name */}
              <div className="cosmic-input px-2.5 py-2 flex flex-col justify-between gap-1">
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

          {/* Column 2: 02 // ENCRYPTED REPORT */}
          <section
            aria-labelledby="report-output-heading"
            className="stark-glass-panel rounded-[2px] p-4 sm:p-5 flex flex-col gap-4"
          >
            <WireframeCorners size="md" />
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2
                    id="report-output-heading"
                    className="font-mono text-sm sm:text-base font-bold tracking-[0.1em] text-white neon-cyan-glow"
                  >
                    02 // ENCRYPTED REPORT
                  </h2>
                  <p className="text-xs text-slate-300/85 mt-0.5">
                    Exact plain-text daily office report
                  </p>
                </div>
                <span className="font-mono text-[10px] font-semibold tracking-wider text-amber-300 neon-gold-glow">
                  PLAIN TEXT
                </span>
              </div>
              <HudCircuitLine accent="gold" />
            </div>

            <div className="stark-glass-card rounded-[2px] p-4 flex-1 flex flex-col justify-center">
              <WireframeCorners size="sm" />
              <pre
                aria-label="Formatted office report preview"
                className="font-mono text-[13px] leading-[1.8] text-slate-100 whitespace-pre-wrap select-all tabular-nums"
              >
                {formattedReport}
              </pre>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={handleCopyReport}
                className="hud-action-cyan inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[2px] font-mono text-xs font-bold tracking-wider border whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00f3ff]"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 shrink-0 text-amber-300" />
                    <span>COPIED!</span>
                  </>
                ) : (
                  <>
                    <ClipboardCopy className="w-4 h-4 shrink-0 text-[#00f3ff]" />
                    <span>COPY REPORT</span>
                  </>
                )}
              </button>

              <a
                href={whatsappDesktopUrl}
                onClick={handleWhatsAppSend}
                className="hud-action-emerald inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[2px] font-mono text-xs font-bold tracking-wider border whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
              >
                <MessageCircle className="w-4 h-4 shrink-0 text-emerald-300" />
                <span>SEND WHATSAPP</span>
              </a>
            </div>
          </section>

          {/* Column 3: 03 // TACTICAL NOTES */}
          <section
            aria-labelledby="sticky-notes-heading"
            className="stark-glass-panel rounded-[2px] p-4 sm:p-5 flex flex-col gap-4"
          >
            <WireframeCorners size="md" />
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <StickyNote className="w-4 h-4 text-[#00f3ff] drop-shadow-[0_0_6px_rgba(0,243,255,0.85)] shrink-0" />
                  <div>
                    <h2
                      id="sticky-notes-heading"
                      className="font-mono text-sm sm:text-base font-bold tracking-[0.1em] text-white neon-cyan-glow"
                    >
                      03 // TACTICAL NOTES
                    </h2>
                    <p className="text-xs text-slate-300/85 mt-0.5">
                      Auto-saved to browser localStorage
                    </p>
                  </div>
                </div>
                <span className="font-mono text-[11px] font-medium text-amber-300 neon-gold-glow shrink-0">
                  {stickyNotes.length} {stickyNotes.length === 1 ? 'NOTE' : 'NOTES'}
                </span>
              </div>
              <HudCircuitLine />
            </div>

            {/* Interactive Wireframe Memo List */}
            <div className="cosmic-scroll flex-1 max-h-[340px] overflow-y-auto pr-1 space-y-2.5">
              {stickyNotes.length === 0 ? (
                <div className="h-full min-h-[160px] stark-glass-card rounded-[2px] flex flex-col items-center justify-center text-center p-5">
                  <WireframeCorners size="sm" />
                  <StickyNote className="w-6 h-6 text-[#00f3ff]/65 mb-2 drop-shadow-[0_0_6px_rgba(0,243,255,0.5)]" />
                  <p className="text-xs font-medium text-slate-200">No tactical notes pinned</p>
                  <p className="text-[11px] text-slate-300/80 mt-1">
                    Type below and click + ADD to save a reminder.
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
                      className="cosmic-note-card rounded-[2px] px-3 py-2.5 flex items-start justify-between gap-3"
                    >
                      <WireframeCorners size="sm" />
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
                        className="w-7 h-7 rounded-[2px] flex items-center justify-center bg-transparent border border-transparent hover:border-rose-400/50 text-slate-300 hover:text-rose-300 transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </motion.div>
                  ))}
                </AnimatePresence>
              )}
            </div>

            {/* Bottom Input Bar + "+ ADD" Button */}
            <form onSubmit={handleAddStickyNote} className="flex items-center gap-2.5 pt-1 mt-auto">
              <input
                type="text"
                value={newNoteText}
                onChange={(e) => setNewNoteText(e.target.value)}
                placeholder="Enter tactical note..."
                aria-label="Type a new note"
                className="cosmic-input flex-1 min-w-0 h-10 px-2.5 text-xs sm:text-sm text-white placeholder:text-slate-400 focus:outline-none"
              />
              <button
                type="submit"
                className="hud-action-cyan inline-flex items-center gap-1 h-10 px-4 rounded-[2px] font-mono text-xs font-bold tracking-wider border whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00f3ff]"
              >
                <Plus className="w-3.5 h-3.5 text-[#00f3ff]" />
                <span>ADD</span>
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
            className="fixed bottom-5 right-5 z-50 stark-glass-panel rounded-[2px] px-4 py-2.5 flex items-center gap-2.5 max-w-sm"
          >
            <WireframeCorners size="sm" />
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

      {/* Google Sheet Sync Modal (Fallback Paste & Published CSV URL) */}
      <AnimatePresence>
        {sheetModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#040711]/90"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sheet-sync-title"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-2xl max-h-[90vh] overflow-y-auto cosmic-scroll stark-glass-panel rounded-[2px] p-6 space-y-5"
            >
              <WireframeCorners size="md" />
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
                          ? `Last synced at ${lastSyncTime} · ID counts & batches synced (Posts & Leads manual)`
                          : 'Paste Google Sheet (Ctrl+A → Ctrl+C) to analyze overall totals & batches'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSheetModalOpen(false)}
                    aria-label="Close modal"
                    className="hud-action-cyan w-8 h-8 rounded-[2px] flex items-center justify-center border cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <HudCircuitLine />
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="google-sheet-url"
                  className="block text-xs font-semibold text-cyan-200"
                >
                  Published Google Sheet URL (CSV / Link)
                </label>
                <div className="flex gap-2">
                  <input
                    id="google-sheet-url"
                    type="url"
                    value={sheetUrl}
                    onChange={(e) => setSheetUrl(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/.../pub?output=csv"
                    className="cosmic-input flex-1 h-9 px-1 text-xs sm:text-sm text-white placeholder:text-slate-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleFetchGoogleSheet}
                    disabled={syncLoading}
                    className="hud-action-cyan inline-flex items-center gap-1.5 px-4 h-9 rounded-[2px] text-xs font-semibold border disabled:opacity-60 whitespace-nowrap cursor-pointer shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-[#00f3ff] ${syncLoading ? 'animate-spin' : ''}`} />
                    <span>{syncLoading ? 'Fetching...' : 'Fetch Sheet'}</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="sheet-paste-area"
                    className="text-xs font-semibold text-cyan-200"
                  >
                    Paste Google Sheet Data (Ctrl+A → Ctrl+C)
                  </label>
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] text-slate-300">
                      Left &amp; Right Tables · Posts &amp; Leads Manual
                    </span>
                    {sheetPasteText && (
                      <button
                        type="button"
                        onClick={() => setSheetPasteText('')}
                        className="text-[11px] font-semibold text-cyan-300 hover:text-white cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  id="sheet-paste-area"
                  rows={6}
                  value={sheetPasteText}
                  onChange={(e) => setSheetPasteText(e.target.value)}
                  placeholder="Select all in your Google Sheet (Ctrl+A), copy (Ctrl+C), and paste tab-separated data here..."
                  className="cosmic-input w-full p-2 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
                />
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleCopySheetRow}
                    className="hud-action-cyan inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[2px] text-xs font-medium border cursor-pointer"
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
                    className="hud-action-cyan inline-flex items-center gap-1.5 px-5 py-2 rounded-[2px] text-xs font-semibold border cursor-pointer"
                  >
                    <span>Analyze &amp; Sync</span>
                  </button>
                </div>
              </div>

              {syncFeedback && (
                <div className="space-y-3">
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

                  {syncFeedback.type === 'success' && batchBreakdown.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {batchBreakdown.map((batch) => (
                        <div
                          key={batch.name}
                          className="stark-glass-card rounded-[2px] px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums"
                        >
                          <WireframeCorners size="sm" />
                          <span className="font-bold text-white truncate">{batch.name}</span>
                          <span className="text-slate-200 shrink-0">
                            <span className="text-emerald-300">{batch.live}L</span>
                            {' · '}
                            <span className="text-amber-300">{batch.warmup}W</span>
                            {' · '}
                            <span className="text-rose-300">{batch.dead}D</span>
                            {' '}
                            <span className="text-[#ffd700]">({batch.total})</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
